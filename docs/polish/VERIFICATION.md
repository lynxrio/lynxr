# Native polish verification — December 15, 2026

This is a development candidate for review, not physical acceptance or launch approval.
Build 15 (`f615aaec`) remains the accepted rollback baseline. The local rollback tag
is `codex/lynxr-build15-rollback-20261215`; its development archive and protected
phone backups were retained. No phone install, uninstall, restore, account switch,
media deletion, production deployment, main merge or App Review submission occurred.

## What changed

The native UI now uses the existing shared Lynxr palette and bundled Albert Sans,
a compact 4-point spacing scale, 12-point controls, readable saved text casing,
SF Symbols, orange primary actions and grouped native rows. Library creation and
Studio continuation are visible; script content sits above optional provenance;
reference generation and campaigns show explicit review stages. Projects distinguish
selected playable footage, imports, pending shots and examples. The editor adds
an immediate local preview, horizontal clip overview and labeled trim nudges;
optional captions and text remain in a disclosure. Export retains text-off by
default and presents finished playback/sharing. Recorder controls are neutral,
smaller and labeled, with less prompter chrome. See [design decision](DESIGN.md).

No shared data schema, owner/auth fence, cloud mutation contract, AVFoundation
capture/export implementation or source media format changed. Collapsed forms
remain mounted so their unsaved fields survive. Player loading/errors are explicit;
project covers release their players when the screen loses focus.

## Visual evidence and provenance

Actual unedited XCTest/Simulator PNGs are in `screenshots/`. All library/account
values are disposable local fixtures. RGB clips are artificial acceptance media
from `mobile/tools/studio_fixtures.py`, copied by `publishing_fixture.py` with
`synthetic_fixture` provenance. They do not prove physical capture, provider
inference or deployed service behavior. The local web creator preview was also
visually reviewed for brand direction; it is not deployed authenticated evidence.

The baseline UI had oversized pill controls, stacked equal-weight cards, forced
lowercase headings, crowded recording chrome and a long editor before playback.
The changed rendering has a stronger heading/action hierarchy, flatter script
content and focused optional settings. Screens are deliberately scrollable on
small phones; footers and keyboard avoidance retain the native safe areas.

See the [screen comparison index](COMPARISON.md). Screenshots retain original pixels;
no mockup, generated illustration or retouched image is used as runtime evidence.

## Reproducible local checks

From the repository root:

```sh
npm --prefix mobile run typecheck
npm --prefix mobile test
node --test tools/parity/*.test.cjs
node tools/parity/check.cjs --base origin/main
node tools/test_link_shape.mjs
node tools/test_showcase.mjs
python3 -m unittest discover -s pipeline -p test_creator_revision.py -v
python3 -m unittest discover -s mobile/backend/tests -p 'test_*.py' -v
python3 tools/parity/backend.py
python3 tools/parity/local_flow.py
python3 tools/parity/auth_local_flow.py
```

These passed: typecheck, 127 mobile cases, 73 parity regressions, 8 worker/client
revision cases, 18 backend cases, web source-link/showcase checks, parity inventory,
owner RLS/revision/entitlement compatibility, real isolated local auth/cloud CAS,
campaign review/template provenance, once-only queue and SMTP password recovery.
All backend runtime checks target the pre-existing disposable local stack only.

Native screenshot runner: regenerate with `node mobile/tools/add_device_ui_tests.js`;
use `mobile/tools/local_env.py xcodebuild` with scheme `DeviceAcceptance`, Release,
`-only-testing:DeviceAcceptanceTests/PolishJourneyTests`, the desired Simulator ID
and a fresh `-resultBundlePath`. Subsequent runs can use the generated xctestrun
with `test-without-building`. Always set
`DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer` for Xcode tools on this host.
The runner refuses a physical-device run and uses only disposable local fixtures.
Export the named PNG attachments with `xcrun xcresulttool export attachments`.

## Known release limits

Physical camera preview, microphone/audio quality, voice-follow accuracy,
interruption recovery, real document-picker imports, real provider generation,
representative performance and destination-app publishing remain acceptance gates.
The Simulator truthfully reports capture unavailable. UI tests exercise camera
controls without claiming a recorded take. Export tests use artificial clips.
No paid inference or social post was performed. Apple organization enrollment,
eligible distribution signing and the existing policy/reviewer gates remain open.

## Build and native regression

