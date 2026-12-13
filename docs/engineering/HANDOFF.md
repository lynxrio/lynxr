# Integration handoff

Updated 2026-12-13. This is the engineering state for the isolated integration
branch; [`../../HANDOFF.md`](../../HANDOFF.md) remains the broader product history.

## Branch and composition

- Branch: `kevinsrun-integration-2026-12-13`
- Latest implementation commit: `bac4d82f` (`feat: integrate creator provenance and deletion guard`)
- Parent: `dae6f753` (`Guard iOS release metadata and document deletion gate`), based on PR #36 commit `a7bf29df`.
- The branch intentionally contains the stacked PR chain #26–#36 (PR #26 → #27 → … → #36), plus the local PR #36 release-gate follow-up `dae6f753`. The 527-file / 29,422-insertion comparison against `origin/main` is the accumulated tracked PR-stack work, not uncommitted generation. PRs #23–#25 and #17, #20–#22 are independent and were not pulled in.
- The worktree was clean after `bac4d82f`. No merge or rebase onto `main`, deployment, database application, production configuration change, or store action was performed.
- Compatible work from the main-based continuation was ported surgically rather than cherry-picked: campaign provenance and the account-deletion billing guard were applied to the latest #36 stack. `app.js`, `creator.js`, and `supabase/delete_account.sql` had related code in the stack, so only the relevant functions/predicate were changed; no conflict was resolved by replacing a whole file. The 173 cache-stamped pages in this stack were moved together to `20261213e`, as required by the site-wide stamp checker.

## Implemented and verified

- `agencySendDoc()` includes `campaign_id: campaign.id`; creator copies persist it as `fromAgency.campaignId` beside the brief and format IDs. Legacy snapshots without a campaign ID remain unguessed.
- `delete_own_account()` now blocks only Stripe-backed active/trialing/past-due rows that can still renew or retry. Complimentary rows do not block; past-due rows always block; future cancellation dates and unknown period ends fail closed. Creator-facing refusal text reflects payment/renewal state.
- Added `tools/test_agency_provenance.mjs` and `tools/test_delete_account_guard.py`.
- Passed before commit: `node tools/test_agency_provenance.mjs`; `node --check app.js && node --check creator.js`; `python3 -I tools/test_delete_account_guard.py` (one test covering nine billing states); `node tools/test_link_shape.mjs`; `node tools/test_showcase.mjs`; `npm --prefix mobile test` (103/103); `npm --prefix mobile run typecheck`; `python3 tools/check_stamp.py` and `python3 tools/check_stamp.py --staged` (173 pages at `20261213e`); `git diff --check`.
- `npm ci --prefix mobile` completed from the lockfile. npm reported 5 advisories (1 moderate, 3 high, 1 critical); no dependency audit fix was applied in this scoped change.

## Real-media and device status

- No new public video was downloaded or processed in this milestone, and there is no new rendered MP4 or transcription artifact yet.
- The native Studio exporter is real AVFoundation code (`StudioStore` + `StudioMedia.export`) and assembles multiple selected takes, crops to 1080×1920, and renders manually authored captions. The current UI has camera capture and explicitly synthetic fixtures, but no file-import flow; automatic transcription, speech-aligned captions, and dead-air removal are not implemented. NASA interview clips with published captions are being evaluated for a lawful, no-charge QA path; captions are not a substitute for actually running local transcription.
- `Crash` is connected and `Lynxr` is running (`io.lynxr.mobile.dev.mission012`, v1.0.3 build 11); Xcode's non-interruptive process list also showed camera-related processes. This does not establish that recording/export is inactive. No UI interaction, force-quit, Studio file listing/read, copy/hash, install, or camera action was taken. Keep treating the phone as active until an explicit inactive state is verified. Full Xcode is at `/Applications/Xcode.app/Contents/Developer`; the default `xcode-select` still points at Command Line Tools.
- The checked-in candidate config uses `io.lynxr.mobile`, unlike the installed temporary development bundle ID. No in-place update or signing-team compatibility has been verified. Do not install until the app is inactive, Studio preservation baseline is recorded without reading media contents, and bundle/team/update compatibility is proven.

## Next actions

1. Add a safe local video-import path to the native Studio flow (copy-only into app-protected storage, explicit `imported` provenance, owner/project/shot checks, cancellation and recovery), then test it against the real `StudioStore` and AVFoundation exporter in a disposable simulator.
2. Obtain two separate NASA videos with audio and associated captions from NASA's public media API; document exact source URLs, NASA usage guidance, no-endorsement/employee-likeness limits, hashes and artifact paths. Run local Whisper only on those downloaded clips; do not make a paid or network inference call.
3. Use the actual Studio import/edit/export flow with at least two clips, correct captions manually only after recording what local transcription actually returns, inspect the rendered MP4's duration/dimensions/audio, and visually/audibly review it. Do not call this physical-camera acceptance.
4. Resume `Crash` only when device state confirms no active recording/export. Then inventory only Studio metadata and file hashes, not private media contents; verify app identity and signing before requesting/performing an in-place dev update. No uninstall/reset.
5. Keep database deployment, production auth/settings, social publishing, paid inference, TestFlight/App Store submission, and any unapproved charge closed. Reconcile native deletion fulfillment with the public policy and review Sign in with Apple applicability.
