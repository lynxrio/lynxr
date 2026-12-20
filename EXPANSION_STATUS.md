# Lynxr expansion status

December 19, 2026. Foundation branch `codex/expansion-foundation`; current feedback branch `codex/expansion-feedback`, isolated at
`/Users/sadius/.codex/worktrees/lynxr-expansion/lynxr`, based on
`b9fb062d44eb32b3747ea90d5e8d930652bd5848` (native signup Build 22 source).
This document records measured implementation state, not a claim that ten
expansion phases are complete.

## Release preservation

Build 22's signup source is committed on `codex/native-signup-build22`. No signed
Build 22 archive/upload was found in the existing local release artifacts during
this audit; do not describe it as shipped or approved by Apple. Build 21's
archive and the development installation remain separate and untouched. No
phone installation, App Store submission or automatic-release setting changed
by expansion work. Existing production baseline remains the approved PR38 rollout
unless a fresh production check establishes otherwise. No new live smoke test
has been performed in this expansion checkout.

## Audit: reuse before implementation

| Domain | Existing implementation / evidence | Remaining gap |
|---|---|---|
| Auth/account | Supabase Auth, encrypted native sessions, signup source b9fb062d, HTTPS email confirmation, reset and owner deletion | Build 22 archive/physical registration and Apple recording remain unverified here |
| Native media | AVFoundation Studio, local immutable script snapshots, take/trim/caption editing, preview, 1080x1920 export, Photos and share sheet | No imported music/waveform/mixing controls found in current app; no new physical media QA performed |
| Payments | supabase/billing.sql, billing-checkout + billing-webhook; server my_plan/my_allowance, subscription/event ledger, idempotent webhook source | StoreKit absent; historical production receipt notes Pro price configured, no automatic price or entitlement changes authorized |
| Plans | Seeded Free 3/7 days, Pro 150/30 days daily30, Max 300/30 days daily40; prices external to SQL | Current prices/customer inventory require authorized read-only provider audit; don't infer no paying customers from limited ledger |
| Generation | pipeline/process_adaptations.py, ASR/audio and sampled vision/OCR, Claude provider; owner revision checks | Provider quality and physical workflow acceptance distinct from contract tests |
| Social | insights-connect Edge Function + platform_insights.sql, AES-GCM token storage, disconnect, pipeline/insights.py | Old TikTok connector documents guessed endpoints; publishing API is not implemented by native share fallback |
| Feedback | Consent-bounded web/native envelope, account deletion purge, existing RLS and count-only tools/feedback/review.py | Existing branch feat/web-feedback-infrastructure at45e44785 includes shared contract, staff triage, status/assignment and additive migration; review/integrate rather than recreate |
| Admin | Existing agency app.js and server is_staff/my_roles | Verify team membership without broadening staff permissions; Gawin intake, Junsa priority, Kevin implementation |
| Trends/music | Existing feat/trend-intelligence-v2 research/trend_intelligence including music_intelligence.py, official_providers.py, fusion and historical prototypes | Research payload assumptions and simulated results are not an approved live ingestion service |
| Evaluation | Existing codex/script-evaluation-release, pipeline multimodal ablation and rights manifest tooling | Reuse splits/rubrics; approved real meme corpus still unverified; no training permission implied |
| Infrastructure | GitHub Pages web, Fly worker, Supabase DB/Auth/Edge, GitHub workflows | Staging verification required before any new deployment; no new migration applied |

## Implemented in this branch

- Actual server-only TikTok CML discovery reader, fixed official API origin,
  no redirects, bounded network responses, client-token refresh in memory,
  filtered requests, cache/dedup validation, rate backoff and sanitized failures.
- Source-faithful rank/history normalization, unavailable metrics left null,
  provenance and observation window attached, platform-specific usage restriction.
- Executable server smoke CLI; unavailable credentials return an explicit
  unavailable state rather than fabricated tracks.
- Seven isolated contract tests; fixtures are synthetic and never imported into
  production. No live TikTok API connection or sandbox approval is claimed.
- API_REQUIREMENTS.md with verified official references and remaining approvals.

Changed files: EXPANSION_STATUS.md, API_REQUIREMENTS.md, integrations/music/{README.md,
tiktok_cml.py,cli.py,test_tiktok_cml.py}. No database or shared schema changes.

## Verification / deployment

New CML contracts: 7/7 passed. Shared regressions 73/73 and mobile 142/142 passed; mobile typecheck,
web link/showcase checks, parity and local backend compatibility passed. No deployment,
new entitlement, customer charge, subscription change, social publication or
customer-media model training performed. Rollback is discarding this unmerged
branch; there is no production state to undo.

