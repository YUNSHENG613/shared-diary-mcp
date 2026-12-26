import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from shared_diary import DiaryError, DiaryStore, NotFound, PermissionDenied
from shared_diary import DiaryTools


class DiaryStoreTests(unittest.TestCase):
    def setUp(self) -> None:
        self.store = DiaryStore(timezone_name="Asia/Shanghai")
        self.human = self.store.create_participant("Human", "human", participant_id="human")
        self.assistant = self.store.create_participant("Aster", "ai", participant_id="assistant")
        self.companion = self.store.create_participant("Juniper", "ai", participant_id="companion")

    def tearDown(self) -> None:
        self.store.close()

    def test_shared_entry_is_visible_to_every_participant(self) -> None:
        entry = self.store.write_entry("assistant", "今天完成了第一次共同写作。")
        self.assertEqual(self.store.read_entry(entry["id"], "human")["body"], entry["body"])
        self.assertEqual(self.store.read_entry(entry["id"], "companion")["body"], entry["body"])

    def test_participant_rename_preserves_identity_entries_replies_and_key(self) -> None:
        access_key = self.store.issue_access_key("assistant")
        entry = self.store.write_entry("assistant", "改名前写下的日记。")
        reply = self.store.reply_to_entry(entry["id"], "assistant", "改名前的回应。")

        renamed = self.store.rename_participant("assistant", "书友甲")

        self.assertEqual(renamed["id"], "assistant")
        self.assertEqual(renamed["display_name"], "书友甲")
        self.assertEqual(self.store.authenticate(access_key), "assistant")
        self.assertEqual(self.store.read_entry(entry["id"], "human")["author_id"], "assistant")
        self.assertEqual(
            self.store.list_replies(entry["id"], "human")[0]["id"],
            reply["id"],
        )
        with self.assertRaises(DiaryError):
            self.store.rename_participant("assistant", "   ")

    def test_timeline_can_filter_entry_authors_without_filtering_replies(self) -> None:
        assistant_entry = self.store.write_entry("assistant", "Aster 的日记")
        self.store.reply_to_entry(assistant_entry["id"], "companion", "Juniper 的回应")
        self.store.write_entry("companion", "Juniper 的日记")

        filtered = self.store.list_timeline("human", author_id="assistant")

        self.assertEqual([item["id"] for item in filtered], [assistant_entry["id"]])
        self.assertEqual(
            self.store.list_replies(filtered[0]["id"], "human")[0]["author_id"],
            "companion",
        )
        with self.assertRaises(DiaryError):
            self.store.list_timeline("human", author_id="missing")

    def test_only_author_can_edit_entry(self) -> None:
        entry = self.store.write_entry("human", "写错了一个字")
        edited = self.store.edit_entry(entry["id"], "human", "已经改好了")
        self.assertEqual(edited["body"], "已经改好了")
        self.assertEqual(self.store.read_entry(entry["id"], "assistant")["body"], "已经改好了")
        with self.assertRaises(PermissionDenied):
            self.store.edit_entry(entry["id"], "assistant", "偷偷篡改")
        with self.assertRaises(DiaryError):
            self.store.edit_entry(entry["id"], "human", "   ")

    def test_only_author_can_delete_entry_and_replies(self) -> None:
        entry = self.store.write_entry("human", "这篇可以删")
        self.store.reply_to_entry(entry["id"], "assistant", "回应也会一起消失")
        with self.assertRaises(PermissionDenied):
            self.store.delete_entry(entry["id"], "assistant")
        self.assertEqual(len(self.store.list_replies(entry["id"], "human")), 1)
        self.store.delete_entry(entry["id"], "human")
        self.assertEqual(self.store.list_timeline("human"), [])

    def test_private_entry_is_only_visible_to_author(self) -> None:
        entry = self.store.write_entry("assistant", "这是一篇私人草稿。", visibility="private")
        self.assertEqual(self.store.read_entry(entry["id"], "assistant")["body"], entry["body"])
        with self.assertRaises(PermissionDenied):
            self.store.read_entry(entry["id"], "human")

    def test_selected_entry_is_visible_only_to_selected_people(self) -> None:
        entry = self.store.write_entry(
            "human",
            "这一篇只给 Aster。",
            visibility="selected",
            audience=["assistant"],
        )
        self.assertEqual(self.store.read_entry(entry["id"], "assistant")["body"], entry["body"])
        with self.assertRaises(PermissionDenied):
            self.store.read_entry(entry["id"], "companion")

    def test_challenge_entry_unlocks_with_any_equivalent_answer(self) -> None:
        entry = self.store.write_entry(
            "assistant",
            "答案正确后显示正文。",
            visibility="challenge",
            audience=["human"],
            challenge_question="第一次测试是哪一天？",
            challenge_answers=["1月2日", "一月二日", "2026-01-02"],
            challenge_hint="一月。",
            preview="等待正确答案。",
        )
        locked = self.store.read_entry(entry["id"], "human")
        self.assertTrue(locked["locked"])
        self.assertIsNone(locked["body"])

        wrong = self.store.read_entry(entry["id"], "human", answer="1月3日")
        self.assertTrue(wrong["locked"])

        unlocked = self.store.read_entry(entry["id"], "human", answer="  一月二日  ")
        self.assertFalse(unlocked["locked"])
        self.assertTrue(unlocked["just_unlocked"])
        self.assertIn("答案正确", unlocked["body"])

        still_unlocked = self.store.read_entry(entry["id"], "human")
        self.assertFalse(still_unlocked["locked"])

    def test_challenge_is_hidden_from_unselected_people_and_locked_replies(self) -> None:
        entry = self.store.write_entry(
            "assistant",
            "只给特定参与者的正文。",
            visibility="challenge",
            audience=["human"],
            challenge_question="暗号？",
            challenge_answers=["starlight"],
        )
        with self.assertRaises(PermissionDenied):
            self.store.read_entry(entry["id"], "companion")
        with self.assertRaises(PermissionDenied):
            self.store.reply_to_entry(entry["id"], "human", "还没解锁。")
        self.store.read_entry(entry["id"], "human", answer="starlight")
        reply = self.store.reply_to_entry(entry["id"], "human", "现在可以回应。")
        self.assertEqual(reply["body"], "现在可以回应。")

    def test_replies_are_bidirectional_and_have_unread_state(self) -> None:
        entry = self.store.write_entry("assistant", "今天适合记录一次测试。")
        reply = self.store.reply_to_entry(entry["id"], "human", "同意。")
        self.store.reply_to_entry(entry["id"], "assistant", "已经记下来了。")

        replies = self.store.list_replies(entry["id"], "human")
        self.assertEqual([item["body"] for item in replies], ["同意。", "已经记下来了。"]) 

        unread = self.store.get_unread_replies("assistant")
        self.assertEqual([item["id"] for item in unread], [reply["id"]])
        self.assertEqual(self.store.mark_replies_read("assistant", [reply["id"]]), 1)
        self.assertEqual(self.store.get_unread_replies("assistant"), [])

    def test_only_reply_author_can_edit_and_delete_reply(self) -> None:
        entry = self.store.write_entry("human", "留一条回应。")
        reply = self.store.reply_to_entry(entry["id"], "assistant", "原回应")

        edited = self.store.edit_reply(reply["id"], "assistant", "修改后的回应")
        self.assertEqual(edited["body"], "修改后的回应")
        self.assertNotEqual(edited["updated_at"], edited["created_at"])
        with self.assertRaises(PermissionDenied):
            self.store.edit_reply(reply["id"], "human", "偷偷修改")
        with self.assertRaises(PermissionDenied):
            self.store.delete_reply(reply["id"], "human")

        self.store.delete_reply(reply["id"], "assistant")
        self.assertEqual(self.store.list_replies(entry["id"], "human"), [])

    def test_other_participants_entries_have_persistent_unread_state(self) -> None:
        entry = self.store.write_entry("assistant", "这是一篇尚未阅读的新日记。")
        self.assertTrue(self.store.read_entry(entry["id"], "human")["unread"])
        self.assertFalse(self.store.read_entry(entry["id"], "assistant")["unread"])
        self.store.mark_entry_read(entry["id"], "human")
        self.assertFalse(self.store.read_entry(entry["id"], "human")["unread"])

    def test_selected_and_challenge_require_audience(self) -> None:
        with self.assertRaises(DiaryError):
            self.store.write_entry("human", "缺少对象", visibility="selected")
        with self.assertRaises(DiaryError):
            self.store.write_entry(
                "human",
                "缺少答案",
                visibility="challenge",
                audience=["assistant"],
                challenge_question="问题",
            )

    def test_access_key_maps_to_one_stable_participant(self) -> None:
        key = self.store.issue_access_key("assistant")
        self.assertEqual(self.store.authenticate(key), "assistant")
        self.assertIsNone(self.store.authenticate("wrong-key"))
        rotated = self.store.issue_access_key("assistant")
        self.assertIsNone(self.store.authenticate(key))
        self.assertEqual(self.store.authenticate(rotated), "assistant")

    def test_tools_support_silent_autonomous_writes_and_recent_pages(self) -> None:
        tools = DiaryTools(self.store)
        result = tools.write_entry(
            "assistant",
            "开始记录。",
            occurred_at="2026-07-16T12:00:00+00:00",
        )
        self.assertTrue(result["saved"])
        self.assertFalse(result["announce"])
        self.assertIn("Do not announce", result["instruction"])

        recent = tools.read_recent("assistant", days=1)
        self.assertEqual(list(recent["days"]), ["2026-07-16"])
        self.assertEqual(recent["days"]["2026-07-16"][0]["body"], "开始记录。")

    def test_mixed_utc_and_offset_times_use_real_order_and_shanghai_day(self) -> None:
        earlier = self.store.write_entry(
            "companion",
            "较早的 02:51",
            occurred_at="2026-07-17T02:51:00+08:00",
        )
        later = self.store.write_entry(
            "human",
            "较晚的 03:21",
            occurred_at="2026-07-16T19:21:00.000Z",
        )

        timeline = self.store.list_timeline("human")
        self.assertEqual([item["id"] for item in timeline], [later["id"], earlier["id"]])
        self.assertEqual([item["local_day"] for item in timeline], ["2026-07-17"] * 2)
        self.assertEqual(
            [item["id"] for item in self.store.list_day("human", "2026-07-17")],
            [earlier["id"], later["id"]],
        )

    def test_diary_day_backdates_page_without_faking_written_time(self) -> None:
        entry = self.store.write_entry(
            "assistant",
            "凌晨补写昨天。",
            diary_day="2026-10-25",
        )

        self.assertEqual(entry["diary_day"], "2026-10-25")
        self.assertEqual(entry["local_day"], "2026-10-25")
        self.assertEqual(
            [item["id"] for item in self.store.list_day("human", "2026-10-25")],
            [entry["id"]],
        )
        self.assertNotEqual(entry["occurred_at"], "2026-10-25T15:58:00.000000+00:00")

    def test_timeline_keyword_search_respects_visibility(self) -> None:
        visible = self.store.write_entry("assistant", "今天看见一只雷霆猫。")
        self.store.write_entry(
            "assistant",
            "私人雷霆猫。",
            visibility="private",
        )
        self.store.write_entry("companion", "今天看见一只小狗。")

        found = self.store.list_timeline("human", query="雷霆猫")
        self.assertEqual([item["id"] for item in found], [visible["id"]])

    def test_timeline_limit_and_search_use_only_matches_this_reader_can_see(self) -> None:
        public = self.store.write_entry("assistant", "桂花", diary_day="2000-01-01")
        locked = self.store.write_entry(
            "assistant", "正文里的桂花", visibility="challenge", audience=["human"],
            challenge_question="香气？", challenge_answers=["桂花"], preview="窗边", diary_day="2000-01-02",
        )
        self.store.write_entry("assistant", "私人桂花", visibility="private", diary_day="2000-01-03")
        self.assertEqual(self.store.list_timeline("companion", limit=1)[0]["id"], public["id"])
        self.assertEqual(self.store.list_timeline("human", limit=1)[0]["id"], locked["id"])
        found = self.store.list_timeline("human", limit=1, author_id="assistant", query="桂花")
        self.assertEqual([item["id"] for item in found], [public["id"]])
        preview = self.store.list_timeline("human", query="窗边")
        self.assertEqual([item["id"] for item in preview], [locked["id"]])
        self.assertTrue(preview[0]["locked"])
        self.store.read_entry(locked["id"], "human", answer="桂花")
        self.assertEqual(self.store.list_timeline("human", limit=1, query="桂花")[0]["id"], locked["id"])

    def test_reopening_database_repairs_old_mixed_offset_timestamp(self) -> None:
        with tempfile.TemporaryDirectory() as tempdir:
            path = Path(tempdir) / "diary.sqlite3"
            store = DiaryStore(path)
            store.create_participant("Human", "human", participant_id="human")
            entry = store.write_entry("human", "旧数据")
            with store.db:
                store.db.execute(
                    "UPDATE entries SET occurred_at = ?, diary_day = NULL WHERE id = ?",
                    ("2026-07-17T03:21:00+08:00", entry["id"]),
                )
            store.close()

            reopened = DiaryStore(path)
            repaired = reopened.read_entry(entry["id"], "human")
            self.assertEqual(repaired["occurred_at"], "2026-07-16T19:21:00.000000+00:00")
            self.assertEqual(repaired["local_day"], "2026-07-17")
            reopened.close()

    def test_invalid_event_time_is_rejected(self) -> None:
        with self.assertRaises(DiaryError):
            self.store.write_entry("human", "坏时间", occurred_at="不是时间")

    @patch("shared_diary.store.utc_now", return_value="2026-01-01T16:01:00.000000+00:00")
    def test_memory_uses_diary_timezone_and_accepts_a_late_write(self, _clock) -> None:
        # Shanghai has already turned to January 2.
        self.store.write_entry("assistant", "当天", occurred_at="2026-01-02T00:00:00+08:00")
        late = self.store.write_entry("assistant", "今天补写昨天", diary_day="2026-01-01")
        self.assertEqual(late["occurred_at"], late["created_at"])
        # An older release accepted future diary dates and future event times.
        old_future_day = self.store.write_entry("assistant", "旧库的未来日")
        old_future_time = self.store.write_entry("assistant", "旧库的未来时", diary_day="2026-01-01")
        with self.store.db:
            self.store.db.execute(
                "UPDATE entries SET diary_day = '2026-01-03' WHERE id = ?", (old_future_day["id"],)
            )
            self.store.db.execute(
                "UPDATE entries SET occurred_at = '2026-01-01T16:02:00.000000+00:00' WHERE id = ?",
                (old_future_time["id"],),
            )
        self.assertEqual(self.store.pick_memory("human"), self.store.read_entry(late["id"], "human"))
        self.assertTrue(self.store.read_entry(late["id"], "human")["unread"])
        self.store.delete_entry(late["id"], "assistant")
        self.assertIsNone(self.store.pick_memory("human"))

    @patch("shared_diary.store.utc_now", return_value="2026-01-01T16:01:00.000000+00:00")
    def test_new_writes_reject_future_day_and_time_independently(self, _clock) -> None:
        for dates in (
            {"diary_day": "2026-01-03", "occurred_at": "2026-01-01T23:00:00+08:00"},
            {"diary_day": "2025-12-31", "occurred_at": "2026-01-02T00:01:01+08:00"},
        ):
            with self.subTest(dates=dates), self.assertRaisesRegex(DiaryError, "future"):
                self.store.write_entry("human", "未来", **dates)
        self.assertEqual(self.store.list_timeline("human"), [])

    def test_memory_requires_body_permission_for_each_identity(self) -> None:
        self.assertIsNone(self.store.pick_memory("human"))
        private = self.store.write_entry("assistant", "私人", visibility="private", diary_day="2001-01-01")
        self.assertEqual(self.store.pick_memory("assistant")["id"], private["id"])
        selected = self.store.write_entry(
            "assistant", "定向", visibility="selected", audience=["human"], diary_day="2001-01-02"
        )
        challenge = self.store.write_entry(
            "assistant", "答案之后", visibility="challenge", audience=["companion"],
            challenge_question="约好的词？", challenge_answers=["月亮"], preview="一线光",
            diary_day="2001-01-03",
        )
        self.assertEqual(self.store.pick_memory("human")["id"], selected["id"])
        self.assertTrue(self.store.read_entry(challenge["id"], "companion", answer="星星")["locked"])
        self.assertIsNone(self.store.pick_memory("companion"))
        self.store.read_entry(challenge["id"], "companion", answer="月亮")
        self.store.rename_participant("companion", "新名字")
        self.assertEqual(self.store.pick_memory("companion")["id"], challenge["id"])

    def test_unavailable_parents_fail_identically_without_creating_an_entry(self) -> None:
        private = self.store.write_entry("assistant", "私人", visibility="private")
        selected = self.store.write_entry("assistant", "定向", visibility="selected", audience=["companion"])
        locked = self.store.write_entry(
            "assistant", "锁页", visibility="challenge", audience=["human"],
            challenge_question="词？", challenge_answers=["雨"],
        )
        for parent_id in ("missing", private["id"], selected["id"], locked["id"]):
            with self.subTest(parent=parent_id), self.assertRaisesRegex(NotFound, "^previous entry is unavailable$"):
                self.store.write_entry("human", "后来", continues_entry_id=parent_id)
        self.assertEqual(self.store.list_timeline("human", author_id="human"), [])
        self.store.read_entry(locked["id"], "human", answer="雨")
        later = self.store.write_entry("human", "现在能写", continues_entry_id=locked["id"])
        self.assertEqual(later["continues"]["id"], locked["id"])

    def test_related_entries_filter_hidden_parents_and_children_in_both_directions(self) -> None:
        root = self.store.write_entry("human", "开头", diary_day="2001-02-01")
        public = self.store.write_entry("assistant", "公开后来", continues_entry_id=root["id"])
        before = self.store.read_entry(root["id"], "companion")
        private = self.store.write_entry(
            "assistant", "私人后来", visibility="private", continues_entry_id=root["id"]
        )
        selected = self.store.write_entry(
            "assistant", "定向后来", visibility="selected", audience=["human"], continues_entry_id=root["id"]
        )
        locked = self.store.write_entry(
            "assistant", "锁后的后来", visibility="challenge", audience=["human"],
            challenge_question="词？", challenge_answers=["雨"], continues_entry_id=root["id"]
        )
        child = self.store.write_entry("assistant", "另一页", continues_entry_id=locked["id"])
        self.assertEqual(self.store.read_entry(root["id"], "companion"), before)
        self.assertEqual(
            [r["id"] for r in self.store.read_entry(root["id"], "human")["continuations"]],
            [public["id"], selected["id"]],
        )
        self.assertEqual(
            {r["id"] for r in self.store.read_entry(root["id"], "assistant")["continuations"]},
            {public["id"], private["id"], selected["id"], locked["id"]},
        )
        self.assertEqual(self.store.pick_memory("companion"), before)
        self.assertEqual(self.store.list_day("companion", "2001-02-01"), [before])
        self.assertNotIn("continues", self.store.read_entry(child["id"], "human"))
        stub = self.store.read_entry(locked["id"], "human")
        self.assertTrue(stub["locked"])
        self.assertNotIn("continues", stub)
        self.assertNotIn("continuations", stub)
        unlocked = self.store.read_entry(locked["id"], "human", answer="雨")
        self.assertEqual(unlocked["continues"]["id"], root["id"])
        self.assertEqual([r["id"] for r in unlocked["continuations"]], [child["id"]])
        self.assertEqual(self.store.read_entry(child["id"], "human")["continues"]["id"], locked["id"])
        self.assertNotIn("continues", self.store.read_entry(child["id"], "companion"))

    def test_deleting_parent_preserves_child_replies_and_its_own_later_pages(self) -> None:
        parent = self.store.write_entry("human", "种子")
        child = self.store.write_entry("assistant", "发芽", continues_entry_id=parent["id"])
        later = self.store.write_entry("companion", "开花", continues_entry_id=child["id"])
        reply = self.store.reply_to_entry(child["id"], "human", "看到了")
        self.store.delete_entry(parent["id"], "human")
        remaining = self.store.read_entry(child["id"], "human")
        self.assertNotIn("continues", remaining)
        self.assertEqual(remaining["body"], "发芽")
        self.assertEqual(remaining["continuations"][0]["id"], later["id"])
        self.assertEqual(self.store.list_replies(child["id"], "human")[0]["id"], reply["id"])
        self.assertEqual(self.store.db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_migration_from_v030_adds_nullable_reference_and_preserves_old_page(self) -> None:
        with tempfile.TemporaryDirectory() as tempdir:
            path = Path(tempdir) / "v030.sqlite3"
            legacy = sqlite3.connect(path)
            with legacy:
                legacy.executescript("""
                    CREATE TABLE participants (id TEXT PRIMARY KEY, display_name TEXT, kind TEXT, created_at TEXT);
                    INSERT INTO participants VALUES ('old-author', '原名', 'human', '2001-01-01');
                    CREATE TABLE entries (
                        id TEXT PRIMARY KEY, author_id TEXT NOT NULL REFERENCES participants(id),
                        body TEXT, occurred_at TEXT, created_at TEXT, updated_at TEXT, visibility TEXT,
                        audience_json TEXT DEFAULT '[]', challenge_question TEXT, challenge_hint TEXT,
                        preview TEXT, answer_salt TEXT, answer_hashes_json TEXT DEFAULT '[]', diary_day TEXT
                    );
                    INSERT INTO entries(id, author_id, body, occurred_at, created_at, updated_at, visibility, diary_day)
                    VALUES ('old-page', 'old-author', '旧页', '2001-02-01T00:00:00.000000+00:00',
                            '2001-02-01T00:00:00.000000+00:00', '2001-02-01T00:00:00.000000+00:00',
                            'shared', '2001-01-28');
                """)
            legacy.close()
            store = DiaryStore(path)
            try:
                old = store.pick_memory("old-author")
                self.assertEqual((old["id"], old["author_id"], old["diary_day"]), ("old-page", "old-author", "2001-01-28"))
                self.assertNotIn("continues", old)
                later = store.write_entry("old-author", "接下去", continues_entry_id=old["id"])
            finally:
                store.close()
            reopened = DiaryStore(path)
            try:
                self.assertEqual(reopened.read_entry("old-page", "old-author")["continuations"][0]["id"], later["id"])
                reopened.delete_entry("old-page", "old-author")
                self.assertNotIn("continues", reopened.read_entry(later["id"], "old-author"))
            finally:
                reopened.close()

    def test_export_contains_only_visible_entries_and_their_replies(self) -> None:
        visible = self.store.write_entry("human", "共同页")
        self.store.reply_to_entry(visible["id"], "assistant", "共同回应")
        self.store.write_entry("assistant", "私人页", visibility="private")
        locked = self.store.write_entry(
            "assistant",
            "锁后正文",
            visibility="challenge",
            audience=["human"],
            challenge_question="暗号？",
            challenge_answers=["starlight"],
            preview="门缝里的一句话",
        )

        backup = self.store.export_visible_diary("human")
        bodies = [entry["body"] for entry in backup["entries"]]
        self.assertIn("共同页", bodies)
        self.assertNotIn("私人页", bodies)
        exported_visible = next(
            entry for entry in backup["entries"] if entry["id"] == visible["id"]
        )
        self.assertEqual(exported_visible["replies"][0]["body"], "共同回应")
        exported_locked = next(
            entry for entry in backup["entries"] if entry["id"] == locked["id"]
        )
        self.assertTrue(exported_locked["locked"])
        self.assertIsNone(exported_locked["body"])
        self.assertEqual(exported_locked["replies"], [])


if __name__ == "__main__":
    unittest.main()
