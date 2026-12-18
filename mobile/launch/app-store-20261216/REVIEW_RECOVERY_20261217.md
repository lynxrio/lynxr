# Guideline 2.1 recovery — 17 December 2026

Status: **not ready to resubmit**. Apple requests information and physical-device
evidence; ASC displays Rejected. Submission: `eb229677-a78b-4d1c-9522-121d098ea2f1`.
Automatic release remains selected in the version page. Do not change it.

## Verified facts

- Build 1.0 (20), `be1f9858-a918-4b1d-b0cb-ef2deabbd560`, is processed and Ready
  to Test. Created internal group `Crash — Release QA`, added only build 20 and
  existing internal user Kevin. Invitation status: Invited. Future-build automatic
  distribution is off; this is independent of automatic App Store release.
- Archive: `/Users/sadius/.gemini/antigravity/brain/6f291352-fb3c-4f69-b060-1b8e10a26d61/scratch/Lynxr20.xcarchive`.
  Export: same scratch directory, `export20_check/Lynxr.ipa`.
- Archive plist: `io.lynxr.mobile`, version 1.0, build 20, iPhone SDK 27.2;
  camera, microphone, Photos read/add permission strings present;
  nonexempt-encryption flag false. Google button absent from release bundle.
- Main Hermes bundle SHA-256:
  `04a2b45956c8a61ef6fcc43bfba83eaed18f4f598eb5165e100632ab12acf114`.
  Disassembly calls `writerReleaseAvailable(backendUrl, false, false)`.
  New reference-to-script generation is therefore disabled in this artifact.
  The store description promises generation. **Build 20 cannot be resubmitted
  unchanged with that promise.** No physical generation pass is claimed.
- Crash is a physical iPhone 14. Device tools report iOS 27.2.1. Apple's security
  release page lists 27.3, released December 14. Requested physical update/check.
- Device inventory observed only `io.lynxr.mobile.dev.mission012` 1.0.3 (15),
  and no TestFlight app or production Lynxr at the time of the check. The owner
  reports build 20 installed; this conflicting evidence must be resolved using
  TestFlight's actual build screen before testing. Never test the development app
  and label that build-20 evidence. No uninstall or development update performed.

## Read-only production audit

Project `esakjfogplfszievvabi` was explicitly selected. No hosted writes.

- `signup_state()`: open true, invite_required false. Native has existing-account
  email sign-in/recovery, no native registration flow. Web registration must be
  demonstrated accurately if retained as the onboarding path.
- `mobile_snapshot()` absent; optional mobile snapshot failure must not be
  represented as completed queue service availability.
- Deployed `delete_own_account()` deletes auth user, but does not explicitly
  purge linked feedback before its FK sets creator_id to null. It also blocks
  every active/trialing/past_due billing row with no cancel_at, including comps.
  Source retention/billing guard fixes are **not deployed**.
- Production entitlement function has no expiring complimentary_pro branch.
  Planned 30-day grant support is **not deployed**.
- Billing ledger aggregate: three active Max entries, two provider=comp and one
  provider=internal. This does not prove 87 paying users or any Stripe charges.
  No customer identifiers or billing credentials were collected.
- Public creator.js SHA-256:
  `102b042f45a2852096e7f2d2acfe51c3f2440a4680f97c14a5404b2b72c736f8`;
  public app.js: `2cc537b108e4e5fa37f9a983ac72fed122df3d9fb0f71f81ef25d1c0ca1d1604`.
  Neither contains the reviewed mergeCreatorRevision path. Public shared/product.js
  is unavailable. Do not enable native concurrent generation by flipping a flag
  while deployed writers still use the old update protocol.
- Published privacy/terms omit native Studio disclosure and differ from candidate
  source. The published terms explicitly say legal review is required before
  payments/public access. Do not claim such review occurred.
- Archive privacy manifest declares email, user ID, support, other user content,
  photos/video, audio, all functionality/linked/not tracking. Prior ASC receipt
  declares only email and other user content. Reconcile store disclosures against
  actual server retention; local recordings alone are not cloud collection.

## Remediation and checks in this checkout

- Candidate number reserved as 1.0 (21); no replacement archive/upload yet.
- Release config now fails if release, production, analytics-off, deferred-share
  or reviewed-generation flags are omitted, or development bundle override used.
  This prevents the silent disabled-generation configuration observed in build 20.
