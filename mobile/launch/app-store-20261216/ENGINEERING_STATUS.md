# Engineering release status

Feature freeze: f228f37b; current release checkout is this repository on
codex/app-store-release-20261216. No experimental model/benchmark work continues. The requested reference-media
correctness fix is backend-only; see REFERENCE_MEDIA_RECOVERY.md.

- Candidate: io.lynxr.mobile, G2JZAB7Q74, 1.0/build 21. Archive/export/signature
  checks passed; ASC reports Complete / Validated / Ready to Test. Production
  and physical acceptance are tracked
  in REVIEW_RECOVERY_20261217.md. Crash now has TestFlight build 20 separately
  from preserved development build 15. Build 20 compiled generation off.
- App Store v1 uses email/password + recovery only; Google omitted until an
  equivalent privacy-preserving login is available. No Sign in with Apple claim.
- Native deletion uses the existing verified owner RPC and removes only that
  owner's local Studio data after cloud success. No manual-30-day claim in v1.
- Native has no checkout, IAP, automatic renewal or card collection. Web Stripe
  checkout/paid-feature policy remains an unresolved release gate. Temporary complimentary
  Pro quotas use a separately reviewed server grant, expiring after 30 days;
  no subscription/billing record is created. Production approval is pending.
- Incoming Share Extension deferred; native export sharing/Photos remain.
- Optional PostHog is disabled in this release. Feedback is consented and linked
  to the account. Apple platform crash diagnostics/dSYMs are the crash-reporting
  path; no live crash receipt is claimed before a build has users.
- Encryption includes HTTPS/TLS, Keychain and standard AES session storage via
  Expo/OS crypto. No proprietary cryptography. Do not describe it as HTTPS only.
- App privacy: email, account/user ID, submitted feedback/support, scripts/brand
  text/source links; cloud reference-media processing sends sampled frames and
  transcript/derived text to AI providers with explicit consent. Local Studio
  recordings are not automatically uploaded. Privacy manifest updated; no tracking.
- Published privacy URL currently requires the reviewed rollout to match the
  candidate policy. Do not present the unpublished policy as deployed behavior.

User authorized App Store upload and the current recovery/resubmission mission.
Automatic release and US-only availability were verified; untested Mac/Vision
availability was disabled. Production database changes/merges/deployment still
require explicit approval. Neither source tests nor signing establishes physical
acceptance, legal review, content rights or monetization compliance.
