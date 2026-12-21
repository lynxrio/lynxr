# Unresolved subscription deletion guard — source candidate

The existing deletion RPC allowed Stripe `paused`, `incomplete` and `unpaid`
ledger rows to disappear with Auth, including their provider linkage. The local
regression reproduces this using the exact foundationc731f3cf function, then
verifies the replacement prevents it. This finding concerns checked-in behavior;
no customer inventory or production state was inspected or changed.

The replacement adds those three states to the unconditional `past_due` guard.
The existing active/trialing period-end cancellation rule, non-Stripe comp/internal
access, feedback purge, no-argument signature and `active_subscription` error stay
compatible with both web and native. No entitlements, prices, provider calls or
customer cancellations are changed. Build22 source and native media are untouched.

Stripe documents `incomplete` payments as potentially pending and `paused` / `unpaid`
subscriptions as resumable rather than terminated; see its
[subscription lifecycle](https://docs.stripe.com/billing/subscriptions/overview).
This is a conservative record-retention guard, not automatic billing resolution.
Existing native errors direct the owner to resolve billing or contact support.

## Reviewable migration and release boundary

- Canonical source: `supabase/delete_account.sql`.
- New migration: `supabase/migrations/20261220060000_protect_unresolved_subscriptions_on_deletion.sql`.
- Emergency rollback: `supabase/rollbacks/20261220060000_unresolved_subscription_deletion_guard.sql`.

The migration replaces only the existing function/grants/comment; it creates no
tables, backfills no records, and leaves applied migration history intact.
Reapplication is idempotent. Both files require **separate production
authorization** before execution. No deployment is part of this PR.

Before an authorized rollout: snapshot the installed function definition/grants,
check they match the reviewed baseline, apply the exact migration in isolated
staging, verify owner/subscription/feedback behavior and both client errors, then
obtain owner production approval. Confirm the installed function matches the new
source after deployment. The rollback restores the exact prior c731f3cf behavior
and reopens the gap; prefer a forward correction. It does not undo an already
deleted account or cancel a remote subscription.

## Local evidence and remaining limitations

Run `python3 -m unittest discover -s tools/billing -p test_deletion_guard.py -v`
with the existing **local** `supabase_db_lynxr-ios-local` Docker database. The test
helper uses that fixed container; it reads no hosted configuration or credentials.
Every case applies the latest versioned deletion-function migration twice inside a transaction, then rolls
back, including on psql failure. Synthetic account/billing/feedback fixtures do
not survive. No real account deletion or Stripe operation is invoked.

Coverage includes all four unconditional states with missing/early/equal scheduled
cancellation, active/trialing safe/unsafe dates, terminal/comp/internal behavior,
foreign account preservation, blocked-row retention, linked-feedback purge,
anonymous/signed-out/owner-parameter denial and the exact prior-policy reproduction.
CI runs these tests after bootstrapping its disposable backend.

This guards **known ledger states**. It does not solve first-checkout concurrency,
an outstanding checkout absent from the ledger, delayed/missing provider events,
or remote billing state that has not reconciled. A durable pending-checkout
contract and provider reconciliation remain separate work. Local SQL tests do not
establish production or physical-device acceptance.
