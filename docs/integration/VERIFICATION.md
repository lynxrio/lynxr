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
