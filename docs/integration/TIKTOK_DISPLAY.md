# Official TikTok Display integration candidate

This source increment reuses the existing insights connector, private encrypted
grant table, owner profile verification and disconnect lifecycle. No production
migration, secret modification, deployment, live OAuth or review submission occurred.
Publishing adapters remain fixture-only. Browser Login Kit is implemented here;
native SDK/Universal Link/PKCE acceptance is a separate remaining requirement.

## Behavior and privacy boundaries

New starts require explicit `TT_API_MODE=display_v2`, configured credentials,
valid token encryption key, and approved scopes `user.info.basic,user.info.profile,video.list`.
`user.info.stats` is optional. Publishing and commercial music scopes are refused
by this read-only connector. Legacy Business grants are not converted or reused.
Both authorized username and open_id must match before atomic grant completion.

The additive `supabase/social_display.sql` proposal adds API-family and revision
metadata to existing private grants/states. Callback state is claimed once, then
completed atomically under Auth/profile locks. Disconnect cancels pending states.
Actual local concurrent callbacks confirm only one completion. Conditional refresh
claims serialize rotating-token requests; ambiguous refresh/save outcomes require
reconnection and cannot trigger another automatic rotation. Display key IDs use a
namespace that older function versions reject rather than releasing a token to
a Business/watch-time caller. No credential appears in a creator receipt.

User-initiated synchronization reads at most five pages/100 public videos. The
latest bounded snapshot stays on the private grant and is erased on disconnect,
profile removal or account deletion. Count zero and missing/null remain distinct.
Timestamp, sampled coverage, pagination truncation and official provenance are
shown on web/native. No watch time, completion, retention, private feed, watch
history or platform-wide trends are inferred. This is not a historical database.
Native creation from an observed URL still requires normal reference/AI consent.

Owner-only `my_connected_account_evidence()` projects a strict allowlist. Shared
`social-evidence.js` validates web/native output. Extra credential fields, malformed
counts, unsupported source URLs and incompatible versions fail closed. A late
owner switch, disconnect or replacement grant prevents stale writes/results.
Web query parameters cannot establish a successful connection; server state is
checked. Remote revocation failure is reported separately from confirmed local
removal. No private token is retained merely to retry an uncertain remote revoke.
Failed callback cleanup never revokes the provider app grant: it could belong to
a newer connection or a committed write whose response was lost. Unpersisted
credentials are discarded; the failure message directs users to check saved
connections and remove unwanted provider permissions. Only explicit Disconnect
requests remote revocation. Fixtures cover replacement and uncertain-commit races.

## Validation

- 12 no-network official-protocol tests, 106 existing/extended Edge orchestration
  checks, 7 real local PostgreSQL/RLS/concurrency tests, and shared/browser tests.
- Deno 2.6.4 typecheck passes after correcting existing ArrayBuffer typing at the
  established crypto-library boundary. Encryption format is unchanged.
- All IDs, accounts, counts and media metadata in tests are labelled synthetic.
  They establish protocol/storage correctness, not real provider approval or quality.
- Native/shared/web/full backend regression totals are recorded in VERIFICATION.md
  after the complete increment passes. Physical and provider sandbox tests remain pending.

## Credential and callback checklist — no secret values in this document

1. Build27 release records identify the newer Lynxr draft app `7721980741806065672`; earlier portal records identify `7721630454927706119`. Inventory both existing apps and confirm which app owns the configured client credentials before activation. Do not create another app, delete either app, or claim a credential-to-app match from secret names alone.
2. Obtain approved sandbox creation, configure Login Kit Web and Display API,
   exact approved read scopes, official policy URLs and the intended test domain.
   The fixed callback path is `/functions/v1/insights-connect/tt` on the approved
   backend base, byte-identical including trailing-slash choice. This source uses
   the no-trailing-slash default. Production callback is not yet deployed/approved.
3. Configure `TT_CLIENT_KEY`, `TT_CLIENT_SECRET`, `TT_SCOPES`, `TT_API_MODE`,
   `INSIGHTS_TOKEN_KEY` and, only if needed, exact `TT_REDIRECT_URI` using the
   secret manager. The follow-up resolver also supports the existing `TIKTOK_CLIENT_KEY` / `tiktok_client_secret` pair and explicit lowercase/uppercase aliases. Canonical TT credentials take precedence as one complete pair; partial canonical or conflicting alias values fail closed. Names alone do not establish valid credentials or readiness.
   Do not copy keys into chat, a repo, diagnostics or the App Group.
4. In an authorized nonproduction backend, apply the migration before the function.
   The public OAuth callback requires platform JWT middleware disabled; the function
   itself validates creator Auth and single-use callback claims. Service token routes
   retain their own credential checks and no CORS. No production rollout is authorized.
5. Exercise real sandbox authorization/denial/replay, wrong-account refusal,
   owner-bound count synchronization, expiry/refresh and disconnect. Record the
   authentic app launch and actual UI interactions. Use authorized tester content.
6. Submit only demonstrated scopes. Direct Post, CML, native Login Kit and Meta
   Advanced Access need their own completed integrations and authentic evidence.

Official contracts checked: [exchange](https://developers.tiktok.com/docs/en/oauth-get-a-user-access-token),
[refresh](https://developers.tiktok.com/docs/en/oauth-refresh-a-user-access-token),
[revoke](https://developers.tiktok.com/docs/en/oauth-revoke-a-user-access-token),
[user fields](https://developers.tiktok.com/docs/en/tiktok-api-v2-get-user-info),
[video list](https://developers.tiktok.com/docs/en/tiktok-api-v2-video-list).
