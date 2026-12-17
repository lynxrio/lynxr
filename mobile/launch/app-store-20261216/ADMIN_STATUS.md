# App Store Connect Administrative Status — 2026-12-16

> **Superseded status, December 17:** Apple requested Guideline 2.1 information;
> ASC now displays Rejected. Automatic release remains enabled. Build 20 is in the
> Crash — Release QA internal TestFlight group with Kevin invited. See
> [recovery evidence](REVIEW_RECOVERY_20261217.md) for confirmed blockers and the
> owner-requested stopping checkpoint. The historical submission receipt below
> is retained, not a current claim that there are no blockers.

**Role:** Release Execution & Administrative ASC Preparation
**App:** `6848457723` (`LYNXR LLC`, Team `G2JZAB7Q74`, Bundle `io.lynxr.mobile`, SKU `LYNXR-IOS-001`, Store Version `1.0`)
**Status:** `1.0 Waiting for Review` — **SUBMITTED FOR PUBLIC APP STORE REVIEW** (Submission `eb229677-a78b-4d1c-9522-121d098ea2f1`, Build `20`, `Automatically release this version` enabled)

---

## 1. Build, Signing, Archive & Upload Status (VERIFIED)
- **Signing Identity:** `Apple Distribution: LYNXR LLC (G2JZAB7Q74)` (existing Keychain cert; no new private credential created/exported).
- **Provisioning Profile:** `iOS Team Store Provisioning Profile: io.lynxr.mobile` (`G2JZAB7Q74.io.lynxr.mobile`).
- **Build 18 (`d07a80b0-0e43-476b-a951-5c1dcdceb71d`) Superseded:** Failed Apple validation (`ITMS-90683` missing `NSPhotoLibraryUsageDescription`) and lacked `EXPO_PUBLIC_APP_STORE_RELEASE=1`.
- **Build 20 (`be1f9858-a918-4b1d-b0cb-ef2deabbd560`) Archive & Upload:**
  - Archived `Lynxr20.xcarchive` (`Release`, `generic/platform=iOS`, `LYNXR_RELEASE=1`, `EXPO_PUBLIC_APP_STORE_RELEASE=1`, `ITSAppUsesNonExemptEncryption = false`, production `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` injected at build time).
  - Exported and uploaded (`xcodebuild -exportArchive`, `Upload succeeded`) with zero errors and zero warnings (`errors: []`, `warnings: []`).
  - App Store Connect state: **`VALID`** (`VALID_BINARY`, `usesNonExemptEncryption: false`, `buildAudienceType: APP_STORE_ELIGIBLE`).
  - **Attached to `1.0 Prepare for Submission` and saved** (`Has App Clip: No`, `Included Assets: App Icon`).
- **Physical Device `Crash`:** Untouched (built strictly for `generic/platform=iOS`).

---

## 2. Compliance & Production Verification (VERIFIED)
- **Sign in with Apple (Guideline 4.8):** Verified `mobile/app/sign-in.tsx` hides `Continue with Google` when `EXPO_PUBLIC_APP_STORE_RELEASE === '1'`, leaving email-only sign-in (confirmed in `iPhone 18 Pro` Release simulator build screenshot `lynxr-18pro-signin.png`). Guideline 4.8 does not trigger without third-party SSO options.
- **In-App Account Deletion & Privacy Policy Alignment:** Verified `mobile/app/(creator)/settings.tsx` switches account deletion to immediate `deleteCloudAccount()` (`delete_own_account` RPC) when `EXPO_PUBLIC_APP_STORE_RELEASE === '1'`, matching `https://lynxr.io/privacy/`. Verified read-only against Supabase project `esakjfogplfszievvabi` that `delete_own_account` exists (`prosecdef: true`).

---

## 3. App Store Connect Fields Completed & Saved (VERIFIED)
- **App Information:**
  - Subtitle: `From video link to script`
  - Categories: `Productivity` (Primary) / `Photo & Video` (Secondary)
  - Content Rights: `Yes, this app has the necessary rights to its third-party content`
  - Age Rating: `4+`
- **Pricing and Availability:**
  - Price: **Free (`$0.00`)**
  - Availability: **United States only** (`1 Available / 174 Not Available`)
- **App Privacy (Published):**
  - Privacy Policy URL: `https://lynxr.io/privacy/`
  - Data types declared: `Email Address` and `Other User Content` (App Functionality, Linked to user, Not used for tracking)
- **Version `1.0 Prepare for Submission`:**
  - Promotional Text, Description, and Keywords (`ugc,script,teleprompter,short form,video script,creator studio,reels,tiktok,content,filming`): **Saved**
  - Support URL: `https://lynxr.io/terms/`
  - Marketing URL: `https://lynxr.io/`
  - Copyright: `© 2026 LYNXR LLC`
  - Build: **`20` (`1.0`) attached & saved**
  - App Review Notes: **Saved**
  - Release Option: **`Automatically release this version`** selected & saved (approved by Kevin on 2026-12-17)
  - Submission Status: **`1.0 Waiting for Review`** confirmed in App Store Connect after `Submit for Review` (HTTP `200`, Review Submission ID `eb229677-a78b-4d1c-9522-121d098ea2f1`; *"1 Item Submitted — It can take up to 48 hours to be reviewed"*). Not yet approved or publicly available.
  - Screenshots (`English (U.S.)`):
    - Required `iPhone with Dynamic Island (medium display)`: `5 of 10` (`01-script-beats.png`, `02-creator-studio.png`, `03-clip-editor.png`, `04-mp4-export.png`, `05-brand-library.png`, all `1206x2622`, rendered from authentic signed-in dark-mode `iPhone 18 Pro` Release simulator captures using `AlbertSans` & `IBMPlexMono`)
    - Optional `iPhone with Face ID (medium display)`: `0 of 10` (removed old light-mode `mission016` screenshots so smaller iPhones scale down cleanly from the `Dynamic Island` set)
  - App Review Information (**Persisted & Saved**):
    - `Sign-in required`: checked (`app-review-20261216@lynxr.io` + 40-char password from macOS Keychain `io.lynxr.appstore.review.20261216`; verified live login, seeded `Lynxr Review Demo` brand & `Original review demonstration` script, and `free` allowance `0 / 3`)
    - Contact Information: `Kevin Srun`, `4693531551`, `kevin@lynxr.io`

---

## 4. Remaining Items / Post-Submission Status
- **App Review Status:** **`Waiting for Review`** (Build `20`, Version `1.0`, US-only Free soft launch, automatic release enabled upon Apple's approval).
- **Unresolved Blockers:** None in App Store Connect. Awaiting Apple App Review (`eb229677-a78b-4d1c-9522-121d098ea2f1`); not yet approved or publicly released.
- *(Post-submission engineering hygiene note: remember to avoid deleting `app-review-20261216@lynxr.io` until Apple Review completes.)*
