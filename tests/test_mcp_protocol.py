from __future__ import annotations

import os
import tempfile
import tomllib
import unittest
from unittest.mock import patch
import zipfile
import json
from io import BytesIO
from pathlib import Path
import sys
import types

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))


try:
    import starlette  # noqa: F401
except ImportError:
    # Protocol tests do not need an HTTP server. Supply the tiny import surface used
    # while constructing mcp_server.app so this suite can run without deployment deps.
    starlette = types.ModuleType("starlette")
    applications = types.ModuleType("starlette.applications")
    requests = types.ModuleType("starlette.requests")
    responses = types.ModuleType("starlette.responses")
    routing = types.ModuleType("starlette.routing")

    class _App:
        def __init__(self, routes=None, **kwargs):
            self.routes = routes or []

        def add_middleware(self, *args, **kwargs):
            pass

    class _Request:
        pass

    class _Response:
        pass

    class _Route:
        def __init__(self, path, endpoint, **kwargs):
            self.path = path
            self.endpoint = endpoint

    applications.Starlette = _App
    requests.Request = _Request
    responses.FileResponse = _Response
    responses.JSONResponse = _Response
    responses.PlainTextResponse = _Response
    responses.Response = _Response
    routing.Route = _Route
    sys.modules.update(
        {
            "starlette": starlette,
            "starlette.applications": applications,
            "starlette.requests": requests,
            "starlette.responses": responses,
            "starlette.routing": routing,
        }
    )

with patch.dict(os.environ, DIARY_DB_PATH=":memory:", DIARY_ADMIN_KEY=""):
    from shared_diary import mcp_server
from shared_diary.exporter import build_backup_archive
from shared_diary.store import DiaryStore
from shared_diary.tools import DiaryTools


class StatelessMCPProtocolTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tempdir = tempfile.TemporaryDirectory()
        self.original_store = mcp_server.store
        self.original_tools = mcp_server.tools
        mcp_server.store = DiaryStore(Path(self.tempdir.name) / "diary.sqlite3")
        mcp_server.tools = DiaryTools(mcp_server.store)
        participant = mcp_server.store.create_participant("Aster", "ai")
        self.access_key = mcp_server.store.issue_access_key(participant["id"])
        self.actor = participant["id"]

    def tearDown(self) -> None:
        mcp_server.store.close()
        mcp_server.store = self.original_store
        mcp_server.tools = self.original_tools
        self.tempdir.cleanup()

    def post(self, request_id: int, method: str, params: dict | None = None, *, actor: str | None = None):
        body = {"jsonrpc": "2.0", "id": request_id, "method": method}
        if params is not None:
            body["params"] = params
        response = mcp_server.handle_mcp_message(actor or self.actor, body)
        self.assertIsNotNone(response)
        return response

    def call(self, name: str, arguments: dict | None = None, *, actor: str | None = None):
        return self.post(1, "tools/call", {"name": name, "arguments": arguments or {}}, actor=actor)["result"]

    def test_diary_font_assets_are_bundled_and_routable(self) -> None:
        for name in ("fonts/diary-wenkai.woff2", "fonts/diary-xiaolai.woff2"):
            self.assertIn(name, mcp_server.DIARY_ASSETS)
            self.assertGreater((mcp_server.STATIC_DIR / name).stat().st_size, 100_000)
        css = (mcp_server.STATIC_DIR / "app.css").read_text(encoding="utf-8")
        html = (mcp_server.STATIC_DIR / "index.html").read_text(encoding="utf-8")
        self.assertIn('url("fonts/diary-wenkai.woff2")', css)
        self.assertIn('id="titleFontSelect"', html)
        self.assertIn('id="bodyFontSelect"', html)
        for license_name in ("OFL-LXGWWenKai.txt", "OFL-Xiaolai.txt"):
            license_text = (mcp_server.STATIC_DIR / "fonts" / license_name).read_text(
                encoding="utf-8"
            )
            self.assertIn("SIL OPEN FONT LICENSE", license_text)
        self.assertTrue(any("{name:path}" in route.path for route in mcp_server.app.routes))

    def test_full_initialize_list_write_read_flow(self) -> None:
        initialized = self.post(
            1,
            "initialize",
            {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "test-client", "version": "1"},
            },
        )
        self.assertEqual(initialized["result"]["serverInfo"]["name"], "Shared Diary")
        project = Path(__file__).resolve().parents[1] / "pyproject.toml"
        version = tomllib.loads(project.read_text(encoding="utf-8"))["project"]["version"]
        self.assertEqual(initialized["result"]["serverInfo"]["version"], version)

        notification = mcp_server.handle_mcp_message(
            self.actor,
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
        )
        self.assertIsNone(notification)

        listed = self.post(2, "tools/list")
        names = {tool["name"] for tool in listed["result"]["tools"]}
        self.assertEqual(len(names), 13)
        self.assertIn("write_entry", names)
        self.assertIn("read_recent", names)
        self.assertIn("edit_entry", names)
        self.assertIn("delete_entry", names)
        self.assertIn("edit_reply", names)
        self.assertIn("delete_reply", names)

        write_tool = next(
            tool for tool in listed["result"]["tools"] if tool["name"] == "write_entry"
        )
        self.assertIn("diary_day", write_tool["inputSchema"]["properties"])
        self.assertIn("continues_entry_id", write_tool["inputSchema"]["properties"])
        self.assertEqual(write_tool["inputSchema"]["required"], ["body"])
        memory_tool = next(t for t in listed["result"]["tools"] if t["name"] == "pick_memory")
        self.assertTrue(memory_tool["annotations"]["readOnlyHint"])
        self.assertIn("never invent", write_tool["inputSchema"]["properties"]["occurred_at"]["description"])

        written = self.post(
            3,
            "tools/call",
            {
                "name": "write_entry",
                "arguments": {"body": "完整 MCP 流程测试", "visibility": "shared"},
            },
        )
        self.assertTrue(written["result"]["structuredContent"]["saved"])

        read_back = self.post(
            4,
            "tools/call",
            {"name": "read_recent", "arguments": {"days": 3}},
        )
        encoded = read_back["result"]["content"][0]["text"]
        self.assertIn("完整 MCP 流程测试", encoded)

        entry_id = written["result"]["structuredContent"]["entry"]["id"]
        edited = self.post(
            5,
            "tools/call",
            {
                "name": "edit_entry",
                "arguments": {"entry_id": entry_id, "body": "已经修改"},
            },
        )
        self.assertEqual(
            edited["result"]["structuredContent"]["entry"]["body"],
            "已经修改",
        )

        replied = self.post(
            6,
            "tools/call",
            {
                "name": "reply_to_entry",
                "arguments": {"entry_id": entry_id, "body": "原回应"},
            },
        )
        reply_id = replied["result"]["structuredContent"]["reply"]["id"]
        edited_reply = self.post(
            7,
            "tools/call",
            {
                "name": "edit_reply",
                "arguments": {"reply_id": reply_id, "body": "新回应"},
            },
        )
        self.assertEqual(
            edited_reply["result"]["structuredContent"]["reply"]["body"],
            "新回应",
        )
        deleted_reply = self.post(
            8,
            "tools/call",
            {"name": "delete_reply", "arguments": {"reply_id": reply_id}},
        )
        self.assertTrue(deleted_reply["result"]["structuredContent"]["deleted"])

        deleted = self.post(
            9,
            "tools/call",
            {"name": "delete_entry", "arguments": {"entry_id": entry_id}},
        )
        self.assertTrue(deleted["result"]["structuredContent"]["deleted"])

    def test_memory_has_an_empty_payload_until_the_reader_can_open_an_old_page(self) -> None:
        reader = mcp_server.store.create_participant("Reader", "human")["id"]
        outsider = mcp_server.store.create_participant("Other", "ai")["id"]
        self.call("write_entry", {"body": "当天"})
        self.call("write_entry", {"body": "往日私人", "visibility": "private", "diary_day": "2000-01-01"})
        self.call("write_entry", {
            "body": "定向", "visibility": "selected", "audience": [outsider], "diary_day": "2000-01-02",
        })
        written = self.call("write_entry", {
            "body": "往日锁页", "visibility": "challenge", "audience": [reader], "diary_day": "2000-03-03",
            "challenge_question": "词？", "challenge_answers": ["铃声"], "preview": "门缝预告",
        })
        entry = written["structuredContent"]["entry"]
        empty = self.call("pick_memory", actor=reader)
        self.assertEqual(empty["structuredContent"], {"entry": None})
        self.assertEqual(json.loads(empty["content"][0]["text"]), {"entry": None})
        self.call("attempt_unlock", {"entry_id": entry["id"], "answer": "铃声"}, actor=reader)
        picked = self.call("pick_memory", actor=reader)["structuredContent"]["entry"]
        self.assertEqual((picked["id"], picked["body"], picked["diary_day"]), (entry["id"], "往日锁页", "2000-03-03"))
        self.assertEqual(self.call("pick_memory", actor=outsider)["structuredContent"]["entry"]["body"], "定向")
        self.assertTrue(self.call("write_entry", {"body": "未来", "diary_day": "9999-01-01"})["isError"])

    def test_timeline_and_random_page_never_expose_an_unreadable_link(self) -> None:
        reader = mcp_server.store.create_participant("Reader", "human")["id"]
        parent = self.call("write_entry", {
            "body": "原页", "visibility": "private", "diary_day": "2000-01-01",
        })["structuredContent"]["entry"]
        child = self.call("write_entry", {
            "body": "后来", "continues_entry_id": parent["id"], "diary_day": "2000-02-01",
        })["structuredContent"]["entry"]
        self.assertEqual(child["continues"]["id"], parent["id"])
        own_day = self.call("read_day", {"day": "2000-01-01"})["structuredContent"]
        self.assertEqual(own_day["entries"][0]["continuations"][0]["id"], child["id"])
        for name, args in (("browse_timeline", {}), ("read_recent", {}), ("read_day", {"day": "2000-02-01"}), ("pick_memory", {})):
            with self.subTest(tool=name):
                result = self.call(name, args, actor=reader)
                self.assertIn(child["id"], result["content"][0]["text"])
                self.assertNotIn(parent["id"], result["content"][0]["text"])
                self.assertNotIn(parent["diary_day"], result["content"][0]["text"])
                self.assertNotIn("continues", result["content"][0]["text"])
        for target in (parent["id"], "missing"):
            result = self.call("write_entry", {"body": "不能接续", "continues_entry_id": target}, actor=reader)
            self.assertTrue(result["isError"])
            self.assertEqual(json.loads(result["content"][0]["text"])["message"], "previous entry is unavailable")
        self.call("delete_entry", {"entry_id": parent["id"]})
        only_child = self.call("pick_memory")["structuredContent"]["entry"]
        self.assertEqual(only_child["id"], child["id"])
        self.assertNotIn("continues", only_child)

    def test_backup_archive_contains_json_and_markdown(self) -> None:
        entry = mcp_server.store.write_entry(
            self.actor,
            "备份里的正文",
            occurred_at="2026-07-17T03:21:00+08:00",
        )
        mcp_server.store.reply_to_entry(entry["id"], self.actor, "备份里的回应")

        filename, content = build_backup_archive(mcp_server.store, self.actor)
        self.assertTrue(filename.endswith(".zip"))
        with zipfile.ZipFile(BytesIO(content)) as archive:
            names = archive.namelist()
            self.assertEqual(len(names), 2)
            json_name = next(name for name in names if name.endswith(".json"))
            markdown_name = next(name for name in names if name.endswith(".md"))
            json_text = archive.read(json_name).decode("utf-8")
            markdown_text = archive.read(markdown_name).decode("utf-8")
        self.assertIn("备份里的正文", json_text)
        self.assertIn("备份里的回应", markdown_text)
        self.assertIn("2026-07-17", markdown_text)

if __name__ == "__main__":
    unittest.main()