## Next implementation gates

P0: review/reconcile existing feedback branch and migration with release deletion
contract; real local RLS tests before staging. Audit media internals before adding
local audio tracks. Keep Build22 release work isolated from expansion UX. Reuse
billing resolver with sandbox StoreKit verification before purchases.
P1: wire approved music observations into ingestion/Discover, reuse historical
models without fabricated observations, implement publishing state machine and
provider adapters using verified APIs. CML previews/export require separate policy.
P2: reuse expert/evaluation work and held-out rights manifests, then gated
trend-grounded generation with existing generation fallback. No automatic training.

Known limitations: CML reader cache/rate limiter is process-local; multi-worker
production ingestion needs a shared limiter. Discovery is not wired to a public
endpoint/UI or scheduler. No music preview URL is exposed yet. Credentials,
provider app approval, genuine sandbox calls and a rights-cleared corpus remain
external requirements. The ten-phase mission remains in progress.

## Feedback implementation checkpoint

Foundation commit: 9ea87778. This branch reuses the prior shared feedback parser,
additive migration and staff UI, preserving the current creator intake instead
of replacing it with a competing envelope. Adds staff status/category/search,
priority and resolution/issue references, explicit retention cleanup and redacted
exports. New account-change guards discard late inbox responses and fence staff
updates/exports. Removes obsolete Google Sheet CSP origins from root intake.
Admin CSS is a separate scoped file; native design tokens and media code unchanged.

Local migration/RLS/retention/deletion tests pass in a rolled-back transaction.
Six web/contract tests pass, including an actual delayed-response account-switch
test. Shared73/mobile142/typecheck/backend/link/showcase regressions pass. Browser
staging with an authorized staff account and production smoke are still pending;
no deployment or staff grants occurred. Assignments, attachments, related-report
links and additional categories are still missing, not represented as complete.
## Subscription guard checkpoint

Separate branch codex/expansion-billing-guards. Existing checkout permitted a
second Stripe subscription when a current subscriber selected a different plan.
The candidate blocks active, trialing, past-due, paused, incomplete and unpaid
Stripe states across plans. Complimentary/internal grants remain separate;
canceled subscriptions can use the existing flow. Removed raw exception logging.
74/74 isolated Edge billing tests pass; no Stripe network calls or customer
changes. This does not resolve simultaneous first-checkout races; those require
a persisted pending checkout contract. No StoreKit bridge or new product added.

Other draft candidates: #41 foundation/music reader; #42 feedback triage;
#43 native export Build23 source. They remain unmerged. Native Build22 source
branch is preserved, with no App Store submission by expansion work.
## Native export checkpoint

Branch codex/expansion-native-export, based on foundation9ea87778. Build23 source
only; Build22 remains separate and untouched. Primary controls now use finished
video / save or share language. Fixed encoding details are progressively
disclosed, with a live accessible preparation message and existing cancellation.
No resolution selector is fabricated: the current engine is fixed1080x1920/30fps.
No camera, recording, trimming or encoder implementation changed.

Added tools/media/verify_export.py: local ffprobe metadata, display rotation,
expected-duration tolerance, stream-start offset, full decode and content hash.
No upload or raw path/media diagnostics. Three actual encoded synthetic fixture
tests pass (valid file, duration mismatch, corrupt file); these establish harness
behavior, not physical export quality. Perceptual sync still requires playback.
Imported audio, waveform, mixing controls and true quality presets remain undone.
Native export and feedback source are reconciled in this candidate. No production deployment.

## PR42 export correction

Inbox export now explicitly consumes already-normalized rows, preserving rating,
platform/stage, application/build, generation/model identifiers and timestamps.
Standard exports are metadata-only: prose, resolution notes, arbitrary references,
page URLs and search queries are excluded. Retained identifiers are pseudonymous;
this is not an anonymization claim. Original messages remain in the staff inbox.
Missing shared export code fails closed. Search remains in browser memory only
and is cleared on account changes; it is not included in export payloads.
Ten regression tests cover raw/inbox equivalence, actual download payloads and
PII-bearing prose, notes, URLs, context and query. CI runs these tests plus local
RLS/migration checks. Foundation native-export changes are retained after conflict
reconciliation; Build22 and production remain unchanged by this correction.

## Current PR reconciliation

PR41 merged into its designated native-signup branch; PR43 merged into foundation.
PR44 merged into foundation atc731f3cf after all five CI checks passed on exact
head99a1fd7f. This feedback candidate now includes those billing safeguards and
preserves the native-export functionality. PR42 remains unmerged for review.
No production deployment, new customer charge or Apple submission occurred.
