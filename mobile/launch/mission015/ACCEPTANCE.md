# Mission 015 — physical walkthrough and integrated recorder

2026-12-04 evidence, updated 2026-12-07. **Draft; not accepted for merge.** Continues PR #5 above #4. The
owner's latest direction keeps camera and teleprompting together, using a familiar
short-form capture layout. The unfinished system-camera alternative is not included.

## Implementation and installed build

The recorder now has an unobstructed full-screen viewfinder, an 86-point record /
stop control, an elapsed timer, front/rear switch, shot navigation and a compact
translucent teleprompter. Text size, scrolling speed and countdown controls open
on demand. The camera entry stays in a fixed bottom bar across Shots, Edit clips
and Export; it is no longer buried below the script fields. Capture locks to
portrait even when opened while the phone is sideways. Takes appear newest-first
with their actual recording timestamps. Starting capture, saving a new take or
selecting a different take clears stale playback. Prior MP4 exports remain intact.
Prompt text can be hidden, played, paused or scrolled manually. Its
scroll limit uses the measured viewport. Each take restarts at the beginning;
auto-scroll starts when the native recording delegate confirms recording.

Native capture rejects interrupted sessions and rechecks the current account
before configuration. It handles foreground/interruption recovery without
reconfiguring a take still being finalized. Existing owner-scoped capture journals,
retakes, local editing, original files and MP4 export are preserved. This does not
change a project schema, server writer or generation pipeline.

The dark viewfinder is specific to filming over live video. The November light
library, drawer, script workspace, editor, branding and fonts remain the app theme.
Light recorder status icons are set through the native navigation controller;
returning to Studio restores dark icons on the light surface.

**Physical target:** iPhone 14, iOS 27.2.1 (24B156), Xcode 27.2. Installed app:
**1.0.3, build 6**, same `io.lynxr.mobile.dev.mission012` identity, existing free
Personal Team. Release build-for-testing and strict signature verification passed.
Installation and launch succeeded. No uninstall, reset, new signing identity,
App Group change or session-container copy. Build 6 was launched directly into
the existing one-shot project via its normal app link, without saving edits to
the protected three-shot project. Device Hub screen sharing remains stopped.
The follow-up remote-window inspection failed (`cgWindowNotFound`); it did not
establish physical interaction with the new fixed button.

## Important correction: remote interaction invalidates camera acceptance

