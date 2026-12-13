# Lynxr iOS Release A — App Store & TestFlight Review Notes

## Scope of Release A (Core Creator App)
- Email/password authentication, brand selection, script creation/editing, Creator Studio teleprompter, camera/mic recording, clip trimming & ordering, local MP4 export, and OS-level share sheet handoff (Instagram/TikTok/Photos).
- **Excluded / Gated**: Official TikTok/Meta OAuth connections (`insights-connect` not yet deployed) and experimental Trend/Meme Intelligence research views.

## App Store Connect & Privacy Checklist
- **Bundle ID**: `io.lynxr.mobile`.
- **Version / build**: Verify against the selected App Store Connect candidate.
  These notes do not identify a release candidate or supply build metadata.
- **Privacy Policy URL**: `https://lynxr.io/privacy/`
- **Support URL**: `https://lynxr.io/terms/` (`hello@lynxr.io`)
- **Account Deletion**: Available in-app under `Settings -> Delete account` (two-step confirmation).
- **Export Compliance**: `ITSAppUsesNonExemptEncryption = false` (standard HTTPS/TLS only).
- **Privacy Manifest**: `mobile/PrivacyInfo.xcprivacy` (`NSPrivacyTracking = false`, `UserDefaults` `CA92.1`, `FileTimestamp` `C617.1`, `SystemBootTime` `35F9.1`).
- **Local Networking**: `NSAllowsLocalNetworking` is stripped when `LYNXR_RELEASE=1`.

## Remaining External Blockers Before TestFlight / App Store
1. Apple Developer organization enrollment & distribution signing certificate / provisioning profile for `io.lynxr.mobile`.
2. App Store Connect app record creation + dedicated App Review demo account credentials.
3. Physical-device capture/retake/export/external-playback verification (`N38–N45`) and `N37` Simulator rerun (`PR24AdditionalTests.swift`).
4. Native account deletion currently creates a manual request (up to 30 days), while the public privacy policy promises immediate self-service deletion. A policy owner must approve the intended behavior and its alignment before public release; do not describe the native request as immediate.
