# Mobile interface cleanup — 2026-12-01

Branch: `codex/mobile-visual-polish`, based on Mission 012 `05aa921`.

Removed the persistent environment banner, internal-MVP sign-in/account copy,
revision counters, extraction-field paths and prototype navigation from the
Release interface. Neutral surfaces, ink actions, compact library/project cards,
grouped shot fields and segmented editing controls replace the lavender form
layout. The new-brand form opens on request, and the exact seeded brand has an
explicit “Example brand” display label without changing its record. Back navigation and 44pt minimum interactive targets are preserved.

The mark and icon are byte-for-byte copies of existing repository artwork:
`lynxr-logo-v3.png` → `assets/mark.png`, `icon-512.png` → `assets/icon.png`.
Expo's installed icon generator produces the native asset catalog. Website
branding, CSS and source artwork are unchanged. Display identity remains in
`src/branding.ts`, `app.json` and `assets/` for future rebranding; changing the
bundle identifier is not necessary for a visual rebrand.

## Data and capability boundaries

- No projects, source snapshots, recordings or backend records were renamed or
  deleted. Known fixtures have presentation-only walkthrough titles and an
  **Example script · not AI-generated** disclosure. Original script contents,
  including their artificial wording, remain intact. Real creator titles are
  never classified by caption/title keywords.
- Prototype format/demo generation remains a Debug-only engineering workflow,
  outside Release navigation. Research provenance and permissions are retained.
- Removing a banner does not connect a real generator. The isolated Release
  configuration disables the generation button and states that generation is
  not connected. Debug stub integration remains available. Production-configured
  builds retain the existing server-owned submission contract.
- Secure session storage, account fences, allowances, queue APIs, native media
  storage and production services were not changed. No paid calls or deployments.

## Verification

| Check | Result |
|---|---|
| TypeScript | Passed |
| Mobile Node tests | **30/30 passed**, including presentation/provenance regression checks |
| Existing repository offline gate | **30/30 passed** |
| Website stamp gate | **153 pages**, `20261129x`, passed; no web changes |
| Release simulator UI | **Passed**, `InterfaceReview04.xcresult`, actual local Auth, cold session recovery, create-screen navigation, script detail, Studio/project creation and return to library |
| Screenshot inspection | Six actual iPhone 14 / iOS 27.2 simulator captures, [screenshots](screenshots/), no injected video or claimed physical capture |
| Signed iPhone build | **TEST BUILD SUCCEEDED**, `/tmp/lynxr-polish-phone-build04.log`; existing Personal Team and temporary bundle identity; strict signature verification passed |
| Physical installation of this UI | **Pending USB reconnection**; Xcode reports the iPhone unavailable while browsing the LAN. Previous installation/media are untouched |
| Existing simulator media | All **17 earlier files** retain their SHA-256 hashes |

Earlier attempts are not counted as passes. `InterfaceReview01` was incorrectly
built unsigned, which prevents secure Keychain session persistence. Rebuilding
with simulator ad-hoc signing fixed that build-setting failure without weakening
storage. `InterfaceReview02` authenticated but failed a case-sensitive button
lookup after visual lowercase styling; explicit accessible button names fixed
it. `InterfaceReview03` passed the complete flow. `InterfaceReview04` repeated it
after the final brand/form presentation adjustment and also passed; the attached
screenshots come from that final run.

The UI test is `InterfaceReviewTests` in
`native-tests/physical/DeviceStudioTests.swift`; it makes no camera acceptance
claim. Physical-only cases still skip simulators. Existing manual test selectors
were updated for stable script/project identifiers and accessible names; the
older complete native-share/format/capture suites were not rerun for this polish.
Prior physical capture/export evidence remains pinned to the Mission 012 report.
Android, large-text/VoiceOver coverage and external physical playback are not
newly verified by these screenshots.

## Reproduce and install

Use the isolated backend and synthetic accounts described in
`../launch/INTERNAL_TESTING.md`. Do not reset existing media. From `mobile/`,
prepare the same temporary bundle and existing Personal Team variant, then run
`node tools/add_device_ui_tests.js`.

Select a concrete disposable simulator. Run through `tools/local_env.py`:

```sh
python3 tools/local_env.py xcodebuild \
  -workspace ios/Lynxr.xcworkspace -scheme DeviceAcceptance \
  -configuration Release -destination 'id=<review-simulator>' \
  -derivedDataPath .build/visual-device \
  -resultBundlePath .build/InterfaceReview-next.xcresult \
  -hideShellScriptEnvironment ONLY_ACTIVE_ARCH=YES ARCHS=arm64 \
  CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- \
  DEVELOPMENT_TEAM=<your-existing-team> \
  -only-testing:DeviceAcceptanceTests/InterfaceReviewTests/testInterfaceAndExistingAccountFlow test
```

Do not disable simulator signing for Keychain tests. No paid enrollment is
needed. The signed phone app is at
`.build/personal-device/Build/Products/Release-iphoneos/Lynxr.app` and uses the
same installed bundle identity, preserving access to its recordings. Reconnect
and unlock the paired phone, install without uninstalling, then run the interface
case and saved-edit recovery case against the existing disposable account.
Recheck media hashes afterward. No production configuration or paid generator
should be substituted to make the screens look complete.
