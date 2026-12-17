"""Local disposable access only. No payment-provider or hosted calls."""
import unittest
from pathlib import Path
from uuid import uuid4

from bootstrap_local import sql

ROOT = Path(__file__).resolve().parents[3]


class ComplimentaryAccess(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        migration = next((ROOT/'supabase/migrations').glob('*appstore_feedback_retention_and_complimentary_access.sql'))
        sql(migration.read_text())

    def test_grant_expires_without_payment_and_preserves_paid_precedence(self):
        owner = str(uuid4())
        try:
            sql(f"insert into auth.users(id,is_anonymous) values('{owner}',false)")
            sql(f"insert into lynxr_feature_grants(creator_id,feature,note) values('{owner}','complimentary_pro','Synthetic local test')")
            self.assertEqual(sql(f"select plan_code from entitlement_for('{owner}')"), 'pro')
            self.assertEqual(sql(f"select count(*) from lynxr_billing where creator_id='{owner}'"), '0')
            sql(f"update lynxr_feature_grants set granted_at=now()-interval '31 days' where creator_id='{owner}'")
            self.assertEqual(sql(f"select plan_code from entitlement_for('{owner}')"), 'free')
            self.assertNotIn('complimentary_pro', sql(f"select features_for('{owner}')"))
            sql(f"insert into lynxr_billing(creator_id,plan_code,status) values('{owner}','max','active')")
            self.assertEqual(sql(f"select plan_code from entitlement_for('{owner}')"), 'max')
            sql(f"update lynxr_feature_grants set granted_at=now()+interval '1 day' where creator_id='{owner}'")
            sql(f"delete from lynxr_billing where creator_id='{owner}'")
            self.assertEqual(sql(f"select plan_code from entitlement_for('{owner}')"), 'free')
        finally:
            sql(f"delete from auth.users where id='{owner}'")
