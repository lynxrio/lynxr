"""Exact checked-in migration, twice per transaction; local Docker only, always rollback.

Uses synthetic UUIDs in the existing isolated backend. Never reads hosted config,
credentials or real accounts and never invokes a payment-provider API.
"""
import sys
import unittest
from pathlib import Path
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'mobile/backend/tests'))
from bootstrap_local import sql  # noqa: E402

FUNCTION = 'create or replace function public.delete_own_account()'
# Applied migrations are immutable. Exercise the latest versioned replacement,
# including pending-checkout serialization when that follow-up is present.
MIGRATION = sorted(
    p for p in (ROOT / 'supabase/migrations').glob('*.sql')
    if FUNCTION in p.read_text()
)[-1]


class DeletionBillingGuard(unittest.TestCase):
    def invoke(self, statement):
        # A psql failure closes the connection and rolls back; success explicitly
        # rolls back as well. No migration or synthetic account survives a case.
        migration = MIGRATION.read_text()
        return sql('begin;\n' + migration + '\n' + migration + '\n' + statement + '\nrollback;')

    def case(self, status, *, blocked, provider='stripe', cancel='null', period="now()+interval '10 days'", before_case=''):
        owner, foreign = str(uuid4()), str(uuid4())
        invoke = """
          do $test$ begin
            perform public.delete_own_account();
            raise exception 'expected subscription guard';
          exception when raise_exception then
            if SQLERRM <> 'active_subscription' then raise; end if;
          end $test$;
        """ if blocked else 'select public.delete_own_account();'
        remaining = 1 if blocked else 0
        self.invoke(f"""
          {before_case}
          insert into auth.users(id,is_anonymous) values('{owner}',false),('{foreign}',false);
          insert into public.lynxr_billing(creator_id,provider,status,plan_code,provider_subscription_id,cancel_at,current_period_end)
            values('{owner}','{provider}','{status}','pro','sub_synthetic_{owner}',{cancel},{period});
          insert into public.lynxr_feedback(creator_id,kind,message)
            values('{owner}','broken','synthetic local deletion fixture {owner}'),
                  ('{foreign}','idea','synthetic foreign fixture {foreign}');
          set local role authenticated;
          select set_config('request.jwt.claim.sub','{owner}',true);
          {invoke}
          reset role;
          do $assert$ begin
            if (select count(*) from auth.users where id='{owner}') <> {remaining}
              or (select count(*) from public.lynxr_billing where creator_id='{owner}') <> {remaining}
              or (select count(*) from public.lynxr_feedback where creator_id='{owner}') <> {remaining}
              or (select count(*) from public.lynxr_feedback where message='synthetic local deletion fixture {owner}') <> {remaining}
              or (select count(*) from public.lynxr_feedback where creator_id='{foreign}') <> 1
              or (select count(*) from auth.users where id='{foreign}') <> 1
              then raise exception 'owner/billing/feedback retention invariant failed'; end if;
          end $assert$;
        """)

    def test_unresolved_states_block_even_with_early_or_equal_cancellation(self):
        for status in ['past_due', 'paused', 'incomplete', 'unpaid']:
            for cancel in ['null', "now()+interval '5 days'", "now()+interval '10 days'"]:
                with self.subTest(status=status, cancel=cancel):
                    self.case(status, blocked=True, cancel=cancel)

    def test_active_and_trialing_keep_existing_period_end_rules(self):
        for status in ['active', 'trialing']:
            for cancel, period, blocked in [
                ('null', "now()+interval '10 days'", True),
                ("now()+interval '11 days'", "now()+interval '10 days'", True),
                ("now()+interval '10 days'", 'null', True),
                ("now()+interval '10 days'", "now()+interval '10 days'", False),
                ("now()+interval '5 days'", "now()+interval '10 days'", False),
            ]:
                with self.subTest(status=status, cancel=cancel, period=period):
                    self.case(status, blocked=blocked, cancel=cancel, period=period)

    def test_terminal_states_keep_deletion_and_linked_feedback_purge(self):
        for status in ['none', 'canceled', 'refunded']:
            with self.subTest(status=status):
                self.case(status, blocked=False)

    def test_non_stripe_comp_and_internal_access_do_not_strand_accounts(self):
        for provider in ['comp', 'internal']:
            for status in ['active', 'trialing', 'paused']:
                with self.subTest(provider=provider, status=status):
                    self.case(status, blocked=False, provider=provider)

    def test_anonymous_denial_no_owner_parameter_and_signed_out_refusal(self):
        self.invoke("""
          set local role anon;
          do $test$ begin
            perform public.delete_own_account();
            raise exception 'anonymous invocation unexpectedly allowed';
          exception when insufficient_privilege then null;
          end $test$;
          reset role;
          set local role authenticated;
          select set_config('request.jwt.claim.sub','',true);
          do $test$ begin
            perform public.delete_own_account();
            raise exception 'signed-out invocation unexpectedly allowed';
          exception when raise_exception then
            if SQLERRM <> 'not signed in' then raise; end if;
          end $test$;
          do $test$ begin
            perform public.delete_own_account('11111111-1111-4111-8111-111111111111'::uuid);
            raise exception 'owner parameter unexpectedly accepted';
          exception when undefined_function then null;
          end $test$;
          reset role;
        """)

    def test_latest_migration_and_canonical_function_stay_identical(self):
        canonical = (ROOT / 'supabase/delete_account.sql').read_text()
        self.assertEqual(
            canonical[canonical.index(FUNCTION):],
            FUNCTION + MIGRATION.read_text().rsplit(FUNCTION, 1)[1],
        )

    def test_previous_policy_reproduces_gap_and_emergency_rollback_is_reversible(self):
        rollback = (ROOT / 'supabase/rollbacks/20261220060000_unresolved_subscription_deletion_guard.sql').read_text()
        # Exact old policy permits the paused fixture to disappear. New migration
        # prevents it; both demonstrations are wholly rolled back by invoke().
        self.case('paused', blocked=False, before_case=rollback)
        self.case('paused', blocked=True)


if __name__ == '__main__':
    unittest.main()
