# Functional integration increment — verification

Integration-only candidate; no production rollout or new TestFlight upload.

## Observed passing evidence

- Initial increment: 164 mobile Node tests, native TypeScript
  check, 101 shared/parity regressions, web link/showcase and feedback DOM tests.
- Actual disposable Auth/PostgREST owner RLS/CAS: onboarding resume and stale-save
  rejection; cloud source retry/dedup; no inference queued by reference saving;
  profile verification requests; no foreign profile/metric reads; denied client
  self-verification; profile removal cascades synthetic observed-post fixtures.
- Serialized local database billing, deletion, Auth and feedback workflow suites.
  One parallel run encountered `tuple concurrently updated` during schema setup;
  complete serialized rerun passed. No failing check bypassed.
- Swift inbox executable: disk persistence, per-owner dedup/capacity, owner-switch
  retention, stale epoch refusal, anonymous quarantine, signed-out refusal and
  foreign acknowledgement refusal. No provider requests.
- Generated iOS app and Share Extension compile successfully for simulator.
  Extension version/build matches the host; repeated prebuild fixture tests pass.
- `FunctionalIntegrationUITests.testPersistentSetupAndFunctionalHome` passed on a
  dedicated iPhone 18 Pro / iOS 27.2 simulator in 98.612 seconds. Real local sign-in,
  name/adult confirmation, saved niches step, terminate/relaunch/resume, remaining
  setup, completion to homepage, Library and Share Inbox navigation. The test uses
  only the named disposable local account and no paid/provider generation.
- Existing offline worker insight regressions pass in the pinned contract-test environment.
- Instagram callback hardening: all 78 existing/extended no-network checks pass.
  Unknown identity cannot persist a grant or replay the state. Not deployed.

## UI-run failures and corrections

Initial unsigned simulator app lacked usable secure-session signing. Ad-hoc
simulator signing corrected the test environment; secure storage was preserved.
Initial test input dropped a character; character-by-character XCTest input and
value assertions corrected the automation. A continuous decorative animation was
replaced with press feedback. A prior-run persisted onboarding step made a fresh-
setup assertion invalid; the named disposable fixture is now reset explicitly
before the fresh-flow test. These failures remain in local xcresult receipts.
Post-test tool collection reported a developer-directory `simctl` lookup warning,
while the selected UI case and xcodebuild test succeeded. No phone was installed,
uninstalled, erased or modified.

The cache gate initially flagged new shared JavaScript without a common stamp
change. All 195 HTML asset references were refreshed to `20261221b`, and the
current-base path/hash assessment was regenerated before the functional push.

## Limits

This is not physical camera, voice calibration, provider OAuth/publishing, StoreKit
sandbox, live generation or production acceptance. Build 22 and existing Studio
media remain untouched. Homepage is a functional component assembly awaiting CTO
composition review. Avatar/calibration source is integrated below; physical acceptance, StoreKit,
Discord, evidence serving and official provider completion remain work, not
validated functionality.

Raw local logs and authentic xcresult artifacts are in the private task artifact
directory `~/.lynxr-builds/operation-integration/`; no session containers, customer
media or credentials are included in committed evidence.

## Native avatar and calibration integration follow-up

- 170 mobile regressions, 103 shared/parity regressions and TypeScript pass. Saved summaries reuse the shared
  strict allowlist; transcript/extra metadata and invalid timing are rejected.
- Native Studio suite: 19 passed, one optional real-media import case skipped
  because no real-media fixture was supplied, zero failures. Actual AVFoundation
  export/trim/order/text/audio fixtures still pass. New isolated storage fixtures
  exercise stale recording-ID refusal, owner isolation, independent audio removal
  retaining a saved estimate, and complete local calibration removal. These are
  deliberately synthetic storage/timing fixtures, not microphone or ASR evidence.
- Actual ImageIO/JPEG test checks a selected synthetic image is reduced to at most
  240px/48KiB and loses injected GPS and EXIF user-comment metadata.
- Native app compile passes after the bridge changes. Voice estimates now feed
  automatic scrolling using measured text layout; existing manual pixel-speed and
  font controls remain. Live word following remains the existing native engine.
