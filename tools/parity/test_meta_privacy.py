"""Actual local PostgreSQL privacy-event races, receipts and RLS. Fixtures only."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
import importlib.util
import time
import unittest
import uuid
from urllib.request import Request, urlopen

import test_display_vault as vault
from test_display_vault import VaultFixture, json_sql, literal, sql


class MetaPrivacyTests(VaultFixture, unittest.TestCase):
    platform = 'instagram'
    api = 'instagram_graph_v25'
    complete = vault.InstagramVaultTests.complete
    revision = vault.InstagramVaultTests.revision

    def setUp(self):
        super().setUp()
        self.fields['platform_user_id'] = str(uuid.uuid4().int)[:30]
        self.subject = self.fields['subject_hash']
        self.request, self.code = uuid.uuid4().hex*2, uuid.uuid4().hex*2
        self.before = (datetime.now(timezone.utc)+timedelta(seconds=1)).isoformat()

    def tearDown(self):
        super().tearDown()
        sql(f"delete from public.lynxr_meta_withdrawals where subject_hash='{self.subject}'; delete from public.lynxr_meta_deletions where request_hash='{self.request}';")

    def args(self, before=None):
        return f"'{self.subject}','{self.fields['platform_user_id']}',{literal(before or self.before)}::timestamptz"

    def withdraw(self, before=None):
        return sql(f"set role service_role; select public.record_meta_disconnect({self.args(before)});")

    def delete(self, code=None):
        return json.loads(sql(f"set role service_role; select public.complete_meta_deletion({self.args()},'{self.request}','{code or self.code}');"))

    def status(self):
        return json.loads(sql(f"set role service_role; select public.meta_deletion_status('{self.code}');") or "null")

    def test_withdrawal_before_first_grant_blocks_late_claimed_completion(self):
        self.assertEqual(self.withdraw(), '0')
        self.assertEqual(self.complete(), 'f')
        self.assertEqual(sql(f"select count(*) from public.lynxr_platform_tokens where creator_id='{self.owner}';"), '0')
        self.assertEqual(sql(f"select count(*) from public.lynxr_meta_withdrawals where subject_hash='{self.subject}';"), '1')

    def test_actual_concurrent_completion_and_deletion_never_leave_a_grant(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            complete = pool.submit(self.complete)
            deletion = pool.submit(self.delete)
            self.assertIn(complete.result(), ('t', 'f'))
            self.assertEqual(deletion.result()['status'], 'completed')
        self.assertEqual(sql(f"select count(*) from public.lynxr_platform_tokens where creator_id='{self.owner}';"), '0')
        self.assertEqual(self.status()['status'], 'completed')

    def test_in_flight_refresh_rotation_cannot_escape_provider_deletion(self):
        self.assertEqual(self.complete(), 't')
        label = 'meta-fixture-' + uuid.uuid4().hex
        with ThreadPoolExecutor(max_workers=2) as pool:
            refresh = pool.submit(sql, f"begin; set application_name='{label}'; update public.lynxr_platform_tokens set grant_revision=gen_random_uuid() where creator_id='{self.owner}'; select pg_sleep(1); commit;")
            # Observe the real transaction holding the grant row, without adding
            # synchronization hooks to production code or assuming thread order.
            for _ in range(40):
                if sql(f"select count(*) from pg_stat_activity where application_name='{label}' and wait_event='PgSleep';") == '1':
                    break
                time.sleep(.01)
            else:
                self.fail('refresh fixture did not acquire the grant row')
            deletion = pool.submit(self.delete)
            refresh.result()
            self.assertEqual(deletion.result()['status'], 'completed')
        self.assertEqual(sql(f"select count(*) from public.lynxr_platform_tokens where creator_id='{self.owner}';"), '0')

    def test_new_explicit_authorization_survives_delayed_withdrawal_and_old_replay(self):
        past = (datetime.now(timezone.utc)-timedelta(seconds=10)).isoformat()
        sql(f"update public.lynxr_oauth_states set created_at=now()-interval '20 seconds' where state='{self.state}';")
        self.assertEqual(self.withdraw(past), '0')
        self.assertEqual(self.complete(), 'f')
        self.state, self.claim = uuid.uuid4().hex*2, str(uuid.uuid4())
        sql(f"insert into public.lynxr_oauth_states(state,creator_id,platform,handle,expires_at,provider_api,claim_id) values('{self.state}','{self.owner}','instagram','{self.handle}',now()+interval '10 minutes','instagram_graph_v25','{self.claim}');")
        self.assertEqual(self.complete(), 't')
        revision = self.revision()
        self.assertEqual(self.withdraw(past), '0')
        self.assertEqual(self.revision(), revision)
        older = (datetime.now(timezone.utc)-timedelta(seconds=30)).isoformat()
        self.assertEqual(self.withdraw(older), '0')
        retained = sql(f"select deleted_before={literal(past)}::timestamptz from public.lynxr_meta_withdrawals where subject_hash='{self.subject}';")
        self.assertEqual(retained, 't')

    def test_delayed_event_deletes_a_later_exchange_from_an_earlier_authorization(self):
        sql(f"update public.lynxr_oauth_states set created_at=now()-interval '20 seconds' where state='{self.state}';")
        past = (datetime.now(timezone.utc)-timedelta(seconds=10)).isoformat()
        self.assertEqual(self.complete(),'t')
        self.assertEqual(self.withdraw(past),'1')
        self.assertEqual(sql(f"select count(*) from public.lynxr_platform_tokens where creator_id='{self.owner}';"),'0')
        self.assertEqual(sql("select has_column_privilege('authenticated','public.lynxr_platform_tokens','authorization_started_at','select');"),'f')

    def test_private_figures_metadata_and_derived_summary_are_removed_atomically(self):
        self.assertEqual(self.complete(), 't')
        post = sql(f"insert into public.lynxr_posts(creator_id,platform,handle,url,canonical_url,views) values('{self.owner}','instagram','{self.handle}','https://www.instagram.com/reel/SYNTHETIC/','https://www.instagram.com/reel/SYNTHETIC/',7) returning id;")
        metrics = {'avg_watch_ms':120,'total_watch_ms':None,'finished_rate':None,'skipped_3s_rate':None,'reach':None,'sources':None}
        self.assertEqual(sql(f"set role service_role; select public.record_platform_insights('{self.owner}',{post},'{self.revision()}',0,now(),{json_sql(metrics)},'9001',14);"),'t')
        evidence = sql(f"select evidence_revision from public.lynxr_post_insights where post_id={post};")
        brain = {'v':1,'unknownExtension':True,'how_people_watch':{'source_revisions':[evidence],'posts_counted':1}}
        self.assertEqual(sql(f"set role service_role; select public.store_creator_brain('{self.owner}',{json_sql(brain)},now());"),'t')
        self.assertEqual(self.delete()['status'], 'completed')
        self.assertEqual(sql(f"select count(*) from public.lynxr_post_insights where creator_id='{self.owner}';"), '0')
        self.assertEqual(sql(f"select views,insights_state,platform_media_id is null,duration_s is null from public.lynxr_posts where id={post};"),'7|no_token|t|t')
        stored = json.loads(sql(f"select body from public.lynxr_creator_brain where creator_id='{self.owner}';"))
        self.assertNotIn('how_people_watch',stored)
        self.assertTrue(stored['unknownExtension'])
        self.assertEqual(sql(f"select count(*) from auth.users where id='{self.owner}';"),'1')

    def test_receipt_is_idempotent_and_contains_only_status_and_dates(self):
        first = self.delete()
        with ThreadPoolExecutor(max_workers=2) as pool:
            repeated = list(pool.map(lambda _: self.delete(), range(2)))
        self.assertEqual(repeated,[first,first])
        self.assertEqual(self.status(),first)
        self.assertEqual(set(first),{'status','completedAt','expiresAt'})
        self.assertEqual(sql(f"select count(*) from public.lynxr_meta_deletions where request_hash='{self.request}';"),'1')
        columns = sql("select column_name from information_schema.columns where table_schema='public' and table_name='lynxr_meta_deletions' order by column_name;")
        self.assertEqual(columns.splitlines(),['code_hash','completed_at','expires_at','request_hash'])

    def test_receipt_failure_rolls_back_deletion_and_withdrawal(self):
        self.delete()
        # Model a new consent boundary after the earlier event, then a conflicting
        # receipt write. Transaction failure must not partially revoke this grant.
        sql(f"delete from public.lynxr_meta_withdrawals where subject_hash='{self.subject}';")
        self.assertEqual(self.complete(),'t')
        revision = self.revision()
        with self.assertRaises(RuntimeError):
            self.delete(code='b'*64)
        self.assertEqual(self.revision(),revision)
        self.assertEqual(sql(f"select count(*) from public.lynxr_meta_withdrawals where subject_hash='{self.subject}';"),'0')

    def test_expiry_lookup_and_explicit_cleanup_remove_only_expired_state(self):
        self.delete()
        sql(f"update public.lynxr_meta_deletions set expires_at=now()-interval '1 second' where request_hash='{self.request}';")
        self.assertIsNone(self.status())
        self.assertEqual(sql(f"select count(*) from public.lynxr_meta_withdrawals where subject_hash='{self.subject}';"),'1')
        sql(f"update public.lynxr_meta_withdrawals set expires_at=now()-interval '1 second' where subject_hash='{self.subject}'; set role service_role; select public.purge_expired_meta_privacy();")
        self.assertEqual(sql(f"select count(*) from public.lynxr_meta_withdrawals where subject_hash='{self.subject}';"),'0')

    def test_busy_cleanup_never_exposes_expired_receipt_and_can_be_retried(self):
        self.delete()
        sql(f"update public.lynxr_meta_deletions set expires_at=now()-interval '1 second' where request_hash='{self.request}';")
        label = 'meta-cleanup-' + uuid.uuid4().hex
        with ThreadPoolExecutor(max_workers=1) as pool:
            maintenance = pool.submit(sql, f"begin; set application_name='{label}'; select pg_advisory_xact_lock(hashtextextended('lynxr-meta-cleanup:v1',0)); select pg_sleep(2); commit;")
            for _ in range(40):
                if sql(f"select count(*) from pg_stat_activity where application_name='{label}' and wait_event='PgSleep';") == '1':
                    break
                time.sleep(.01)
            else:
                self.fail('cleanup fixture did not acquire its transaction lock')
            self.assertIsNone(self.status())
            self.assertEqual(sql(f"select count(*) from public.lynxr_meta_deletions where request_hash='{self.request}';"),'1')
            maintenance.result()
        sql("set role service_role; select public.purge_expired_meta_privacy();")
        self.assertEqual(sql(f"select count(*) from public.lynxr_meta_deletions where request_hash='{self.request}';"),'0')

    def test_owner_anonymous_and_staff_sessions_cannot_read_or_call_private_contracts(self):
        self.delete()
        for role in ('anon','authenticated'):
            for table in ('lynxr_meta_deletions','lynxr_meta_withdrawals'):
                self.assertEqual(sql(f"select has_table_privilege('{role}','public.{table}','select');"),'f')
                with self.assertRaises(RuntimeError):
                    sql(f"set role {role}; select * from public.{table};")
            for function in ('complete_meta_deletion(text,text,timestamptz,text,text)','meta_deletion_status(text)', 'record_meta_disconnect(text,text,timestamptz)','purge_expired_meta_privacy()'):
                self.assertEqual(sql(f"select has_function_privilege('{role}','public.{function}','execute');"),'f')

    def test_actual_local_postgrest_receipt_contract(self):
        spec = importlib.util.spec_from_file_location('meta_local_env', vault.ROOT / 'mobile/tools/local_env.py')
        env_module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(env_module)
        config = env_module.local_status()
        self.assertEqual(config['API_URL'], 'http://127.0.0.1:54421')
        def rpc(name, body):
            req = Request(config['API_URL']+'/rest/v1/rpc/'+name, method='POST',
                          headers={'apikey':config['SERVICE_ROLE_KEY'], 'Authorization':'Bearer '+config['SERVICE_ROLE_KEY'], 'Content-Type':'application/json'},
                          data=json.dumps(body).encode())
            with urlopen(req,timeout=15) as response:
                return json.load(response)
        self.assertEqual(self.complete(), 't')
        self.before = (datetime.now(timezone.utc)+timedelta(seconds=1)).isoformat()
        receipt = rpc('complete_meta_deletion', {'p_subject':self.subject,'p_user':self.fields['platform_user_id'],
                      'p_before':self.before,'p_request':self.request,'p_code':self.code})
        self.assertEqual(receipt['status'], 'completed')
        self.assertEqual(rpc('meta_deletion_status',{'p_code':self.code}),receipt)
        self.assertIsNone(rpc('meta_deletion_status',{'p_code':'a'*64}))
        self.assertEqual(sql(f"select count(*) from public.lynxr_platform_tokens where creator_id='{self.owner}';"),'0')

    def test_missing_subject_digest_cannot_bypass_event_fence(self):
        del self.fields['subject_hash']
        with self.assertRaises(RuntimeError):
            self.complete()
        self.assertEqual(sql(f"select count(*) from public.lynxr_platform_tokens where creator_id='{self.owner}';"),'0')


if __name__ == '__main__':
    unittest.main()
