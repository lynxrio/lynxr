"""Real isolated Postgres serialization; never hosted DB or Stripe.

Installs only the local checked-in contract. Separate connections share short-lived
synthetic Auth fixtures, registered for cleanup after every case. Temporary local
test prices are restored even on a class setup failure.
"""
import json
import importlib.util
import sys
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'mobile/backend/tests'))
from bootstrap_local import sql  # noqa: E402

SCHEMA = ROOT / 'supabase/billing_checkout_attempts.sql'
MIGRATION = ROOT / 'supabase/migrations/20261220070000_serialize_checkout_attempts.sql'


def literal(value):
    return 'null' if value is None else "'" + str(value).replace("'", "''") + "'"


class CheckoutAttempts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.prices = json.loads(sql("select jsonb_object_agg(code,provider_price_id) from lynxr_billing_plans where code in ('pro','max')"))
        def restore_prices():
            for plan, price in cls.prices.items():
                sql(f"update lynxr_billing_plans set provider_price_id={literal(price)} where code={literal(plan)}")
        cls.addClassCleanup(restore_prices)
        # Dedicated, explicitly named local container only; no hosted config.
        sql('begin;\n'+MIGRATION.read_text()+'\n'+MIGRATION.read_text()+'\ncommit;')
        sql("update lynxr_billing_plans set provider_price_id='price_local_'||code where code in ('pro','max')")

    def fixture(self):
        owner = str(uuid4())
        sql(f"insert into auth.users(id,is_anonymous) values('{owner}',false)")
        def cleanup():
            sql(f"delete from lynxr_checkout_attempts where creator_id='{owner}'; delete from auth.users where id='{owner}'")
        self.addCleanup(cleanup)
        return owner

    def test_parallel_same_and_different_plan_claims_create_exactly_one_attempt(self):
        owner = self.fixture()
        def claim(plan):
            return json.loads(sql(f"set role service_role; select begin_checkout_attempt('{owner}','{plan}')"))
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(claim, ['pro','max','pro','max']))
        self.assertEqual(sum(r['result']=='created' for r in results), 1)
        self.assertEqual(sum(r['result']=='checkout_pending' for r in results), 3)
        self.assertEqual(len({r['attemptId'] for r in results}), 1)
        self.assertEqual(sql(f"select count(*) from lynxr_checkout_attempts where creator_id='{owner}'"), '1')

    def test_pending_attempt_and_account_deletion_serialize_on_same_owner(self):
        owner = self.fixture()
        def operation(kind):
            statement = f"set role service_role; select begin_checkout_attempt('{owner}','pro')" if kind=='claim' else f"begin; set local role authenticated; select set_config('request.jwt.claim.sub','{owner}',true); select delete_own_account(); commit;"
            try:
                return kind, True, sql(statement)
            except RuntimeError as error:
                return kind, False, str(error)
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = dict((kind,(ok,value)) for kind,ok,value in pool.map(operation,['claim','delete']))
        if results['claim'][0]:
            self.assertFalse(results['delete'][0])
            self.assertIn('active_subscription',results['delete'][1])
            self.assertEqual(sql(f"select count(*) from auth.users where id='{owner}'"),'1')
        else:
            self.assertTrue(results['delete'][0])
            self.assertIn('owner_missing',results['claim'][1])
            self.assertEqual(sql(f"select count(*) from lynxr_checkout_attempts where creator_id='{owner}'"),'0')

    def test_rls_rpc_denial_and_foreign_key_protect_pending_record(self):
        owner = self.fixture()
        sql(f"select begin_checkout_attempt('{owner}','pro')")
        for role in ['anon','authenticated']:
            for statement in [
                'select * from lynxr_checkout_attempts',
                f"update lynxr_checkout_attempts set state='expired' where creator_id='{owner}'",
                f"delete from lynxr_checkout_attempts where creator_id='{owner}'",
                f"insert into lynxr_checkout_attempts(creator_id,attempt_id,plan_code,provider_price_id,state) values('{uuid4()}',gen_random_uuid(),'pro','price_forged','expired')",
                f"select begin_checkout_attempt('{owner}','pro')",
                f"select mark_checkout_uncertain('{owner}',gen_random_uuid(),null)",
                f"select record_checkout_session('{owner}',gen_random_uuid(),'cs_test_attack','expired',null,now())",
            ]:
                with self.subTest(role=role, statement=statement):
                    with self.assertRaises(RuntimeError):
                        sql(f"set role {role}; {statement}")
        with self.assertRaises(RuntimeError):
            sql(f"delete from auth.users where id='{owner}'")
        self.assertEqual(sql(f"select count(*) from auth.users where id='{owner}'"),'1')

    def test_uncertainty_never_expires_by_clock_and_known_receipt_can_resume(self):
        owner = self.fixture()
        first = json.loads(sql(f"select begin_checkout_attempt('{owner}','pro')"))
        attempt = first['attemptId']
        sql(f"select mark_checkout_uncertain('{owner}','{attempt}',null); update lynxr_checkout_attempts set created_at=now()-interval '10 days',expires_at=now()-interval '9 days' where creator_id='{owner}'")
        second = json.loads(sql(f"select begin_checkout_attempt('{owner}','max')"))
        self.assertEqual(second['result'],'checkout_pending')
        self.assertEqual(second['attemptId'],attempt)
        sql(f"select mark_checkout_uncertain('{owner}','{attempt}','cs_test_receipt')")
        resumed = json.loads(sql(f"select begin_checkout_attempt('{owner}','pro')"))
        self.assertEqual(resumed['result'],'resume')
        self.assertEqual(resumed['sessionId'],'cs_test_receipt')

    def test_atomic_claim_rechecks_subscriptions_and_preserves_non_stripe_grants(self):
        for provider,status in [('stripe',s) for s in ['active','trialing','past_due','paused','incomplete','unpaid']]+[('comp','active'),('internal','active')]:
            with self.subTest(provider=provider,status=status):
                owner=self.fixture()
                sql(f"insert into lynxr_billing(creator_id,provider,status,plan_code) values('{owner}','{provider}','{status}','max')")
                result=json.loads(sql(f"select begin_checkout_attempt('{owner}','pro')"))
                self.assertEqual(result['result'],'already_subscribed' if provider=='stripe' else 'created')
                if provider=='stripe':self.assertEqual(sql(f"select count(*) from lynxr_checkout_attempts where creator_id='{owner}'"),'0')

    def test_changed_plan_or_price_never_silently_resumes_different_terms(self):
        owner=self.fixture()
        attempt=json.loads(sql(f"select begin_checkout_attempt('{owner}','pro')"))['attemptId']
        sql(f"select record_checkout_session('{owner}','{attempt}','cs_test_price','open',null,now())")
        other=json.loads(sql(f"select begin_checkout_attempt('{owner}','max')"))
        self.assertEqual(other['result'],'resume')
        self.assertFalse(other['canResume'])
        changed=json.loads(sql(f"begin; update lynxr_billing_plans set provider_price_id='price_changed_fixture' where code='pro'; select begin_checkout_attempt('{owner}','pro'); rollback;"))
        self.assertEqual(changed['result'],'resume')
        self.assertFalse(changed['canResume'])

    def test_expired_session_allows_new_attempt_and_stale_worker_cannot_change_it(self):
        owner=self.fixture()
        first=json.loads(sql(f"select begin_checkout_attempt('{owner}','pro')"))['attemptId']
        sql(f"select record_checkout_session('{owner}','{first}','cs_test_one','expired',null,now())")
        second=json.loads(sql(f"select begin_checkout_attempt('{owner}','max')"))
        self.assertEqual(second['result'],'created')
        self.assertNotEqual(second['attemptId'],first)
        sql(f"select mark_checkout_uncertain('{owner}','{first}',null)")
        with self.assertRaises(RuntimeError):
            sql(f"select record_checkout_session('{owner}','{first}','cs_test_one','open',null,now())")
        self.assertEqual(sql(f"select state from lynxr_checkout_attempts where creator_id='{owner}'"),'initializing')

    def test_completed_receipt_waits_for_same_subscription_terminal_reconciliation(self):
        owner=self.fixture()
        attempt=json.loads(sql(f"select begin_checkout_attempt('{owner}','pro')"))['attemptId']
        sql(f"select record_checkout_session('{owner}','{attempt}','cs_test_complete','complete','sub_fixtureA',now())")
        # Missing billing must not become SQL NULL and accidentally authorize a new claim.
        self.assertEqual(json.loads(sql(f"select begin_checkout_attempt('{owner}','pro')"))['result'],'resume')
        sql(f"insert into lynxr_billing(creator_id,provider,status,plan_code,provider_subscription_id) values('{owner}','stripe','canceled','pro','sub_other')")
        self.assertEqual(json.loads(sql(f"select begin_checkout_attempt('{owner}','pro')"))['result'],'resume')
        sql(f"update lynxr_billing set provider_subscription_id='sub_fixtureA' where creator_id='{owner}'")
        self.assertEqual(json.loads(sql(f"select begin_checkout_attempt('{owner}','pro')"))['result'],'created')

    def test_pending_blocks_deletion_and_expired_or_matching_safe_complete_can_be_deleted(self):
        for state in ['initializing','unknown','open','complete','expired','complete_safe']:
            with self.subTest(state=state):
                owner=self.fixture()
                attempt=json.loads(sql(f"select begin_checkout_attempt('{owner}','pro')"))['attemptId']
                if state=='unknown':sql(f"select mark_checkout_uncertain('{owner}','{attempt}',null)")
                if state in ['open','complete','expired','complete_safe']:
                    status='complete' if state=='complete_safe' else state
                    sub="'sub_fixtureA'" if status=='complete' else 'null'
                    sql(f"select record_checkout_session('{owner}','{attempt}','cs_test_{owner.replace('-','')}','{status}',{sub},now())")
                if state=='complete_safe':
                    sql(f"insert into lynxr_billing(creator_id,provider,status,plan_code,provider_subscription_id,cancel_at,current_period_end) values('{owner}','stripe','active','pro','sub_fixtureA',now()+interval '1 day',now()+interval '1 day')")
                invocation=f"begin; set local role authenticated; select set_config('request.jwt.claim.sub','{owner}',true); select delete_own_account(); commit;"
                if state in ['expired','complete_safe']:
                    sql(invocation)
                    self.assertEqual(sql(f"select count(*) from auth.users where id='{owner}'"),'0')
                else:
                    with self.assertRaisesRegex(RuntimeError,'active_subscription'):sql(invocation)
                    self.assertEqual(sql(f"select count(*) from auth.users where id='{owner}'"),'1')

    def test_receipt_terminal_monotonicity_and_missing_price(self):
        owner=self.fixture()
        attempt=json.loads(sql(f"select begin_checkout_attempt('{owner}','pro')"))['attemptId']
        sql(f"select record_checkout_session('{owner}','{attempt}','cs_test_fixed','complete','sub_fixtureA',now())")
        for status in ['open','expired']:
            with self.assertRaises(RuntimeError):sql(f"select record_checkout_session('{owner}','{attempt}','cs_test_fixed','{status}',null,now())")
        with self.assertRaises(RuntimeError):sql(f"select record_checkout_session('{owner}','{attempt}','cs_test_changed','complete','sub_fixtureA',now())")
        sql(f"select mark_checkout_uncertain('{owner}','{attempt}',null)")
        self.assertEqual(sql(f"select state from lynxr_checkout_attempts where creator_id='{owner}'"),'complete')
        other=self.fixture()
        result=sql(f"begin; update lynxr_billing_plans set provider_price_id=null where code='pro'; select begin_checkout_attempt('{other}','pro'); rollback;")
        self.assertEqual(json.loads(result)['result'],'not_for_sale')

    def test_migration_matches_canonical_contract_and_retains_unresolved_guard(self):
        expected=SCHEMA.read_text()+'\ncreate or replace function public.delete_own_account()'+(ROOT/'supabase/delete_account.sql').read_text().split('create or replace function public.delete_own_account()',1)[1]
        self.assertEqual(MIGRATION.read_text().split('\n',1)[1],expected)

    def test_real_local_postgrest_transport_and_anonymous_denial(self):
        spec=importlib.util.spec_from_file_location('checkout_local_env',ROOT/'mobile/tools/local_env.py')
        module=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        status=module.local_status()  # Credentials stay in RAM and headers, never output.
        self.assertEqual(status['API_URL'],'http://127.0.0.1:54421')
        owner=self.fixture()
        def call(name,body,service=True):
            key=status['SERVICE_ROLE_KEY'] if service else status['PUBLISHABLE_KEY']
            headers={'apikey':key,'Content-Type':'application/json'}
            if service:headers['Authorization']='Bearer '+key
            request=Request(status['API_URL']+'/rest/v1/rpc/'+name,data=json.dumps(body).encode(),headers=headers,method='POST')
            with urlopen(request,timeout=10) as response:
                raw=response.read().decode()
                return response.status,json.loads(raw) if raw else None
        sql("notify pgrst,'reload schema'")
        for attempt in range(30):
            try:
                _,claim=call('begin_checkout_attempt',{'p_creator':owner,'p_plan':'pro'})
                break
            except HTTPError as error:
                if error.code not in (404,503) or attempt==29:raise AssertionError('Local RPC transport failed; credentials omitted') from None
                time.sleep(.1)
        self.assertEqual(claim['result'],'created')
        code,payload=call('record_checkout_session',{'p_creator':owner,'p_attempt':claim['attemptId'],'p_session':'cs_test_transport','p_state':'open','p_subscription':None,'p_expires':'2030-01-01T00:00:00Z'})
        self.assertIn(code,(200,204))
        self.assertIsNone(payload)
        _,resumed=call('begin_checkout_attempt',{'p_creator':owner,'p_plan':'pro'})
        self.assertEqual(resumed['sessionId'],'cs_test_transport')
        with self.assertRaises(HTTPError) as denied:call('begin_checkout_attempt',{'p_creator':owner,'p_plan':'pro'},service=False)
        self.assertIn(denied.exception.code,(401,403,404))


if __name__=='__main__':
    unittest.main()