[Apple documents](https://developer.apple.com/documentation/xcode/interacting-with-your-app-in-device-hub)
that Device Hub interaction prevents physical camera/microphone access and can
produce empty video and silence. Mission 015's remote-controlled captures were
made under exactly that condition. Three new MOV takes were retained; inspected
frames were black and the inspected short take's maximum audio level was about
−91 dB. An audio track and valid MOV container do **not** establish usable picture
or microphone capture. These takes are not a passing camera test, and do not
isolate an application camera defect.

Device Hub **More → Stop Screen Sharing** was executed and the resulting
**View Screen** disconnected state observed before requesting a direct on-phone
take. Do not resume screen sharing during camera or microphone acceptance.
The owner initially reported picture and voice working, then clarified that saved
playback was black with the “camera acceptance” box. A December 7 USB copy found
**no new media or changed Studio files** since installation. The one-shot project's
existing caption is exactly “Physical camera acceptance”; its three takes are
from December 4, before build 5 was installed. The reported playback is consistent
with the retained old export, not verified new capture. A fresh take reaching
**Saved**, followed by inspection of that new MOV, is pending. No sensor pass is
claimed from the initial report.

## Evidence matrix

| Scope | Actually observed | Limits |
|---|---|---|
| Build 4 physical navigation | November light library, logo, drawer, existing-brand selection, All videos filter, labelled example script and Studio entry | Search text entry not separately established; no real generation |
| Build 4 physical Studio | New separate one-shot project, filming-note edit/save, prompt pause/manual scroll and text-size adjustment, recording/stop and repeated takes | Device Hub blocked real sensor input; short-text scrolling is not long-script acceptance |
| Build 4 physical editing | Retake selection, trim to 5 seconds, manual caption edit/enable, MP4 export | One-shot project; three-shot reorder not exercised in this walkthrough |
| External physical playback | Saved `Lynxr-Mission015-export.mp4` to On My iPhone; opened in Files, portrait playback with the burned caption | Source picture black; voice/audio acceptance failed under remote interaction |
| Physical installation | Build 5 cold launch restored the light authenticated library. Build 6 installed-app query confirms 1.0.3/6; launch into the one-shot project succeeded | New fixed button tested in simulator; direct physical interaction and fresh saved picture/voice still pending |
| Build 6 simulator | `Mission015Recorder06`: focused recorder UI case passed, 1 test, 0 failures, 55.413s. Checks fixed entry before/after editor scroll, sideways entry, portrait capture and reachable record target, prompt font/speed/countdown/visibility/play and return | Camera unavailable on simulator; build-5 control runs also passed (`Recorder02`/`Recorder03`) |
| Account isolation | `Mission015Isolation06` passed: 1 test, 0 failures; real isolated local A→B→A Auth/library/project isolation on build 6 (build-5 `Isolation04` also passed) | Simulator result; no private creator accounts accessed |
| Preservation | Original 17 files unchanged before walkthrough; 25/25 files byte-identical immediately before/after both build-5 and build-6 installs | December 7 USB copy also confirms 25/25 unchanged and no fresh take yet |
| Keyboard/accessibility | Hardware-keyboard entry/focus observed; labelled controls and minimum 48-point secondary / 86-point record targets | Software keyboard overlap, VoiceOver, large text and camera-scene contrast not established |

The original 17 protected files comprise 13 media files and four JSON metadata
files. The other eight files belong to the new walkthrough project. All backups,
raw frames, audio inspection and SHA-256 manifests are private under ignored
`mobile/.build/mission015-private/` (directory mode 0700). No originals or takes
were deleted. Recording consent is not permission to publish camera content.

## Recording and public evidence

The founder started continuous iPhone Screen Recording, approximately 17:58–18:18
local time. Stop was confirmed on the phone. The recording remains in the phone's
Photos library; a Mac copy/review link has **not** been verified. It includes private
OS/share/file screens and must not be uploaded to the public repository. It also
contains invalid camera acceptance under Device Hub. It is not the requested
fully accepted end-to-end walkthrough.

`simulator-recorder.png` is the actual final simulator UI-test attachment, not a
physical screenshot. It deliberately shows hardware-unavailable/error state and
a labelled artificial script. No camera background, successful generation or
physical recording is manufactured.

## Reproducible checks

- `npm run typecheck --prefix mobile`: passed.
- `npm test --prefix mobile`: 41/41 passed.
- `uv run --no-project --with-requirements requirements-ci.txt python tools/fixer/run_tests.py`:
  30/30 passed, offline. Bare system/parent Python lacked `anthropic`; those
  dependency errors were resolved with the declared CI environment, not code changes.
- `python3 tools/check_stamp.py`: 157 pages consistent, `20261129x`; website unchanged.
- Final simulator build/test used local public app configuration, Release,
  `DeviceAcceptance`, arm64, ad-hoc signing and the existing isolated simulator.
  `InterfaceReviewTests/testIntegratedRecorderControlsWithoutCapture` checks hidden
  settings, font/speed changes, countdown toggle, prompt visibility/play, record
  target size/hittability and return to shots. It never requests recording.
- First simulator test used `CODE_SIGNING_ALLOWED=NO` and failed at saved-session
  access before reaching the recorder. Correct ad-hoc signing restored the session
  without clearing it. A test-source helper-scope compile error was also corrected
  before the passing runs. Neither failed attempt is counted as acceptance.
- One physical XCTest connectivity attempt still timed out while enabling UI
  automation, before any selected app test ran. Signing/profile/runner configuration
  was valid; restored trusted connectivity enabled copy/install/launch and manual
  navigation. The precise remaining automation authorization cause is unresolved;
  no repeat loop or security-control bypass was used.

Generated iOS output and xcresults are ignored. To reproduce builds, use the
existing local wrapper and Personal Team instructions in
`../INTERNAL_TESTING.md` and `../../native-tests/physical/README.md`; never seed,
reset, copy a session container or change the installed bundle to fix a test.

## Gates and next acceptance action

- **High:** obtain a fresh direct phone capture that reaches Saved, with Device Hub screen sharing stopped;
  verify nonblank frames and intelligible microphone audio in that new MOV. Preview
  the take marked Selected, not the retained December 4 black export. The build-6
  take list displays the newest first, with its actual recording timestamp.
  Then retake, edit/reorder a separate three-shot project, export and inspect the
  actual MP4 outside Lynxr. Reopen to check persistence. Do not use the original
  protected project as disposable test data.
- **High:** Internal Release generation remains disconnected. A real generation
  test needs an approved isolated service, permitted source and separately approved
  provider cost. Example scripts are not extraction results; no allowance charged.
- **Medium:** retrieve the private physical screen recording for founder-only
  review and make a fresh complete walkthrough after sensor validation. Keep the
  raw private OS screens off GitHub.
- **Medium:** complete physical keyboard/VoiceOver/large-text/interruption checks;
  resolve the physical XCTest initialization block before claiming automated UI
  acceptance. Personal Team incoming-share remains paste-only without App Groups.
- **Medium:** inherited active desktop orange/light action contrast is about 2.02:1,
  below AA; it is documented, not an accessibility pass.
- **Medium:** the currently embedded free Personal Team profile expires
  **2026-12-08 17:24:13 UTC**. Re-sign/reinstall over the same bundle with the
  existing free team when needed; do not uninstall, erase data or enroll in a
  paid program as a workaround.
- **Low:** fetched `origin/main` at `0c6c18fa` on December 7; the stack lacks four
  UGC routine commits from December 4–7. Global CSS is unchanged. Preserve dependency #4; no unrelated rebase or
  landing/branding edits. PR #5 was draft and mergeable before this update.

Upstream #17 still has three `action_required` runs, each with **zero jobs**:
[mobile](https://github.com/lynxrio/lynxr/actions/runs/46686533658),
[secret scan](https://github.com/lynxrio/lynxr/actions/runs/46686533643),
[stamp](https://github.com/lynxrio/lynxr/actions/runs/46686533864).
These are maintainer approval gates, not executed test failures. No bypass.

No production data/service access, database mutation, paid inference, merge,
deployment, store action or paid enrollment. PR #5 must remain draft pending
complete physical acceptance and founder approval.
