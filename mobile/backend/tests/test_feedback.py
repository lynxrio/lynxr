"""Disposable local SQL only. Never deletes a real account."""
import unittest
from pathlib import Path
from uuid import uuid4

from bootstrap_local import sql

ROOT = Path(__file__).resolve().parents[3]


class FeedbackContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sql((ROOT/'supabase/feedback_table.sql').read_text())
        sql((ROOT/'supabase/delete_account.sql').read_text())

    def test_owner_insert_staff_read_and_deletion_purge(self):
        a, b, staff = (str(uuid4()) for _ in range(3))
        def user(uid, statement):
            return sql(f"begin; set local role authenticated; set local request.jwt.claim.sub='{uid}'; {statement}; commit;")
        try:
            sql(f"insert into auth.users(id,is_anonymous) values('{a}',false),('{b}',false),('{staff}',false); insert into lynxr_staff(id) values('{staff}');")
            user(a, f"insert into lynxr_feedback(creator_id,kind,message) values('{a}','broken','explicit synthetic feedback');")
            with self.assertRaises(RuntimeError):
                user(b, f"insert into lynxr_feedback(creator_id,message) values('{a}','foreign');")
            self.assertEqual(user(b, 'select count(*) from lynxr_feedback'), '0')
            self.assertEqual(user(a, 'select count(*) from lynxr_feedback'), '0')
            self.assertGreaterEqual(int(user(staff, 'select count(*) from lynxr_feedback')), 1)
            user(a, 'select delete_own_account()')
            self.assertEqual(sql(f"select count(*) from lynxr_feedback where creator_id='{a}' or message='explicit synthetic feedback'"), '0')
            self.assertEqual(sql(f"select count(*) from auth.users where id='{b}'"), '1')
        finally:
            sql(f"delete from auth.users where id in ('{a}','{b}','{staff}');")
