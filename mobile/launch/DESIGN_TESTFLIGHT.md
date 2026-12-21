# Internal TestFlight design preview

Junsa’s white theme and the 44-frame storyboard are implemented as a React Native walkthrough. Open the preview counter to choose a frame, switch palettes or exit to the existing Lynxr app. Arrow navigation pauses timed frames. Reduce Motion disables advance timers and mesh transitions. Restart the process to reopen the walkthrough.

The preview uses local sample data, simulated auth, sample clips, editing controls, notifications and posting. It does not create an account, collect credentials, purchase a subscription, access camera or microphone, or publish media. The clip tour accepts taps. The existing product retains responsibility for sessions, generation, Studio and export. Preview colors are isolated from shared production tokens.

## Build on the organization signing Mac

1. Use a fresh checkout with Node 24, Xcode, CocoaPods, the existing team signing identities and provisioning profiles. Check the next unused 1.0.1 build number in App Store Connect for app 6848457723. Apple rejected the initial 1.0 (24) because the approved 1.0 train is closed. Internal preview Release builds therefore use 1.0.1; general production configuration stays unchanged. Set LYNXR_PREVIEW_BUILD_NUMBER to the confirmed number (24 for this candidate).
2. Load EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY from the approved release environment. Only set EXPO_PUBLIC_CREATOR_QUEUE_RELEASE to reviewed-v1 after confirming the coordinated writer rollout. Keep the existing release checks in app.config.js. No service-role keys.
3. Run `mobile/tools/archive-design-preview.sh` from the repository root. The script generates the iOS project, archives, checks the app identity, and exports for internal TestFlight only to mobile/.build/design-<number>/export. It never uploads. The EAS profile testflight-design provides comparable preview flags for a linked Expo project, but does not enforce Xcode’s internal-only export setting. Prefer the script.
4. Verify the exported signature, profile and version. An authorized upload can use Transporter or `xcodebuild -exportArchive` with the same archive/options and `destination=upload`. Keep `testFlightInternalTestingOnly=true`. Confirm processing and restrict distribution to the intended internal group. Leave App Review selection and automatic release unchanged.

## Reproduce simulator storyboard checks

After generating the preview iOS project, run `node mobile/tools/add_design_ui_tests.js` from the repository root. It adds an isolated `DesignPreviewTests` scheme to generated output, uses Release configuration and selects only the design preview UI test class. Run that scheme on a disposable simulator with the same preview release environment used to build the app. The suite visits all 44 frames, checks navigation from New video to Reference, and exits representative frames to the real signed-out product. Screenshot attachments are labelled SYNTHETIC; they show simulated preview content, not live service or camera evidence.

The generated target does not change app source or install anything on a phone. Keep its generated Xcode project separate from the distribution archive. See [Build 24 verification](BUILD24_VERIFICATION.md) for measured results and remaining release gates.

## Acceptance

Before updating a test phone verify the existing app identity, back up and hash the local Studio media and retain the original install. Stop on an identity conflict. Check the 44 frames on small and large iPhones, increased text size, keyboard avoidance, camera simulation, gallery navigation, Reduce Motion and both themes. Exit to Lynxr and exercise real login, script generation, recording, retake, editing and export with an authorized test account. Confirm original media hashes and account isolation afterward.

The original desktop checks covered TypeScript, unit tests, Expo iOS prebuild and a production-mode Hermes export. Mac integration, native execution, signing, upload and physical acceptance are separate evidence stages documented in the verification record. No acceptance or App Review evidence may be inferred from simulated screens.

Anton 400 is bundled from @expo-google-fonts/anton 0.4.2 under the SIL Open Font License in assets/fonts/OFL-Anton.txt.
