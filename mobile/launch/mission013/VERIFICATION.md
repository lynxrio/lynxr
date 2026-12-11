# Mission 013 — observed verification, 2026-12-03

| Check | Actual result |
|---|---|
| TypeScript | Passed (`npm run typecheck`) |
| Mobile mocked/unit integration | **35/35 passed**; missing RPC, stale capability, cache recovery, owner-read failure, separate-account cache, brand precedence, silent/timed script sections, prior auth/session/transport/outbox tests |
| Injected backend worker/format adapter | **8/8 passed**; approval fences and existing constraints, no real provider call |
| Existing mobile-branch repository offline gate | **30/30 scripts passed** |
| Website stamp | **157 pages**, `20261129x`, passed; no web source edited |
| Release iPhone 14 simulator | **Passed** `Mission013Review01.xcresult`, including real isolated local Auth, cold session recovery, build 2, Release format browsing with no fixture-generation action, Create/detail/Studio/Projects navigation |
| Screenshots | Eight actual simulator captures in [screenshots](screenshots/); example script content retained honestly; no physical camera/media screenshots committed |
| Personal Team iPhone build | **TEST BUILD SUCCEEDED**, strict `codesign --verify --deep --strict` passed |
| Physical installation | **Succeeded**, existing bundle updated without uninstall; installed app query verifies **1.0.1/build 2** |
| Pre-install media preservation | **13 MOV/MP4 files** copied/hashed from Studio's folder only; no Auth/session container copied; private ignored backup |
| Post-install media integrity | **13/13 original media hashes unchanged** in a fresh copy |
| Installed app launch | **Succeeded** through `devicectl`; independent of UI automation |
| Physical acceptance of this revision | **Blocked by iOS UI automation**, not a pass: `Mission013Physical01/02/03.xcresult` stopped before any selected test executed |

The physical test selections were existing A→B→A isolation, saved trim/caption/order
and interrupted-take recovery with export, plus the enhanced interface case. Both
attempts, plus a third after owner-confirmed UI Automation/prompt approval, ended
with “Timed out while enabling automation mode.” `lockState` says
no passcode is currently required and the phone was unlocked since boot. No
passcode or credential was requested/logged. The installed app/version check does
not prove login, camera, export or navigation on the device.

Apple documents the separate Settings → Developer → Enable UI Automation step in
[its UI testing prerequisites](https://developer.apple.com/documentation/SiriEvaluations/evaluating-your-apps-integration-with-siri).
The owner was asked to enable/check that setting and approve any XCTest prompt
directly on the phone. Do not disable passcode protection or bypass OS controls.
Do not count runner initialization failures as app regression failures either.
No runner console log was available. We stopped repeating the same attempt and
asked what prompt actually appeared; no broader private device logs were collected.

The Personal Team variant remains paste-only; full incoming Share Extension
requires App Group signing capability. Real extraction/format generation requires
an approved nonproduction service, permitted source and explicit bounded provider
budget. No calls, production writes/migrations, deployment or store submission
were performed. Prior physical capture/export evidence remains Mission 012's
evidence; physical external-player playback, broader interruption scenarios,
VoiceOver/large text and Android were not newly verified.

## Reproduce safely

Follow `../INTERNAL_TESTING.md` with the existing isolated synthetic accounts.
Never rebootstrap/reset that stack or seed over recordings. Build through
`mobile/tools/local_env.py`, retaining `LYNXR_BUNDLE_ID` and Personal Team settings.
Use the existing signed `DeviceAcceptance` scheme, Release, and simulator local
ad-hoc signing for secure Keychain access. `node tools/add_device_ui_tests.js`
copies the authored test class into the ignored generated Xcode project.

Choose a disposable simulator and a fresh result bundle, selecting
`DeviceAcceptanceTests/InterfaceReviewTests/testInterfaceAndExistingAccountFlow`.
For the physical phone, preserve Studio files first; install over the existing
bundle, run `test-without-building` against the generic-device build's `.xctestrun`
with a concrete USB destination. Add `test03PhysicalSignOutAndProjectIsolation`
and `test05PhysicalRecoverSavedEditsAndExport` only on the known disposable
account with its saved Mission 012 project. Neither case records new camera
footage or resets existing media. Keep all phone media/results outside Git.

PR #17's three `action_required` runs have no executed jobs/check runs; no
approval is recorded. CI remains a maintainer approval gate, not a local-test
failure. Local gates above are not an approval bypass.
