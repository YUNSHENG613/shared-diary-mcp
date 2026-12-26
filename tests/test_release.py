"""Offline application tests. All identities, links and entries are temporary."""
import io
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from starlette.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
with patch.dict(os.environ, DIARY_DB_PATH=":memory:", DIARY_ADMIN_KEY=""):
    from shared_diary import mcp_server as server
    from shared_diary.store import DiaryStore
    from shared_diary.tools import DiaryTools


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.db = DiaryStore(timezone_name="Asia/Shanghai")
        self.addCleanup(self.db.close)
        self.admin = secrets.token_urlsafe()
        original = patch.multiple(server, store=self.db, tools=DiaryTools(self.db), ADMIN_KEY=self.admin)
        original.start()
        self.addCleanup(original.stop)
        self.c = TestClient(server.app)
        self.addCleanup(self.c.close)
        self.names = ("Reader A", "Writer B", "Reader C")
        self.ids = [self.db.create_participant(name, "ai" if i==1 else "human")["id"]
                    for i,name in enumerate(self.names)]
        self.keys = [self.db.issue_access_key(i) for i in self.ids]
        self.a,self.b,self.cpath = ["/api/"+k for k in self.keys]

    def tool(self, who, name, **kwargs):
        res = self.c.post("/mcp/"+self.keys[who],json={
            "jsonrpc":"2.0","id":1,"method":"tools/call",
            "params":{"name":name,"arguments":kwargs}
        }).json()["result"]
        self.assertFalse(res.get("isError"),res)
        return res["structuredContent"]

    def test_views_and_assets(self):
        self.assertEqual(self.c.get("/health").json()["version"],"0.8.0")
        url="/diary/"+self.keys[0]+"/"
        self.assertIn('topbar',self.c.get(url+"?classic=1").text)
        page=self.c.get(url)
        self.assertIn("night/shared.js",page.text)
        self.assertEqual(page.headers["referrer-policy"],"no-referrer")
        for asset in re.findall(r'(?:href|src)="(assets/.+?)"',page.text):
            self.assertEqual(self.c.get(url+asset).status_code,200,asset)
        for name in server.DIARY_ASSETS:
            with self.subTest(asset=name):
                r=self.c.get(url+"assets/"+name)
                self.assertEqual(r.status_code,200)
                self.assertGreater(len(r.content),20)
        self.assertEqual(self.c.get('/diary/sample/').status_code,404)
        self.assertEqual(self.c.get('/api/sample/timeline').status_code,404)
        self.assertEqual(self.c.get('/mcp/sample').status_code,405)
        self.assertEqual(self.c.post('/mcp/sample',json={}).status_code,404)
        self.assertEqual(self.c.get(url+"assets/unknown").status_code,404)
        self.assertIn('no-store',self.c.get(self.a+'/me').headers['cache-control'])

    def test_shared_web_to_mcp_and_back(self):
        info=self.c.post("/mcp/"+self.keys[1],json={"jsonrpc":"2.0","id":1,"method":"tools/list"})
        self.assertEqual(len(info.json()["result"]["tools"]),13)
        entry=self.c.post(self.a+"/entries",json={"body":"【Visit】 · 晴\n\nFirst page"}).json()["entry"]
        self.assertEqual(self.tool(1,"read_day",day=entry["diary_day"])["entries"][0]["body"],entry["body"])
        note=self.tool(1,"write_entry",body="Second",continues_entry_id=entry["id"])["entry"]
        self.assertEqual(self.c.get(self.a+'/entries/'+entry["id"]).json()["entry"]["continuations"][0]["id"],note["id"])
        self.assertEqual(self.c.post(self.a+'/entries/'+note['id']+'/read',json={}).status_code,200)
        self.assertFalse(self.c.get(self.a+'/entries/'+note['id']).json()['entry']['unread'])
        self.assertEqual(self.c.patch(self.a+'/entries/'+note['id'],json={'body':'no'}).status_code,403)
        self.assertEqual(self.c.delete(self.a+'/entries/'+note['id']).status_code,403)
        self.assertEqual(self.c.patch(self.b+'/entries/'+note['id'],json={'body':'updated'}).json()['entry']['body'],'updated')
        self.assertTrue(self.c.delete(self.a+'/entries/'+entry['id']).json()['deleted'])
        self.assertNotIn('continues',self.c.get(self.a+'/entries/'+note["id"]).json()["entry"])

    def test_visibility_and_export(self):
        for v in ('private','selected','challenge'):
            self.c.post(self.a+'/entries',json=dict(body='unseen-'+v,visibility=v,audience=[self.ids[1]] if v!='private' else [],
                 challenge_question='Question',challenge_hint='Hint',challenge_answers=['answer'],preview='Teaser'))
        self.assertEqual(self.c.get(self.cpath+'/timeline').json()['entries'],[])
        entries=self.c.get(self.b+'/timeline').json()['entries']
        self.assertEqual(len(entries),2)
        self.assertEqual(next(e['body'] for e in entries if not e['locked']),'unseen-selected')
        locked=next(e for e in entries if e['locked'])
        self.assertIsNone(locked['body'])
        self.assertFalse(self.c.get(self.b+'/timeline?query=unseen-challenge').json()['entries'])
        p='/entries/'+locked['id']
        self.assertEqual(self.c.get(self.b+p).status_code,404)
        self.assertEqual(self.c.post(self.b+p+'/replies',json={'body':'x'}).status_code,403)
        self.assertEqual(self.c.post(self.cpath+p+'/unlock',json={'answer':'answer'}).status_code,403)
        self.assertFalse(self.c.post(self.b+p+'/unlock',json={'answer':'wrong'}).json()['unlocked'])
        z=zipfile.ZipFile(io.BytesIO(self.c.get(self.b+'/export').content))
        self.assertTrue(any(f.endswith('.json') for f in z.namelist()))
        self.assertTrue(any(f.endswith('.md') for f in z.namelist()))
        for f in z.namelist():
            for secret in ('unseen-private','unseen-challenge',*self.keys):
                self.assertNotIn(secret.encode(),z.read(f))
        self.assertEqual(self.c.post(self.b+p+'/unlock',json={'answer':'answer'}).json()['entry']['body'],'unseen-challenge')

    def test_replies_and_inbox(self):
        page=self.tool(0,'write_entry',body='hello')['entry']
        p='/entries/'+page['id']+'/replies'
        r=self.c.post(self.b+p,json={'body':'test'}).json()['reply']
        url='/replies/'+r['id']
        self.assertEqual(self.c.get(self.a+'/inbox').json()['replies'][0]['id'],r['id'])
        self.assertEqual(self.c.post(self.cpath+'/inbox',json={'reply_ids':[r['id']]}).status_code,403)
        self.assertEqual(self.c.post(self.a+'/inbox',json={'reply_ids':[r['id']]}).json()['marked'],1)
        self.assertFalse(self.tool(0,'get_unread_replies')['replies'])
        self.assertEqual(self.c.patch(self.a+url,json={'body':'bad'}).status_code,403)
        self.assertEqual(self.c.patch(self.b+url,json={'body':'edited'}).json()['reply']['body'],'edited')
        self.assertEqual(self.c.delete(self.a+url).status_code,403)
        self.assertTrue(self.c.delete(self.b+url).json()['deleted'])
        self.assertEqual(self.c.get(self.a+p).json()['replies'],[])

    def test_old_pages_and_equal_timestamps(self):
        with patch('shared_diary.store.utc_now',return_value='2025-02-03T09:00:00.000000+00:00'):
            for i in range(1005):
                self.db.write_entry(self.ids[0],f'entry {i}',diary_day='2024-01-01' if i%3 else '2025-01-01')
        hidden=self.db.write_entry(self.ids[0],'hidden',visibility='private')
        self.assertEqual(self.c.get(self.b+'/timeline?cursor='+hidden['id']).status_code,400)
        cursor=''
        found=[]
        for _ in range(5):
            batch=self.c.get(self.b+'/timeline',params={'limit':300,'cursor':cursor}).json()['entries']
            found.extend(e['id'] for e in batch)
            if len(batch)<300: break
            cursor=batch[-1]['id']
        self.assertEqual(len(found),1005)
        self.assertEqual(len(set(found)),1005)
        self.assertNotIn(hidden['id'],found)

    def test_settings_and_setup(self):
        self.assertEqual(self.c.get('/setup/'+self.admin+'/').status_code,200)
        self.assertEqual(self.c.get('/setup/invalid/').status_code,404)
        route='/admin-api/'+self.admin+'/participants/'+self.ids[0]
        self.assertEqual(self.c.patch(route,json={'display_name':'Renamed'}).status_code,200)
        self.assertEqual(self.c.get(self.a+'/me').json()['me']['display_name'],'Renamed')
        self.assertFalse(self.c.post(self.b+'/settings/notify',json={'enabled':False}).json()['enabled'])
        self.assertFalse(self.tool(1,'write_entry',body='silent')['announce'])
        self.assertEqual(self.c.post(route+'/rotate-key').status_code,200)
        self.assertEqual(self.c.get(self.a+'/me').status_code,404)

if __name__ == '__main__':
    unittest.main()
