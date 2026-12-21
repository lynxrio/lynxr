# Functional integration increment — verification

Integration-only candidate; no production rollout or new TestFlight upload.

## Observed passing evidence

- 164 mobile Node tests, native TypeScript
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
composition review. Missing avatar/calibration/StoreKit/Discord/evidence serving
and official provider completion remain work, not validated functionality.

Raw local logs and authentic xcresult artifacts are in the private task artifact
directory `~/.lynxr-builds/operation-integration/`; no session containers, customer
media or credentials are included in committed evidence.