- Corrected stale plan-unavailable evidence anchor; no product behavior change.
- Fresh checks: mobile typecheck passed; mobile tests 132/132; shared/parity
  regressions 73/73; valid release config accepted, each of seven omitted variables
  and development-bundle override refused. These are source/config checks, not
  physical-device or production-generation evidence.
- Docker was unavailable at the initial local-backend check. No hosted testing
  substituted for a disposable local database.

## Stopping checkpoint requested by owner

- Docker was started and all 20 isolated local backend tests passed. The billing
  deletion guard fixture passed nine states. Native owner-folder deletion logic
  compiled and passed its isolated Simulator test; this is not physical QA.
- The preserved reviewer account passed a fresh production password login and
  owner-workspace read. Its authored demo brand/script remain; allowance free,
  used 0, granted 3. No password/token was written into release documents.
- ASC privacy is now published with seven categories: name, email, user ID,
  support, other user content, photos/video and audio. All linked; no advertising
  tracking. Support declares functionality and analysis for product improvement.
  Candidate manifest now matches those additions. No actual recording upload or
  claim of physical acceptance has occurred.
- US is the sole available country. Disabled and saved untested Apple Silicon Mac
  and Apple Vision Pro availability. Automatic App Store release was preserved.
  No IAP products or auto-renewable subscription groups are configured.
- Prepared precise native Studio/feedback disclosures in candidate privacy source;
  public website deployment remains pending. No legal-review claim was made.
- Production function rollback saved; exact migration approval is pending. Do not
  infer approval from elapsed time. Generation writer deployment is separate.
- Candidate source is numbered 21, but **no build-21 archive/upload exists**.
  Build 20 remains Apple's selected artifact. No reply, video attachment, final
  Notes replacement or resubmission was sent. Resume with verified TestFlight
  installation/iOS on Crash, then resolve generation/production/commerce gates.

## Resumed physical QA and replacement preparation

- Owner resumed operations after updating Crash. Device Hub and device tools
  now verify physical iPhone 14 / iOS 27.3, production `io.lynxr.mobile` 1.0 (20)
  and TestFlight 4.4.1 installed alongside development 1.0.3 (15).
- Directly observed production launch reaches the email/password sign-in screen;
  Google and registration controls are absent. Disposable registration/login,
  camera/edit/export/deletion remain pending; no successful test was inferred.
- Stopped Device Hub screen sharing before native iOS Screen Recording because
  Apple documents that screen recording and screen mirroring cannot run together.
  The owner is handling private password entry and terms acceptance for the spare
  test identity. No arbitrary third-party clip was treated as rights-cleared.
- Build 21 archive compiled successfully; signed App Store export succeeded with
  existing LYNXR LLC identity/profile. Strict signature verification passed:
  `G2JZAB7Q74.io.lynxr.mobile`, team G2JZAB7Q74, get-task-allow=false.
- Candidate main bundle SHA-256:
  `0e4d7f3de384fc00ac05fc6001c8f7c5f91e2ccf3a156db5d0bda3e1ca1a4545`.
  Disassembly verifies `writerReleaseAvailable(backendUrl, false, true)`;
  seven privacy types are present. This verifies compilation, not deployed
  generation success or permission for the server rollout.
- Signed IPA SHA-256:
  `fd2d5cbe6b381b7545db82b58f9aa0a12326b62a817a6d7cda47e5ec1762e2c8`.
  Archive/export/signing receipts are under
  `/Users/sadius/.lynxr-builds/20261217/review/`. App Store upload initiated;
  processing/selectability must still be verified. Build 20 remains selected.
- Fresh additional checks passed: eight worker revision tests, stubbed source
  refusal/retry contract checks, consented-feedback redaction check, and web
  source-link/showcase regressions. No inference or meme benchmark was run.
- Read-only deployment baseline: GitHub Pages serves main; current main is
  f02b232a (later changes are articles). Most recent successful worker deployment
  receipt is ce9e4d7d / https://github.com/lynxrio/lynxr/actions/runs/48637037517.
  Frozen source PR 37 at f228f37b remains draft with all reported checks successful;
  no production merge/deployment has been authorized or performed here.

## Remaining gates

