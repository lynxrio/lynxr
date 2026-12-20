# Production deletion guard — December 20, 2026

Applied to Lynxr production (`esakjfogplfszievvabi`) using the existing authorized
Supabase CLI session. The owner's latest instruction permits sensible production
deployment. This was a narrow, reversible function update from
[PR47](https://github.com/lynxrio/lynxr/pull/47), exact source
`5aeca9b7838009f4894fc4791722a0f954450206`; PR47 remains an unmerged draft.
No native installation, Apple submission, purchase, cancellation, customer deletion
or entitlement update was performed.

## Installed change and evidence

`delete_own_account()` now also refuses Stripe `paused`, `incomplete` and `unpaid`
states through its existing `active_subscription` error. Existing `past_due`,
active/trialing cancellation-date rules, non-Stripe grants, owner boundary and
feedback purge remain unchanged. Function signature, owner, SECURITY DEFINER,
search path and execute privileges were preserved.

- Production precondition matched the foundation `c731f3c` definition exactly:
  PostgreSQL definition MD5 `ccbbb12947d0026f964660109c018521`.
- Reviewed replacement and post-commit catalog match:
  `6818a31f5954bcbf7bc20dc9e183c46a`.
- Apply used one transaction, an advisory lock, old-definition/grant preconditions
  and a replacement-definition postcondition. No customer records were selected
  or changed. The checksum compares definitions; it is not a security claim.
- `anon` execute remains false; `authenticated` and `service_role` execute remain true.
- Actual public-key-only REST call, without an Authorization header, was denied:
  HTTP401 / PostgreSQL42501. No customer deletion was attempted.
- The read-only management role also received42501 at the execute ACL. An initial
  expectation of the function body's `not signed in` error was incorrect; that
  branch was not reached. The first transaction-wrapped read-only probe was
  refused by the CLI's parser before reaching Postgres. Neither is labelled a
  successful body-level deletion test.
- Security advisors before/after reported no **ERROR-level** findings. Warning
  findings, real subscribed-account cancellation and complete owner deletion were
  not exercised in production.
- Seven actual local SQL regressions passed against the exact PR47 migration
  immediately before rollout, including retention, RLS and owner boundaries.
  Exact-head PR47 CI was green; this does not establish Stripe provider behavior.

Local private rollback/apply/verification artifacts:
`/Users/sadius/.lynxr-builds/deletion-guard-production-20261220T174410Z`.
Artifacts contain SQL and sanitized receipts, no credentials or customer media.

## Rollback and remaining gaps

The exact prior reviewed definition is backed up. Prefer a forward correction.
If emergency rollback is necessary, inspect the current checksum first, restore
the prior function in one transaction only if it still matches this deployment,
then verify signature, grants and anonymous refusal. Restoring the prior policy
reopens unresolved-subscription deletion; never replace a newer function blindly.

Production has no `supabase_migrations.schema_migrations` table. This release
followed its existing manual SQL workflow; no migration history was invented,
initialized or repaired. A future migration-system adoption needs separate review.

First-checkout races and provider-event gaps remain separate. PR48's reservation
schema/Edge writer were **not** deployed or activated. Sandbox Stripe validation,
legacy-session reconciliation and operator readiness remain prerequisites.

This deployment does not establish App Store monetization compliance or an
end-to-end physical-device acceptance result.
