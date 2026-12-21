# Build 24 integration and distribution evidence

This candidate integrates desktop patch 051edb0 onto expansion foundation b476b0bc999c67bfc9e13c40186412b015ca3e2b. The 44 redesigned frames are an opt-in, in-memory storyboard, with simulated account, camera, editing, billing and publishing controls. They do not demonstrate service completion. Exit opens the existing Lynxr product.

## Source and preservation

Release branch: `codex/ios-redesign-build24`; draft [PR 50](https://github.com/lynxrio/lynxr/pull/50), targeting `codex/expansion-foundation`.

The patch applied cleanly; all 13 initially applied files matched the supplied ZIP. The ZIP was inspected, not overlaid onto newer expansion work. Of 272 pre-existing mobile files, 269 remain byte-identical. The three intentional existing-file changes are app configuration, the root preview switch, and the EAS preview profile. Original authentication, account deletion, camera, teleprompter, recording, Studio, editing, local audio and export sources remain unchanged.

Build 22's checkout remains at b9fb062d44eb32b3747ea90d5e8d930652bd5848. No phone app, Keychain namespace, Studio media, production configuration, public build selection or public review/release setting was changed. Physical acceptance remains pending; source preservation does not establish physical runtime behavior.

## Measured checks

- 151 mobile tests and TypeScript typecheck passed.
- 73 shared/parity regression tests passed.
- 20 isolated local backend tests, database compatibility, and actual local owner/Auth/API registration, recovery and deletion flows passed.
- Existing permission/paired-ablation harness, feedback redaction, worker revision, link/showcase, and five worker contract suites passed. These use synthetic/stubbed cases and do not establish meme quality or live provider availability.
- Native AVFoundation/Studio: 17 passed, one optional fixture skipped, no failures. Includes actual synthetic audio mixing/export, source retention and owner/revision checks.
- iPhone 18 Pro / iOS 27.2 simulator: three Release UI tests passed with no failures. All 44 frames were reached and captured; New video → Reference and representative frames → real signed-out Sign in also passed. These establish preview navigation and rendering, not connected product workflows. iPhone SE (3rd generation) / iOS 27.2: two further Release UI tests passed with extra-extra-extra-large text, covering representative frames, exit and dark/light preview toggles. Synthetic screenshot attachments were retained; representative script/camera/edit layouts were inspected. This is not a full accessibility or physical-device acceptance claim.

The six GitHub checks passed at archive source commit 7561c0b1069b3edd73cd436f50aad1696f0ed29e. All six checks also passed at version-correction archive source 294467c44d5fde6559645de041792dccbf58923b. Native Studio and the five simulator UI executions above preceded that marketing-version-only correction; all 97 archived runtime/shared files remain byte-identical between candidates.

## Superseded signed 1.0 candidate

Xcode 27.2 (27B52), bundle `io.lynxr.mobile`, version `1.0`, build `24`, team `G2JZAB7Q74`. App Store Connect's live inventory showed uploaded build 22 as the highest build before the upload attempt; neither 23 nor 24 was listed.

The archive was generated with signing disabled, then Xcode's App Store Connect export applied the existing Apple Distribution identity and existing managed Store profile. No certificate or credential was created. The exported IPA's deep/strict code signature, team, bundle/version/build, non-debug provisioning, camera/microphone/Photos/Speech usage strings and embedded release bundle were verified. Export uses `testFlightInternalTestingOnly=true` and disables automatic build-number management.

IPA SHA-256: `f8d378193709e1369b6f3bab419f097dde303c1422196600ca2f90606486a3de` (17,900,433 bytes). Archive source: `7561c0b1069b3edd73cd436f50aad1696f0ed29e`. This identifies only the rejected 1.0 candidate. Keep it for audit; use the processed 1.0.1 archive below for this internal release.

Local evidence on the signing Mac: `~/.lynxr-builds/redesign-build24/`, including `Lynxr-1.0-build24.xcarchive`, `export/Lynxr.ipa`, `signed-export-receipt.json`, `archive-source-manifest.json`, `preservation-receipt.json`, regression logs and `StudioTests.xcresult`. Input hashes are in the adjacent `redesign-build24-preflight/` directory. These artifacts contain no exported credentials or copied customer sessions.

## Processed internal TestFlight release: 1.0.1 (24)

The first 1.0 upload failed before acceptance because Xcode's saved account was invalid. The owner reconnected the LYNXR LLC account; Xcode now shows organization Admin access. The authenticated retry reached Apple's package/SPI validation, which rejected 1.0 (24): the approved 1.0 pre-release train is closed and CFBundleShortVersionString must exceed 1.0. Authentication is no longer the blocker.

Only preview Release configuration advances to 1.0.1 (24), the smallest higher version. General production app configuration stays at 1.0. The replacement archive/export passed and Apple accepted the upload. App Store Connect now shows upload Complete and 1.0.1 (24) Testing, with the Internal marker and 90-day expiry. Build ID: 894b0a86-93a9-43d2-8690-298a278fe265. The existing Crash — Release QA and The Admins internal groups have access. No external group was added; no new testers were invited. What to Test was saved with the simulated-preview scope and separate real-product acceptance steps. New evidence is retained separately under `~/.lynxr-builds/redesign-build24-1.0.1/`; the rejected 1.0 artifact and logs remain preserved. Apple also warned that the prebuilt React, ReactNativeDependencies and Hermes frameworks lack matching dSYMs; do not fabricate symbol files or report full third-party symbolication.

The 1.0.1 (24) archive is `Lynxr-1.0.1-build24.xcarchive`, source 294467c44d5fde6559645de041792dccbf58923b. Its signed local export passed deep/strict signature and organization/profile/version checks. Embedded Expo configuration also reports 1.0.1. Lynxr.app and its dSYM have matching UUID 7E56C086-C26A-3461-AACC-C84D50FBA272. Local export SHA-256: `ad6ec0a1c42fe8fbc4d4fe15ab2a0734173340d0bc01277a30e7c863c5dcb6a1` (17,900,528 bytes). Xcode re-exported from that archive for upload; the local-export hash is not asserted as an upload-byte hash. Upload succeeded at 2026-12-21 04:33:22 UTC with internal-only distribution enabled.

Verified [Build 24 in App Store Connect](https://appstoreconnect.apple.com/teams/b2b5548f-2b71-4702-bd6e-1a148fa234a0/apps/6848457723/testflight/ios/894b0a86-93a9-43d2-8690-298a278fe265). The public version remains 1.0 / selected Build 22 / Ready for Distribution; its existing manual-release selection was observed and left unchanged. No public 1.0.1 version record, public App Review submission, production change or main merge was performed. Do not change those settings under this internal-release authorization.

Before a later phone update, verify its installed identity and back up/hash Studio files. Real-device registration/authentication, provider generation, camera/teleprompter, recording, editing, MP4 export and disposable-account deletion remain separate acceptance steps. Full accessibility and physical-device acceptance remain pending. The representative small-screen/enlarged-text/theme simulator checks above do not replace them.