- The first native test invocation failed because the test-target generator named
  a nonexistent standalone StudioAudio.swift (the enum lives in StudioMedia.swift).
  The generator was corrected; the complete native suite then passed.

- Updated end-to-end local Auth/CAS onboarding UI test passed in 110.907 seconds,
  including terminate/relaunch/resume, calibration recording consent initially off,
  actual native empty calibration-data deletion, home, Library and Share Inbox.
  This is simulator validation; no microphone/Speech permission was granted.
- Web/feedback/Edge billing/OAuth/checkout checks and 20 isolated backend tests
  pass. The current UI-state hash review and common HTML cache stamp pass.
- Privacy-policy source now explains optional thumbnails, setup fields, local
  calibration and separately consented numeric/manual-note sync. This policy
  source is not published; owner legal review is required before production use.

Receipts: functional-ui-voice.xcresult, voice-retention-mobile.log, voice-retention-native-2.xcresult and
voice-retention-app.log in the private task artifact directory. No raw customer
media, device installation or production changes occurred. Permission prompts,
real recording/recognition, picker cancellation and physical pacing remain pending.

## Official TikTok Display source integration

- 171 mobile tests and TypeScript pass; 109 shared/parity tests pass. A non-preview
  iOS JavaScript bundle exports successfully with the local test configuration.
- Deno 2.6.4 check, 12 no-network official Display protocol tests and 106 Edge
  orchestration checks pass. Transport fixtures are synthetic and establish no
  live provider authorization. Legacy Instagram and Business tests remain covered.
- Seven actual local PostgreSQL/RLS/concurrency cases pass after installing the
  proposed migration twice. They cover single-use concurrent completion, private
  owner projection, additive connection-family metadata, cancelled callbacks,
  refresh claims, stale revisions and private-evidence deletion. Foreign and
  anonymous access to private grant fields remains denied.
- Actual local SDK/Auth/PostgREST owner/CAS, campaign, profile and cross-device
  writer compatibility flows pass. All 20 backend cases, 19 billing/deletion
  cases, seven feedback workflow cases and the feedback database/API acceptance
  checks pass. Schema-mutating suites were serialized on the existing disposable
  local stack; its bootstrap correctly refused reinitialization.
- Web links/showcase, agency provenance, feedback exports, 74 Edge billing checks,
  checkout concurrency, worker revision/redaction and offline insights regressions
  pass. The legacy watch-time service route rejects Display-family callers.
- Updated app/Share Extension simulator compile and the end-to-end local Auth,
  onboarding save/relaunch/resume, optional native calibration-data removal,
  home/Library/inbox case pass in 108.312 seconds. Receipt:
  `functional-ui-display.xcresult`. No provider account, microphone or camera was
  exercised. Common HTML asset stamp is `20261221d` across 195 pages.

The browser callback checks server state instead of trusting a connected query
parameter. Failed callback cleanup cannot revoke a replacement provider grant or
a possibly committed connection after a lost response. Explicit disconnect keeps
local removal and confirmed/unconfirmed provider revocation distinct. Shared
evidence rejects raw credentials, unknown metadata and malformed metrics. Missing
values remain null; source timestamps, coverage and sample limits stay visible.

No production migration/deployment, sandbox creation, live OAuth, real analytics,
publishing, native Login Kit SDK acceptance, platform-review submission or new
TestFlight upload occurred. TikTok's existing app is verified, but sandbox creation
approval is pending. Meta authentication is pending. Policy and data-deletion copy
are source proposals requiring owner legal review before publication. Build 22,
Build 24, installed phone data and production rollback points are unchanged.

## Instagram callback, refresh and deauthorization hardening

- Deno check, 10 new official-protocol fixtures, all 12 Display protocol fixtures,
  and 126 combined Edge orchestration checks pass without network access.
- All 13 actual local database/RLS/concurrency cases pass: the seven original
  Display cases plus six Instagram cases cover provider-family separation,
  concurrent single-use completion and lane reset, cancelled/unverified profiles,
  strict metadata, revision/time-conditional revocation and private-figure purge.