1. Verify production TestFlight installation and latest supported iOS on Crash.
2. Review/authorize the concrete production writer/privacy/retention rollout;
   preserve deployment rollback artifacts and avoid customer-data destruction.
3. Resolve the web-paid/iOS entitlement model against 3.1.1 and 3.1.3; no blanket
   exemption because checkout is outside the app. No StoreKit/IAP exists today.
4. Use a rights-authorized reference and disposable account for real generation,
   recording/edit/export/deletion QA. Preserve the existing App Review account.
5. Capture authentic physical-device video, inspect/hash it, then attach it and
   complete all seven answers in both the reply and Notes. No placeholder/video
   assertion may be submitted. Upload/select a replacement if blockers require it.

Owners: Gawin intake/triage; Junsa product/UX; Kevin remediation/implementation.
No benchmark/model work, fine-tuning, simulated review evidence or new MVP scope.

## Owner-reported generation failure and processed replacement

- Owner reports that script generation is not working during build 20 physical
  QA. This is consistent with the independently inspected compiled-off generation
  gate. No successful generation, complete workflow or saved recording has been
  verified. Preserve the spare test account and any captured recording.
- Build 21 upload completed December 17 at 14:31 America/Chicago. App Store
  Connect lists upload processing **Complete** and build 21 under version 1.0:
  `163e6d96-97ff-4fa6-b915-f3562fae3ec9`. No App Review build selection change
  has been made. This is upload/processing evidence, not physical acceptance.
- PR 38 is draft. Its first parity CI run failed because GitHub tests the merge
  result against current main, while prior assessments name the earlier common
  ancestor. All 124 product paths have exact byte-matching prior assessments.
  The current-main assessment carries those reviews forward without changing
  executable input or weakening the parity checker. Other reported CI checks
  passed; the corrected complete CI result remains to be verified.

### Fresh-database CI correction

The current-main assessment check passed in CI. Its later fresh-local-backend
probe then correctly rejected a missing `delete_own_account()` RPC: bootstrap
loaded billing but omitted the feedback/deletion source contracts. Bootstrap now
loads those two checked-in sources, preserving the compatibility probe. No live
schema or signed native executable changed. Fresh local verification passed the
read-only compatibility probe, real local SDK/Auth/RLS/CAS and recovery-email
flows, 20 backend tests, 73 shared/parity tests, 132 mobile tests and typecheck.
The clean-run CI result after this bootstrap correction remains pending.

## Requested reference-media correction

- Backend-only candidate supports missing audio, digital silence and non-speech
  audio through the existing vision/OCR reference path. It uses the full media
  duration and bounded temporal/scene sampling; descriptions identify sampled
  timestamps and AI origin, while OCR and speech remain separate. A reused
  evaluation delivery rule rejects incompatible generated dialogue. Unusable
  analysis is retryable failure, not empty success. No new SQL/native dependency.
- Uploaded build 21 is preserved. Two unchanged-consumer tests verify that its
  existing Library reader, analysis sections and Studio adapter preserve new
  metadata and do not turn visual/OCR text into speech. Camera/editor/export and
  native release configuration were not changed.
- The existing licensed NASA speech fixture was restored with its original
  SHA-256. The real local ASR/media matrix passes dialogue, silent, synthetic
  instrumental, text-overlay and mixed cases. Fourteen new regression tests
  pass, with hosted vision/format/adaptation explicitly stubbed. Full NASA
  transcription retained 130 words, 9 segments and 53.827s media duration. These
  are harness results, never meme/transcription-accuracy benchmark claims.
- Mobile typecheck and 134 tests, 73 shared/parity tests, 20 local backend tests,
  real local Auth/RLS/CAS flows, source/refusal, audio-fetch, prompt-sanitizing,
  delivery-rule, video-limit, retry, campaign and canary regressions passed.
- Local Anthropic configuration is absent, so live hosted vision/OCR/script
  interpretation is still unverified. No production rollout, new grants, charges
  or customer-data backfill occurred. No music-versus-ambience classifier is
  claimed. Live processing and physical QA follow explicit production approval.
- Read-only device preflight finds Crash connected on iOS 27.3. No installation,
  device screen sharing, recording or account deletion was attempted here.

Detailed boundaries and next gate: REFERENCE_MEDIA_RECOVERY.md.
