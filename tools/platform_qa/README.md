# PR24 actual-application acceptance

This is a localhost QA harness, not a second app or a deployment. It serves the
unchanged HTML/JS from this branch with **in-memory public Supabase config** for
`http://127.0.0.1:54421`. It uses the existing isolated mobile backend from PR22.
No production credentials, exports, workers, inference or real creator data.

## Reproduce web checks

Prerequisites: Python 3.10+, Node, Docker, Supabase CLI (pinned invocation in
`serve.py`), and the already initialized **isolated** mobile backend. Do not use a
production-linked project, run a production export, or reset an existing stack.
The CLI status must report exactly the loopback API above. Existing local base
schema must supply creators, billing, allowance, staff and `features_for()`.

```sh
python3 tools/platform_qa/prepare.py --mobile-backend /path/to/mobile/backend
python3 tools/platform_qa/serve.py --mobile-backend /path/to/mobile/backend
```

Open `http://127.0.0.1:8824/?e=pr24-web-a%40example.invalid&c=qa-entry`, choose
**Sign in** (existing account), and use the public, disposable test password
`LynxrQaLocalOnly42!`. Accounts `a`, `b`, `delete`, `staff` use the same pattern.
Never use these fixtures/passwords outside this isolated environment. No browser
password storage is needed. Complete/skip onboarding through the UI if shown.
Do not use `obtest` or `wltest`; these tests require actual Auth and persistence.

`prepare.py` applies only checked-in local contracts and inserts new QA rows.
It never overwrites existing fixture edits. B has a **synthetic** Pro entitlement
with no payment provider identifiers. Nine deliberately unavailable source links
have NULL counters. Authored scripts are labelled **not AI generated**. These
are UI fixtures, never real outcomes, paid scripts or platform identities.
OAuth flags expose gating only: no verified social identity/token is invented.
Do not rerun preparation after account-deletion verification unless deliberately
starting a fresh acceptance pass (it will recreate the deleted QA account).

Run the browser steps in the coverage report. For deletion, only the three
explicitly approved named local fixtures may be permanently deleted. Press once,
wait at least 450 ms but less than five seconds, then press again without
blurring. No other account/project/media deletion is part of these checks.

After editing B's hook to `B-only account isolation sentinel`, sending one A
feedback row and deleting the dedicated account as documented:

```sh
python3 tools/platform_qa/verify_local.py --mobile-backend /path/to/mobile/backend
```

This creates local Auth sessions and checks actual owner-only RLS reads,
cross-owner/anonymous denial and local persistence; it makes no creator-data writes. Tokens stay in process memory. It prints only outcomes.

The server binds loopback, rejects unexpected Host headers and private paths,
and blocks outbound API, media frames, mirrors and providers with CSP. External
links can still open another browser tab: checks verify the URL handoff only and
close the tab without accessing platform accounts/content. Do not interpret
blocked external services as new frontend bugs. No generation worker runs.

## Offline automated checks

```sh
node tools/test_platform_smoke.mjs
node tools/test_link_shape.mjs
node tools/test_showcase.mjs
python3 -m unittest discover -s tools/platform_qa -p 'test_*.py' -v
```

`test_controls.mjs` evaluates the actual creator helper bodies with controlled
DOM, clock and network dependencies. It tests confirmation timing, icon
restoration, recoverable trash and feedback success/failure. This supplements
browser evidence; it does not claim end-to-end integration coverage.

## Native reproduction (PR22 checkout)

PR24 contains no mobile app. Use PR22's app/source/native modules at `4aae8703`
(PR20 foundation `773bdee8`) in a full Xcode environment. The executed test host
was `67d28e62`; `git diff --quiet 67d28e62 4aae8703 -- mobile/app mobile/src
mobile/modules` returned 0. Keep the existing bundle ID, account stores and media.
Never uninstall/reset the app to make a test pass.

From `mobile/`, prepare the existing ignored test target:

```sh
node tools/add_device_ui_tests.js
# Known-failing acceptance reproducer (see N37), opt-in; append once only:
cat /path/to/PR24/tools/platform_qa/PR24AdditionalTests.swift >> ios/DeviceAcceptanceTests/DeviceStudioTests.swift
```

The additional editing test currently fails at Move clip earlier hittability;
do not report it as passing. The publishing/editing tests require the existing **simulator-only** disposable
publishing project from `tools/publishing_fixture.py` and its artificial clips;
never substitute phone recordings. Existing fixture copies are retained.
Use the booted simulator's UUID in place of `$SIMULATOR_ID` below:

```sh
python3 tools/local_env.py xcodebuild -workspace ios/Lynxr.xcworkspace \
  -scheme DeviceAcceptance -configuration Release \
  -destination "platform=iOS Simulator,id=$SIMULATOR_ID" \
  -derivedDataPath .build/visual-device -resultBundlePath .build/PR24NewRun.xcresult \
  -hideShellScriptEnvironment -jobs 2 ONLY_ACTIVE_ARCH=YES ARCHS=arm64 \
  CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM= \
  -only-testing:DeviceAcceptanceTests/InterfaceReviewTests \
  -skip-testing:DeviceAcceptanceTests/InterfaceReviewTests/testHistoricalPreparationToStudio \
  -skip-testing:DeviceAcceptanceTests/InterfaceReviewTests/testPhotosDeniedRetainsExport test
```

Run Photos denial separately with a fresh result-bundle path:

```sh
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun simctl privacy \
  "$SIMULATOR_ID" revoke photos-add io.lynxr.mobile.dev.mission012
# Repeat xcodebuild above with ONLY the testPhotosDeniedRetainsExport selector.
```

Set the Photos-add precondition explicitly for subsequent save tests; do not
change a physical phone's permissions. Xcode results/screenshots remain outside
Git. The report records both the original failed-precondition run and rerun.
For physical tests reconnect/unlock/trust the phone, establish CoreDevice access,
confirm Personal Team signing and UI Automation, stop screen mirroring, then run
the existing `DeviceStudioTests` on the physical destination with an approved
nonprivate camera scene. Device absence is not simulator camera acceptance.
