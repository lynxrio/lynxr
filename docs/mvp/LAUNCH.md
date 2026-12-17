# MVP release candidate — December 16, 2026

Ship scope: Script → Record → Edit → Export. Keep existing capture, prompter,
recordings, local owner folders and clean captions-off export. Optional feedback
and existing consent-controlled funnel instrumentation support iteration. No new
Gmail, trend feed, official publishing or experimental multimodal model rollout.
The actual build-15 owner acceptance remains the functional baseline; build 16
visual evidence remains separately scoped. No physical installation is authorized
or performed by this source increment.

## This increment

- Native stage labels follow Record / Edit / Export; optional feedback is collapsed.
- Explicit rating/correction/bug/request forms. Context opt-in is off by default;
  app/build/stage/generation/model identifiers are strictly allowlisted. Unknown
  model versions remain unavailable. No automatic script/media/URL/session payload.
- Web feedback no longer mirrors messages to a public Sheet or auto-adds email.
- Existing owner-write/staff-read backend reused; linked feedback purge is added
  to the account-deletion transaction. This SQL must be deliberately rolled out;
  it is not deployed by checking it in. Existing legacy detached rows need review.
  Privacy source now describes frame processing, account-linked feedback, separate
  context consent and separate evaluation/training permission; publish it only with
  the matching code and deletion operation. No published-policy change is implied.
- [Feedback owners and workflow](FEEDBACK_REVIEW.md); [modality audit](PIPELINE_AUDIT.md); [50–100 clip benchmark protocol](MEME_BENCHMARK.md).

## Submission gates, in order

1. Original organization distribution signing, correct app identity and reviewer
   access. A Personal Team development archive is not submission-ready signing.
2. Rehearse real deletion fulfillment, subscription guard and privacy-policy alignment.
   The current native manual-request path is not established as compliant simply
   because its button works. `privacy/index.html` still promises instant self-service
   deletion while native Settings promises manual fulfillment within 30 days; Junsa
   and Kevin must resolve the release behavior and disclosures together. Apple's [account-deletion guidance](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/)
   requires an in-app deletion option and limits support-only barriers. Resolve
   this existing product/operations discrepancy before claiming submission readiness.
3. Verify coordinated web/native/worker production revision and generation contracts;
   retain the writer-release gate until the actual production rollout is tested.
   Local tests do not prove hosted compatibility. Feedback table/RLS/staff-read
   permissions and deletion purge must be verified on the intended deployment.
4. Align published privacy disclosures/retention/support access with feedback,
   optional analytics and explicit AI-provider consent. See Apple's
   [review guidelines](https://developer.apple.com/app-store/review/guidelines/)
   and [review-access requirements](https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review/).
   Google primary login / equivalent-login policy and billing remain existing gates.
5. Same-identity physical acceptance with pre/post media hashes: camera/audio,
   record/retake/prompter/playback/import/export, account isolation, permission and
   interruption recovery, software keyboard. Preserve backups; never uninstall.

These are real release blockers, not reasons to enable speculative features.
Model experiments, complete ablation scores and trend expansion are **not** MVP
submission gates. No production migration, merge, deployment or App Review upload
is performed. Reviewer credentials and signing secrets stay out of the repository.
