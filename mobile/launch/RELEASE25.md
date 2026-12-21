# Operation Release 25 — Lynxr 1.0.1

Candidate branch `codex/operation-release-25` continues PR #51 at
`b777f320f29a82b47536038b2f2065e718201c33`. Antigravity's integrated work,
Build 22 and Build 24 are retained. Build 25 was available in the live App Store
Connect upload history on December 21, 2026; 24 was the latest upload. Reserve 26
for necessary remediation. Do not release publicly or apply expansion migrations.

Scope: functional native Auth, resumable creator setup, owner-CAS workspace,
references/library, generation using the existing queue, native camera,
teleprompter, recording, editing, local soundtrack, MP4 export, consented feedback
and account deletion. Production distribution refuses the simulated storyboard.
Social connections, provider reads/sync, background analysis, avatar setup and
voice calibration setup are disabled in distribution. Existing local media and
manual/voice-following Studio controls are preserved. Gmail, publishing, StoreKit,
Discord and live trend integrations remain unavailable. Share Extension remains
excluded as in the prior store configuration; paste a reference link in the app.

Standard `app-store-connect` distribution is required, with
`testFlightInternalTestingOnly=false` and automatic version/build management off.
This preserves eligibility for a later App Review submission; it does not approve
public release. Add only the existing internal QA groups. No external testers,
public submission, public build replacement or public release is authorized.

Read-only production catalog checks confirmed the existing creator JSON columns,
owner SELECT/INSERT/UPDATE/DELETE policies, revision trigger, feedback insert/staff
read policies, RLS, allowance/plan/deletion RPCs and anonymous denial. The deletion
function matches the previously deployed unresolved-subscription guard. No new
provider evidence RPC is required by this binary. Local Auth/RLS/CAS and backend
regressions exercise writes only on the named disposable local stack. Catalog
and deployment-source checks are not a live end-to-end generation claim.

## Physical acceptance — required before public submission

Record device model, iOS, build, tester, date and pass/fail with reproduction steps.

- [ ] Before updating: confirm bundle `io.lynxr.mobile`, team `G2JZAB7Q74` and existing Keychain/App Group identity. Back up and hash every Studio project/media file. Stop on an identity conflict; never uninstall to repair signing.
- [ ] Install 1.0.1 (25) in place through internal TestFlight. Launch cold/offline/online; existing sessions, scripts, recordings and original media remain. Compare backup hashes.
- [ ] No storyboard or sample account/camera appears. Sign in, confirmation-email signup, reset-password return, sign out/relaunch and owner switching work with authorized disposable accounts.
- [ ] Resume each setup step after termination; save/reload name, niches and goals. Connections and calibration are optional unavailable states. New avatar/analysis/calibration cloud writes are absent.
- [ ] Owner isolation and stale cloud edit conflict retain drafts. Offline failures retry without replacing newer data. No social OAuth/evidence request is sent, including on home/foreground.
- [ ] With an authorized reference and account allowance, consent then submit one generation, observe actual completion, reload Library, open script and enter Studio. Missing source and network errors retain clear retry states. No success claim from a queued item alone.
- [ ] Camera preview has real imagery on front/rear camera; permission denial/retry, interruption and microphone audio work. Record, stop and reopen a real take. Inspect actual audio and video.
- [ ] Manual and voice-following prompter, text sizing and safe areas work. Edit/trim/order/text/captions and optional local soundtrack survive relaunch without altering originals.
- [ ] Export a real multi-clip MP4, play the complete file, inspect framing/text/audio/timing, then save/share. Record processing time separately from output duration; no unmeasured performance claim.
- [ ] Feedback requires explicit send/context consent and excludes raw media, transcripts and credentials. Verify analytics remains off.
- [ ] Test account deletion only on a specifically disposable account; unresolved subscriptions block deletion. Confirm local data warning and owner isolation. Never delete the review or customer account.
- [ ] Small/large iPhone, enlarged text, VoiceOver, Reduce Motion, keyboard and back navigation have no blocking layout issue.
- [ ] Review TestFlight crashes and reproduce any blocker. Use Build 26 only if remediation requires a replacement binary.

## Genuine public-submission gates

Physical acceptance above is pending, especially actual camera, speech and exported
media. Production generation must complete on an authorized QA account; catalog
checks cannot establish provider/worker runtime. Verify currently published privacy
policy and App Store privacy answers match the enabled profile/feedback/media
behavior. Resolve the existing entitlement/monetization review position; this
candidate adds no StoreKit purchase path. Provider approvals, Meta callbacks and
expansion migrations do not block this scoped binary while disabled, and must not
be activated as part of this operation. Public submission/release requires explicit
authorization after these gates.

Evidence is retained in `~/.lynxr-builds/release25/`. Consult its final status and
signing/upload receipts; archive creation alone is not an accepted upload.
