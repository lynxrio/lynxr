# Mission 016 handoff testing

## Reproduce without production access

Use the existing isolated local iOS setup (`../INTERNAL_TESTING.md`). Never reset
or re-seed an existing account/device to run this suite. `npm ci`,
`npm run typecheck`, `npm test` in `mobile/` exercise the offline contracts.
Existing CI also creates a fresh isolated Postgres stack and runs backend tests.

The simulator publishing walkthrough reuses the existing artificial color/audio
fixtures, never camera footage or a social account:

1. `python3 mobile/tools/studio_fixtures.py` generates ignored local fixtures.
2. On an isolated simulator, sign into the established local example account,
   open Studio walkthrough once, then close the app. No real generation.
3. `python3 mobile/tools/publishing_fixture.py --simulator <simulator-id>` adds a
   separate artificial project. It refuses to overwrite any existing fixture and
   cannot address a physical device or database. All take labels remain synthetic.
4. `node mobile/tools/add_device_ui_tests.js` copies the checked-in tests to the
   generated native target. Run `InterfaceReviewTests` with the existing local
   build wrapper and ad-hoc simulator signing (SecureStore needs entitlements).
5. `testPublishingSheetCancellationAndSave` exports through AVFoundation, opens
   the actual iOS MP4 activity sheet, cancels it, copies caption and saves to Photos.
   Permissions need an explicit system response; do not bypass the usage-string
   check. Simulator results do not establish social-extension compatibility.

Native logic: existing `add_studio_tests.js` target covers ownership, CAS, recovery,
three-clip export/trim/order/captions, interrupted exports and retained originals.
Use a distinct result bundle on each run; ignored native output is not committed.

## Implemented security and privacy behavior

The bridge accepts owner/project/export IDs only. It loads the matching manifest,
requires a done export and re-inspects the actual MP4 before sharing/saving. Native
path/symlink protection and account checks remain authoritative. UI and native
locks prevent concurrent duplicate handoffs. Sign-out/account change dismisses a
pending activity and rejects stale completion; a video already accepted by iOS or
another app cannot be recalled. Photos writes request **add-only** access on the
user's save action; no Photos enumeration/read access or social token is requested.

Caption copying is explicit and separate: system sharing sends the MP4, not a
promised prefilled caption. The sheet does not retain caption edits after closing.
No network upload, account grant or API publish operation exists in this increment.
API uploaded/submitted/confirmed-published states are documented future server
states; local handoff cannot generate them. Unknown native responses fail closed.

## Physical acceptance gate

Owner reports Instagram and TikTok are installed, but approved disposable test
accounts are unavailable and the phone cannot be connected now. CoreDevice app
inspection returned error 4016 / no trusted service assertion. No uninstall,
physical installation, capture, social login or public post was attempted.

When available: connect/unlock, verify existing bundle and all Studio-file hashes,
renew the same free Personal Team signature if expired, then install **over** the
same app. Compare pre/post hashes and keep all originals. Do not use a new bundle
or uninstall. Stop Device Hub screen sharing before camera/microphone recording.

Use a new approved nonprivate camera project. Check real picture/voice, retake,
trim/reorder, interrupted capture, recovery and external MP4 playback first. Then
screen-record Launch → Brand → Script → Studio → Edit → Export → Share on phone,
excluding credentials/private OS screens. Test both installed destination apps
with approved disposable accounts, choose Reel explicitly in Instagram, cancel
before public submission and verify that the actual video arrives. Repeat with
an app unavailable, Photos denied, airplane mode and app return; verify local
copies persist. Use a disposable simulator rather than uninstalling anyone's apps.
Test large text/VoiceOver/Reduce Motion and deny Photos before allowing it.

Direct publishing/OAuth/token-expiration/state/PKCE/revocation/provider retries
remain blocked pending the reviewed server and official app configuration in
SOCIAL_REQUIREMENTS.md. Mock tests are not an end-to-end integration pass.

## Final observed result

See ACCEPTANCE.md: 50 mobile, 5 native logic, 2 social-sheet and 3 recovery/
permissions tests passed, plus the earlier full simulator walkthrough and 30
repository tests. No physical target-app success is claimed. The simulator-only
Photos-denied test explicitly checks the retained export/share fallback, then
its prior add-only grant is restored. No physical permissions are changed.
