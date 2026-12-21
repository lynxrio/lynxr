# Internal TestFlight design preview

Junsa’s white theme and the 44-frame storyboard are implemented as a React Native walkthrough. Open the preview counter to choose a frame, switch palettes or exit to the existing Lynxr app. Arrow navigation pauses timed frames. Reduce Motion disables advance timers and mesh transitions. Restart the process to reopen the walkthrough.

The preview uses local sample data, simulated auth, sample clips, editing controls, notifications and posting. It does not create an account, collect credentials, purchase a subscription, access camera or microphone, or publish media. The clip tour accepts taps. The existing product retains responsibility for sessions, generation, Studio and export. Preview colors are isolated from shared production tokens.

## Build on the organization signing Mac

1. Use a fresh checkout with Node 24, Xcode, CocoaPods, the existing team signing identities and provisioning profiles. Check the next unused 1.0 build number in App Store Connect for app 6848457723. Local verification used 24 provisionally. Set LYNXR_PREVIEW_BUILD_NUMBER to the confirmed number.
2. Load EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY from the approved release environment. Only set EXPO_PUBLIC_CREATOR_QUEUE_RELEASE to reviewed-v1 after confirming the coordinated writer rollout. Keep the existing release checks in app.config.js. No service-role keys.
3. Run `mobile/tools/archive-design-preview.sh` from the repository root. The script generates the iOS project, archives, checks the app identity, and exports for internal TestFlight only to mobile/.build/design-<number>/export. It never uploads. The EAS profile testflight-design provides comparable preview flags for a linked Expo project, but does not enforce Xcode’s internal-only export setting. Prefer the script.
4. Verify the exported signature, profile and version, then use Transporter for a separately authorized upload. Confirm processing and restrict distribution to the intended internal group. Leave App Review selection and automatic release unchanged.

## Acceptance

Before updating a test phone verify the existing app identity, back up and hash the local Studio media and retain the original install. Stop on an identity conflict. Check the 44 frames on small and large iPhones, increased text size, keyboard avoidance, camera simulation, gallery navigation, Reduce Motion and both themes. Exit to Lynxr and exercise real login, script generation, recording, retake, editing and export with an authorized test account. Confirm original media hashes and account isolation afterward.

Local Linux checks cover TypeScript, unit tests, Expo iOS prebuild and a production-mode Hermes export. Signing, a physical run and TestFlight processing require separate evidence. No acceptance or App Review evidence may be inferred from simulated screens.

Anton 400 is bundled from @expo-google-fonts/anton 0.4.2 under the SIL Open Font License in assets/fonts/OFL-Anton.txt.
