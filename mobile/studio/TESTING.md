# Studio setup and verification

Internal iOS only. Start from `mobile/launch/INTERNAL_TESTING.md` for the isolated
local Auth/queue stack, synthetic accounts, Xcode and free Personal Team install.
Do not connect production, real creator assets, paid providers or TestFlight.

## Build and use

1. `npm ci --prefix mobile`; from `mobile/`, run Expo prebuild and pod install as
   in the launch guide. The local `lynxr-studio` Expo module autolinks. Camera and
   microphone usage descriptions are now included; URL intake asks for neither.
2. Run the local environment wrapper/Metro and build `Lynxr` in Xcode. Use local
   simulator signing as documented; no paid enrollment or signing identity is
   needed for a simulator. For a standalone local Release build, use the same
   launch guide command with the local wrapper.
3. Sign in; open a completed script → Open Creator Studio. A local project keeps
   the original source snapshot. Existing projects reopen without regenerating.
4. Review editable spoken words, filming directions and on-screen text. Missing
   values/timing stay unknown; an empty supplied silent beat is not a voiceover.
   Save edits before terminating. Navigating shots/tabs also saves this shot.
5. On an iPhone, enter recording and grant camera/microphone access there. Choose
   front/rear, countdown, text size and scroll speed; pause or manually scroll.
   Record/stop each beat. Previous/next beat controls are disabled while recording.
   Preview and select takes; removing a take archives it without erasing the file.
6. Edit clips: set trim seconds, reorder, correct manual captions and enable or
   disable each caption. Captions span the whole trimmed clip, not recognized
   speech. No automatic audio alignment or dead-air removal is claimed.
7. Export MP4; preview the result and use Share/save only after explicitly choosing
   a destination. No raw clip is uploaded. Files remain local unless you share.

Native capture writes directly into Application Support, excluded from backup.
Recordings interrupted by backgrounding are stopped and inspected. Process death
leaves a journal and its file; next open recovers playable media or marks it
missing/damaged. Corrupt manifests fall back to their previous atomic snapshot;
files are never silently discarded. An unreadable project needs local recovery,
not app reinstallation. Retakes and failed/partial exports consume storage. Low
space blocks new operations and does not automatically erase footage. Sources and
old exports survive cancellation. Uninstalling the app erases its local data.
Account changes hide other-owner projects, stop capture and cancel export. The
native guard supplements routes; this is not a defense against the device owner.

## Reproducible tests and synthetic export

```sh
npm --prefix mobile test
npm --prefix mobile run typecheck
python3 mobile/tools/studio_fixtures.py
node mobile/tools/add_studio_tests.js
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild -workspace mobile/ios/Lynxr.xcworkspace -scheme StudioNativeTests -configuration Debug -destination 'platform=iOS Simulator,id=<UDID>' -derivedDataPath mobile/.build -resultBundlePath mobile/.build/StudioNative.xcresult CODE_SIGNING_ALLOWED=YES CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=- test
```

The generator creates three entirely synthetic color/tone files under ignored
`.build/`. Native tests use the actual store and AVFoundation exporter, not a mock
encoder. They test owner/CAS/path/storage boundaries, interruption, missing and
damaged files, manifest backup, cancellation, trim/reorder, retake retention,
caption export and restarting the store. Input fixtures are not real footage.

For the app-level demonstration, install the Debug app first, generate fixtures,
run `python3 mobile/tools/studio_seed.py <UDID>`, then
`node mobile/tools/add_studio_ui_tests.js`. This seeds a clearly labelled script
in the named disposable local database, without inference or allowance charging,
and copies fixed synthetic clips into this simulator's cache. The local Debug
UI exposes **Use synthetic test clip** only under the explicit local-test flag;
the native injection method is excluded from Release builds. It is not evidence
that a simulator can capture a real camera.

Run scheme `LynxrLocalTests` with
`-only-testing:LynxrUITests/StudioUITests`. Keep JS/native sources frozen during a
run; Fast Refresh can reset component/module state. Use a fresh xcresult path.
The test adds clips, retakes, edits, terminates/reopens and exports through the
real interface. Native result attachments contain the actual produced MP4:

```sh
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun xcresulttool export attachments --path mobile/.build/StudioNative.xcresult --output-path mobile/.build/studio-evidence
python3 mobile/tools/verify_studio_export.py <exported-native-mp4>
```

The independent verifier uses desktop FFmpeg/ffprobe (not shipped in the app).
It checks full decode, six-second duration, 1080×1920, H.264/AAC, three expected
frame colors, ordered audio frequencies and actual caption pixels. The native
unit recipe uses blue → red → green, two seconds per clip. The UI test trims one
clip and may produce a different total/order; do not confuse the two specimens.

## Physical-device acceptance gate

No physical-camera result follows from simulator tests. Using the free-account
installation guide, verify three real vertical clips, a retake, front/rear and
unmirrored recording, audible microphone output, prompter speed/font/pause/manual
scroll and beat navigation, countdown cancellation, permission denial/recovery,
call/background/lock interruption, hard termination during capture, missing media,
low storage and cancellation/restart during export. Then trim/reorder, reopen,
export and play that actual output in Photos/Files or another player. Test a small
screen, large text and VoiceOver. Do not uninstall during recovery testing.

## Format and real-generation boundaries

PR A is independent of research. PR B will add a small provenance-safe format
adapter without merging Quant Lab or assuming commercial rights to annotated
videos. The current data cannot establish current trends or predictive reach.
Real generation remains blocked on a separately approved staging project,
permitted source, synthetic account and bounded inference budget. PR #17's runner
is opt-in; no provider call, deployed schema or actual extraction is verified by
studio tests. Existing script-quality/claim-safety prompts are unchanged.

References: [Apple movie capture](https://developer.apple.com/documentation/avfoundation/avcapturemoviefileoutput),
[Apple video composition filtering](https://developer.apple.com/documentation/avfoundation/avvideocomposition/init(asset:applyingcifilterswithhandler:)),
[Expo Video](https://docs.expo.dev/versions/latest/sdk/video/).
