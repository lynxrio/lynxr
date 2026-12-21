# TikTok and Meta developer review — operation record

Kevin owns technical preparation, testing and rejection remediation. The owner
explicitly authorized submitting functional TikTok/Meta integrations for developer
review (Operation Integration Phase 15). This does not authorize a public Apple
release, production migration, customer charge or silent social publication.
Legal attestations, business/identity documentation, authentication and physical
interaction still require the owner's participation when encountered.

## Observed portal state

- TikTok developer portal was initially signed out at `/portal/login`. During
  inspection the user interacted with Chrome and reached `/portal/apps` with a
  Create app modal containing the name Lynxr and type Other. The agent did not
  create an app, submit the modal, accept terms, view credentials or verify the
  existing-app inventory. Do not infer that an app exists or create a duplicate.
- Meta developer page displayed a Login link and a not-found apps search page.
  No authenticated app inventory was available. Chrome was actively changed by the
  user, so no account, terms or new app was submitted. Do not claim an App ID,
  approved products or Advanced Access. The browser connector is unavailable;
  native Chrome accessibility remains a fallback.

## Submission evidence gates

Inspect existing applications first. Record public app IDs, owner organization,
mode, registered domains/callbacks, products/scopes and review state without
recording secrets. Configure only the existing intended integration. Keep exact
approved callback URLs aligned with server and native SDK behavior.

Existing `insights-connect` is the audited starting point for encrypted grants,
OAuth state, refresh and revocation. Its TikTok Business defaults are explicitly
unverified and must not be submitted as working Login Kit/Display API. Existing
social publishing adapters/journal are fixture-only, not proof of live posts.
The native connection screen now uses real owner profile/insights state and
explicit tracking consent; it does not independently establish provider support.

Before any permission review: finish the corresponding official adapter, exercise
sandbox/tester authorization and denial/revocation, verify synchronization and
owner isolation, capture authentic provider outcomes, and produce a demonstration
showing the actual functional interface. Never use the 44-frame preview recording
or synthetic contract metrics as approval evidence. Direct Post requires its
specific audit and final per-publication creator approval.

Permissions must have narrow, accurate justifications linked to actual UI/actions,
data retention/deletion and the minimum required fields. Evaluation consent is
not training consent. Review materials must disclose missing/limited metrics and
must not claim watch-time statistics unavailable through the requested API.

External activation, live grants and tester invitations require the appropriate
existing account access and any security-sensitive approval at the actual action.
Do not silently publish media, grant staff access or broaden scopes while waiting.

## Official review references checked

- [TikTok Content Posting overview](https://developers.tiktok.com/docs/en/content-posting-api-overview):
  use separate draft and direct-post scopes; creator information/settings and
  publication status must be real, not inferred from upload completion.
- [TikTok Direct Post setup](https://developers.tiktok.com/docs/en/content-posting-api-get-started):
  public visibility requires the posting audit; unaudited direct posts are restricted.
- [TikTok App Review FAQ](https://developers.tiktok.com/docs/en/getting-started-faq):
  working integration evidence precedes application/audit approval.
- [Meta insights access](https://developers.facebook.com/docs/insights/overview):
  Standard and Advanced Access have different availability; successful app-role
  testing alone does not establish access for external creators.

## Source hardening and reported production metadata audit (Dec 21, 2026)

The function/secret inventory below is Antigravity's owner-supplied read-only
report, not a fresh production verification by this increment. No secret values
were supplied or copied. Recheck deployment/configuration before any activation.

- Read-only `supabase functions list --project-ref esakjfogplfszievvabi` shows **only** `billing-checkout`, `billing-webhook`, `waitlist`, and `waitlist_count` deployed (`insights-connect` is **NOT** yet deployed on production).
- Read-only `supabase secrets list --project-ref esakjfogplfszievvabi` (names/digests only, no values read) shows:
  - `TIKTOK_CLIENT_KEY` (updated `2026-12-21T06:35Z`) and `tiktok_client_secret` (lowercase, updated `2026-12-21T06:36Z`) exist under **mismatched names** — `insights-connect/index.ts` expects **`TT_CLIENT_KEY`** and **`TT_CLIENT_SECRET`**.
  - Missing required secrets: **`TT_SCOPES`**, **`INSIGHTS_TOKEN_KEY`**, **`IG_APP_ID`**, **`IG_APP_SECRET`**.
- Instagram callback previously continued when the authorized username could not be
  read. The candidate now rejects absent/malformed/unavailable identity as well as
  mismatch, consumes the OAuth state once and never stores an unconfirmed grant.
  Existing no-network Edge Function harness passes 78 checks including five unknown
  identity cases and state replay. This is source/fixture evidence, not a deployed
  fix or provider authorization demonstration.

## Portal reinspection after owner setup

The authenticated TikTok Manage apps inventory contains one Lynxr app, public
App ID `7721630454927706119`, ownership Lynxr, with kevin@lynxr.io shown as
organization owner. Its Production configuration is Draft: no products/scopes,
platform selections, policy URLs or demonstration recording are configured.
Sandbox view offers Create Sandbox; no sandbox was present. The agent did not
create another app, reveal a secret, configure access, save or submit a review.

Meta /apps redirects to its developer sign-in flow. The existing Chrome tab is
prepared at Meta for Developers sign-in; authenticated inventory remains blocked.
No Meta app, business verification or Advanced Access is claimed.

## Current source candidate

Official Login Kit Web/Display orchestration, bounded private snapshots, callback
cancellation and rotating-refresh safeguards are now implemented in source. See
[TikTok Display evidence and activation gates](TIKTOK_DISPLAY.md). This supersedes
the earlier source-only Business-default assessment for new connections; it does
not imply a deployment, native SDK completion or sandbox approval.

Instagram callback/refresh/deauthorization source now shares atomic completion
and revision-conditional revocation, with bounded official protocol requests and
rollback-fenced grants. See [Instagram implementation and activation gates](INSTAGRAM_LOGIN.md).
This resolves the earlier source cancellation audit gap; real app-role testing,
supported insights serving, publishing and authentic review evidence remain incomplete. The later data-deletion callback/status source candidate is described in META_PRIVACY.md; actual Meta delivery is unverified. No Meta developer submission
has been made and no hosted credentials or code were changed.

The subsequent private-writer audit is resolved in source by revision-fenced
atomic metrics persistence and exact derived-source proof. Local real concurrency
tests pass; see PRIVATE_INSIGHTS_WRITES.md. Its coordinated migration/function/
worker activation, production-size review and provider acceptance remain gates.
