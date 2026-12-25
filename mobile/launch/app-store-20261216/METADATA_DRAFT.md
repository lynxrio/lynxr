# Lynxr iOS v1.0 — App Store Connect Metadata Draft

> **Policy Guardrails:** No experimental accuracy/virality claims, no automatic social publishing claims (OS share sheet only), no paid IAP claims, and no credentials stored in this file.

## Listing Fields
- **Name:** `Lynxr`
- **Subtitle (30 chars max):** `UGC teleprompter + AI editing` *(29 chars; owner, 2026-12-22. Release only with a build that includes continuous takes. Not yet changed in App Store Connect.)*
- **Primary Category:** `Productivity`
- **Secondary Category:** `Photo & Video`
- **Promotional Text (170 chars max):**
  `Turn short-form video links into structured, brand-tailored scripts, then record with a built-in teleprompter, trim clips, and export MP4s directly on iPhone.`
- **Description:**
  `Lynxr helps creators and UGC teams turn short-form video inspiration into structured, brand-ready scripts and finished videos.

  What you can do in Lynxr:
  - Paste supported TikTok or Instagram video links to extract spoken structure and generate an original script tailored to your brand's voice and product details.
  - Organize brands, review and edit beat-by-beat scripts (Hook, Say, Do, On-Screen Text, CTA), and keep your script library synced.
  - Record takes in Creator Studio with a built-in teleprompter, retake individual beats, trim start/end times, reorder clips, and export a 9:16 MP4 video locally on your device.
  - Save finished videos to Photos or hand off via the iOS share sheet.

  Note: Lynxr does not automatically publish to social platforms and does not guarantee views or virality.`
- **Keywords (100 chars max):**
  `ugc,script,teleprompter,short form,video script,creator studio,reels,tiktok,content,filming` *(90 chars)*
- **Support URL:** `https://lynxr.io/terms/`
- **Marketing URL:** `https://lynxr.io/`
- **Privacy Policy URL:** `https://lynxr.io/privacy/`
- **Copyright:** `© 2026 LYNXR LLC`

---

## Privacy, Age Rating, Encryption & Content Rights Findings (Verify in Live ASC)
- **Pricing & Availability:** Free soft launch. *(US-only availability requires owner confirmation — do not change without approval.)*
- **Encryption (Export Compliance):** Uses standard HTTPS/TLS only (`ITSAppUsesNonExemptEncryption = false` in `app.config.js`). No custom/proprietary encryption.
- **Content Rights:** App processes user-submitted public video links and user-recorded camera clips; confirm standard third-party content-rights declaration in ASC after inspecting live options.
- **Age Rating:** Likely `4+` or `12+` (no gambling, violence, or mature content; user-generated/AI-assisted script text). Complete live ASC questionnaire to confirm.
- **App Privacy (from `mobile/app.json` + `PrivacyInfo.xcprivacy`):**
  - **Email Address** (App Functionality, Linked to User, Not Used for Tracking)
  - **User Content** (Scripts / Brand details / User-recorded local video clips — check whether `User Content` / `Photos or Videos` is selected in ASC Privacy).
  - **Camera / Microphone / Photo Library Add-Only:** Used locally for Creator Studio recording and optional Save to Photos.

---

## App Review Information (Draft Notes — Enter Demo Credentials Directly in ASC Only)
- **Sign-in Required:** Yes (enter dedicated App Review test account email + password directly in ASC; never commit credentials to Git).
- **Review Notes:**
  `Thank you for reviewing Lynxr (v1.0).
  1. Sign in with the provided reviewer test account.
  2. Select or create a brand under Settings / Brands, or open an existing script in Library.
  3. Open Creator Studio on any project to test the teleprompter, camera/microphone recording, clip trimming/reordering, local MP4 export, and iOS share-sheet handoff (Save to Photos / Share).
  4. Account deletion can be initiated in-app under Settings -> Delete account.`