Final source candidate: `2f0d941a`. The original-team development archive is
`/Users/sadius/.lynxr-builds/20261215/Lynxr-build16-polish-final-development.xcarchive`.
Build 16 compiled and archived successfully. Deep/strict signature, original
bundle/team/default Keychain identity, production URL/public configuration,
permissions/callback/privacy/encryption declarations, matching dSYM and final
UI bundle markers passed structural checks. The adjacent private
`build16-validation.json` records hashes and signing details. No install occurred.
The earlier same-day build-16 archive is superseded by this final candidate.
Build 15 and all protected phone backups remain untouched.

The focused native `testTopOverlayAndBottomCaptionAreBothRenderedAndSourcesRetained`
passed on the small Simulator: 1 test, 60.896 seconds, result
`/tmp/lynxr-polish-native-text-final.xcresult`. It actually rendered text-on and
text-off MP4s, inspected glyph/background pixels, checked unchanged saved fields
and retained source bytes. This is artificial-fixture evidence, not a physical
recording or representative performance result.

Earlier broad native attempts were interrupted: an initial concurrent Simulator
run reported codec-allocation warnings; a later serial run included the known
long NASA media benchmark. These are not passing suites. The focused native
result above is the completed polish regression. Initial player-readiness UI
checks also failed with a native render-pipeline error; after a Simulator restart
the player reached Ready. Covers now release players off screen, duplicate hero
players are hidden while another preview/share sheet is open, and preview
loading/error states are visible. Final UI tests explicitly wait for native
player readiness rather than accepting a crossed-play icon.

## Size walkthrough observations

Small iPhone SE (3rd generation), 375 × 667 points: the library/script/project
journey and generation/campaign/settings walkthrough passed; editor/export passed
with ready native players, 0.25–2.75-second trim readback, captions opt-in switched
on then back off, a new MP4, finished playback and the sharing sheet. Recorder
controls passed after granting Simulator camera/microphone permissions. Prompter
text/speed, show/hide and next-shot navigation were exercised. Screens were
visually inspected for text wrapping, scrolling, footer/sheet safe areas and
readability; content below the viewport remains scrollable.

Initial small-screen failures were test setup: XCTest reported a visible horizontal
filter as unhittable (the test now taps its visible center); recorder entry required
Simulator permissions. These attempts are not counted as passing journeys.

Text input and Return/scroll behavior passed. The screenshot labeled “08 Create
keyboard” shows the focused reference field; this host's automated Simulator
capture did not visibly render the software keyboard even when XCTest reported
it present. Software-keyboard occlusion therefore remains an explicit visual
acceptance gap for the phone, alongside physical camera/audio testing.

Large iPhone 18 Pro Max, 440 × 956 points: library search → script → projects,
ready native editor/trim/captions/export/sharing and recorder controls passed.
The final reference-review walkthrough asserts the Generate button exists and
rights consent remains off; no generation submission is made. An earlier short
fixture URL correctly triggered validation and was mistakenly captured under a
review label; final small/large images use a valid-shape artificial URL. Baseline
and medium “09” remain explicitly labeled as validation-state examples.

Completed result bundles (each listed case passed; earlier mixed/failed attempts
are excluded from the acceptance count):

| Size | Case | Result bundle in `/tmp/` |
| --- | --- | --- |
| Small | Library/script/projects | `lynxr-polish-small-final-primary.xcresult` · test01 |
| Small | Editor/export/playback/share | `lynxr-polish-small-editor.xcresult` · test02 |
| Small | Creation review/campaigns/settings | `lynxr-polish-small-review.xcresult` · test03 |
| Small | Recorder controls | `lynxr-polish-small-recorder.xcresult` · test04 |
| Large | Library/search/script/projects | `lynxr-polish-large-final-primary.xcresult` · test01 |
| Large | Editor/export/playback/share | `lynxr-polish-large-editor.xcresult` · test02 |
| Large | Creation review/campaigns/settings | `lynxr-polish-large-review.xcresult` · test03 |
| Large | Recorder controls | `lynxr-polish-large-recorder.xcresult` · test04 |

The earlier medium walkthrough completed three cases, plus a separate recorder
case and a successful player-readiness/export rerun. Its images document the
implementation walkthrough; final small/large images document the committed app
source. [Synthetic export receipt](synthetic-export-receipt.json) independently
checks MP4 video/audio streams and hashes retained example source clips. Audio
stream presence is not an audible physical microphone quality measurement.
