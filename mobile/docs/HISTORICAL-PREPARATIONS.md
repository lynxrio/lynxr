# Historical preparation → Creator Studio

Private research bridge, additive to the existing internal app. Requires the separate Historical Format Intelligence server and the already approved local Supabase stack. Menu → Prepared Formats appears only when `EXPO_PUBLIC_LOCAL_TEST=1` and Auth is exactly `http://127.0.0.1:54421`.

Users inspect real permitted historical metadata/global annotations, select an owned brand and author every script word, visual direction and proposed timing. The 63 reserved annotation payloads stay excluded. This is not a generated adaptation, source transcript or validated historical winner. No media-processing or commercial serving permission is asserted.

The client can only GET `http://127.0.0.1:8768/api/preparations`, with redirects prohibited. It checks the active owner before requesting, after receiving and after decoding; server identity comes from verified local Supabase Auth. Payload checks reject foreign owners, generation/media permissions, production jobs, wrong versions and malformed scripts. Production builds do not expose this path.

Review/edit, then Continue to Creator Studio. The existing owner-scoped project service creates the project. No creator row, queue, allowance or production record is written. A project already associated with that preparation is reopened with saved edits, takes and exports. Review-screen edits apply before initial creation; existing projects are never overwritten. Original preparation digest and user-authoring provenance stay in the snapshot. There is no native storage/schema reset.

## Verified 2026-12-10

67 mobile unit tests and TypeScript typecheck passed. Xcode Release simulator build passed with unchanged bundle `io.lynxr.mobile.dev.mission012`. `InterfaceReviewTests/testHistoricalPreparationToStudio` passed: existing-account sign-in → actual private preparation → editable script → Studio → recorder/teleprompter controls. No capture was started. Result: `.build/FormatIntelligence04.xcresult` (ignored). Browser and native screenshots remain outside Git.

To repeat, first save a private preparation for the existing documented disposable account. From repository root:

```sh
node mobile/tools/add_device_ui_tests.js
python3 mobile/tools/local_env.py xcodebuild \
  -workspace ios/Lynxr.xcworkspace -scheme DeviceAcceptance -configuration Release \
  -destination 'platform=iOS Simulator,id=YOUR_EXISTING_SIMULATOR_ID' \
  -derivedDataPath .build/format-review \
  -resultBundlePath .build/FormatReview.xcresult \
  CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM= \
  -only-testing:DeviceAcceptanceTests/InterfaceReviewTests/testHistoricalPreparationToStudio test
```

The wrapper switches to `mobile/` and retains local public config only in memory. Never supply production credentials or reset existing account/media storage. This test requires local prerequisites and is deliberately separate from generic CI.

Physical iPhone support is not verified: loopback on the phone points to the phone, not the Mac. An approved authenticated staging service and source-serving clearance are required before widening this bridge. Provider approval, physical media acceptance, public deployment and store submission remain separate gates.