- Existing 171 mobile, TypeScript, 109 shared/parity, 20 backend, 19 billing/deletion,
  web/feedback/checkout, local Auth/PostgREST/CAS and offline worker compatibility
  suites pass. This backend increment changes no native source or UI; the prior
  108.312-second simulator case and native compiler evidence are not a new device run.
- Initial harness assertions still expected direct token upserts and a second
  lane-reset HTTP request. They now assert atomic completion; the actual PostgreSQL
  case verifies the lane change. A delayed-event fixture incorrectly used a
  50-day-old connection; it was corrected to a later connection. Neither failure
  was suppressed. Updated tests verify uncertain saves, competing refreshes,
  disconnects, replacement grants and retryable deletion failures.

New/refreshed Instagram grants use a key-ID namespace rejected by an older
function; existing untagged grants upgrade only after confirmed refresh. Signed
events use their whole-second issue time and actual grant revision. No identity,
credentials or raw provider diagnostics are logged. The current source candidate
still requires actual Meta payload/ID and app-role acceptance, analytics serving,
data-deletion callback/status and publishing work before review submission.

A separate audit found that legacy private-insights and derived-brain writers
check consent before separate database writes. Those writes still need an atomic
consent/provenance boundary to prevent late resurrection after disconnect. This
is a confirmed source release gate; the callback fixes alone do not establish
end-to-end retention correctness. Production remains unchanged while it is resolved.

## Atomic private worker persistence follow-up

The preceding source race is now addressed in the candidate. Eight additional
actual PostgreSQL cases pass, including real concurrent record/disconnect and
brain/disconnect transactions, plus reauthorization, stale observation proofs,
direct legacy-writer refusal and service/owner permissions. All 13 original vault
cases continue to pass. Both candidate SQL files are installed repeatedly only
on the named disposable local stack. Orphan repair and old-summary revalidation
are proposed production data changes requiring separate approval.

Existing numerical insight/brain and prompt regressions pass. Adding exact
observation IDs changes neither numerical conclusions nor the model prompt.
Missing service revisions/RPCs cannot fall back to unsafe direct writes.
The API-family/token-lifecycle harness now passes 131 checks; the added legacy
Business cases validate fencing using an explicitly synthetic endpoint, not an
official Business protocol. The 22 official Instagram/Display protocol fixtures,
171 mobile tests, TypeScript, 109 shared/parity tests, web/feedback, 20 backend,
19 billing/deletion and local Auth/PostgREST suites pass.

Native code and screens did not change in these two backend increments. Prior
simulator/native evidence remains identified separately; no fresh physical QA,
new archive, TestFlight upload, production rollout or platform review submission
is claimed. See PRIVATE_INSIGHTS_WRITES.md for the coordinated activation/rollback
gate. Privacy policy publication, real provider acceptance and the remaining
functional coverage gaps still block a release-ready claim.


## Meta privacy callback and receipt candidate

Seven offline Meta signature/route cases and thirteen actual local PostgreSQL/API
cases pass. The latter include real concurrent completion/deletion, an observed
in-flight refresh holding the grant row, withdrawal before first grant mapping,
later explicit authorization, atomic private-figure/summary purge, receipt replay,
transaction rollback, retention cleanup, owner/anonymous denial and actual local
PostgREST response compatibility. Fixtures are synthetic; no Meta traffic occurs.

The new provider-withdrawal transaction reads the current grant revision under
its row lock. This closes the refresh-rotation gap without deleting a genuinely
later authorization. Keyed subject tombstones prevent a first late callback from
recreating a withdrawn grant even when no owner mapping existed at event arrival.
Receipts contain only digests/dates and expose a no-store, asset-free scope/status
page. Expiry lookup and opportunistic cleanup work locally; a daily maintenance
job is still a production gate, not a claimed deployed scheduler.

Existing 131 lifecycle checks, official protocol fixtures and all prior vault /
private-write checks remain required. No native source changed in this increment;
prior compiler/simulator evidence is retained separately. See META_PRIVACY.md for
unverified app-scoped ID semantics, exact URLs, retention/rotation requirements
and provider/legal/production acceptance gates. No new archive, upload, hosted
migration, developer submission or public Apple submission is claimed.
