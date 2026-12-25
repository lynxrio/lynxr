# Build27 provider follow-up

Build27 remains frozen at source `72a1168a` (binary runtime `37fb386a`). Its
committed release record reports processing completed and internal Testing status
in Crash — Release QA and The Admins at 2026-12-22 05:30 UTC. No new browser or
physical TestFlight installation verification is claimed by this follow-up.
Build26, signed IPA/runtime artifacts, installed apps and Studio files are untouched.
PR54's stale processing paragraph has been updated to match that recorded receipt.

## Fresh read-only Supabase metadata

Project `esakjfogplfszievvabi` was inspected using CLI list metadata only. No secret
values were requested, read, printed, copied or changed. Existing names include
`TIKTOK_CLIENT_KEY` and `tiktok_client_secret`. Canonical TT credentials,
`TT_SCOPES`, `TT_API_MODE`, `INSIGHTS_TOKEN_KEY`, `IG_APP_ID` and `IG_APP_SECRET`
were absent. Four functions were listed active: billing-checkout, billing-webhook,
waitlist and waitlist_count; insights-connect was absent. This is metadata evidence,
not verification that the existing credentials are valid or belong to an app.

## Implemented source compatibility

The server resolver accepts existing mixed-case names and explicit all-lower/
all-upper aliases, so renaming or re-entering credentials is not required merely
to satisfy the candidate's naming convention. A complete canonical TT pair wins;
a partially configured TT pair cannot borrow an alias value. Conflicting alias
values refuse configuration instead of silently selecting a different app.

Official Display authorization, exchange, refresh and revoke use the same resolver.
The legacy Business fixture path uses it too, without gaining any official API
support. Missing credentials cause no legacy refresh HTTP request. No scopes,
provider-offering flag, Display activation mode or valid vault-key check is removed.
No source configuration response contains a client secret; errors remain fixed safe
categories. No browser/client secret read, diagnostic endpoint or secret rename is
introduced. Web/native routes and frozen Build27 behavior are unchanged.

## Remaining activation requirements

- Confirm the intended existing draft app and its client identity. Build27 records
  name `7721980741806065672`; an earlier app `7721630454927706119` also exists in
  historical portal evidence. Do not assume the configured key belongs to either.
- Configure approved Login Kit/Display products, sandbox/test accounts, exact
  callback and scopes. Do not invent scopes or claim draft configuration is approval.
- Set `TT_API_MODE=display_v2`, the exact approved `TT_SCOPES`, and a valid existing
  or separately authorized new `INSIGHTS_TOKEN_KEY`. Never blindly regenerate a
  vault key: existing encrypted grants and pending callbacks require a reviewed
  rotation/drain procedure. Instagram credentials are separate; their absence does
  not grant TikTok permissions or prevent independent TikTok setup.
- Review the additive social/private-write migrations, dependent function/worker
  versions, retention cleanup/logging and rollback. Obtain separate production
  authorization before deploying migrations, functions or changing hosted secrets.
- Complete authentic authorization, actual owner evidence reads, refresh/revoke
  and physical QA. Store Build27's official provider reads are disabled pending
  the separately reviewed backend/configuration rollout; this backend naming fix
  alone does not enable them in its already uploaded binary.

## Validation boundary

Six resolver tests and 141 Edge lifecycle checks include ten new route cases for
alias-backed authorization/exchange/refresh/revoke, partial/ambiguous refusal,
unchanged scope/mode/vault gates and credential-free logs. All inputs are invented;
no live provider requests or production writes occur. Wider regression receipts
are reported in the follow-up PR. Filler recognition remains an independent native
quality issue; this source change cannot improve Apple's omitted words.
