# Mission 012 acceptance report — 2026-12-01

Decision: **partial physical acceptance; complete acceptance and real generation
remain gated**. Physical Auth/cold recovery and the three-beat camera/retake/
export/in-app-preview cases have passed on the connected iPhone. The source
script is explicitly synthetic; the camera recordings are genuine local takes,
not evidence of AI generation or script quality. Two observed navigation/layout
defects received narrow local fixes. No application features were added, and no
existing PR head, production system, hosted schema or deployment was changed.

## Pinned review scope

| Draft | Base → reviewed head | Integration status |
|---|---|---|
| [Upstream #17 — iOS foundation](https://github.com/lynxrio/lynxr/pull/17) | main `4bf3bd1` → `3070f2e` | Exact main ancestry verified; GitHub MERGEABLE; upstream CI has not executed |
| [Fork #1 — Creator Studio](https://github.com/kevinsrun/lynxr/pull/1) | `3070f2e` → `0e2739d` | Exact stack ancestry verified; MERGEABLE; existing mobile/stamp/secret checks passed |
| [Fork #2 — format integration](https://github.com/kevinsrun/lynxr/pull/2) | `0e2739d` → `c2ac245` | Exact stack ancestry verified; MERGEABLE; existing mobile/stamp/secret checks passed |

This report is on `codex/mission-012-acceptance`, based on `c2ac245`. No merges
were performed. The older local `lynxr-ios-launch` worktree is still at `1943e07`;
do not mistake it for the remote PR head. The pinned aggregate tree is the
review/build input. No tests were run against production or private creator data.

## Evidence classification

| Evidence class | Observed result | Limit |
|---|---|---|
| Physical device inventory | Initial inventory had **0 physical devices**; later one **iPhone14,7 / iOS 27.2.1** appeared, available over USB and paired. Developer Mode, signing, installation and physical execution are verified. | One device/OS only; external Files/Photos playback remains unverified. |
| Signing inventory | **1 valid Apple Development identity**. Founder added the free Personal Team/certificate. Official Apple WWDR G3 intermediate was installed and verified against existing trusted roots; no trust override or private-key export. | Development signing only; no paid enrollment or distribution signing. |
| iPhone-target builds | Full app/extension unsigned Release arm64 compile passed. **Signed paste-only Release build passed** using the existing `LYNXR_PERSONAL_TEAM=1` variant. Profile expires 2026-12-08. | Full incoming sharing is blocked by this Personal Team profile omitting the App Group. |
| Physical installation/launch | CoreDevice **install succeeded** for temporary bundle `io.lynxr.mobile.dev.mission012`; signature/application ID/debug entitlement match its profile. Founder completed profile trust; the signed app/runner launch without Metro. | Development signing and paste-only variant; not full incoming-share acceptance. |
| Physical Auth/cold recovery | `PhysicalAuth04.xcresult`: **1/1 passed**, password sign-in through the app and authenticated library restored after terminate/relaunch. Serial test input is checked before submitting. | The first request around local-network permission grant showed a connection error; a later retry passed. Do not silently count the first attempt as success. |
| Physical camera/retake/export | `PhysicalCamera03.xcresult`: the camera case **passed**. Actual front/rear capture, three beats plus middle-beat retake, font/speed/countdown controls, return to shots, cold reopen, completed export and in-app preview. | The same bundle's account test failed on a separate navigation defect. Long-text scrolling, clear spoken-audio quality and playback outside Lynxr are not established by this case. |
| Independent camera-file inspection | First physical run retained **4 camera MOVs**, all ready with audio; each fully decodes. Durations **7.43–7.70s**, H.264/AAC, nonzero measured audio energy. Studio-only private backup succeeded before rebuilding. | Test-harness wait is four seconds; measured file duration includes UI overhead. Audio energy/track presence does not establish intelligible speech. No footage is committed. |
| Physical account isolation | `PhysicalLifecycle01.xcresult`: account case **passed**, A→B→A; B's library/projects are empty, A's project returns. Explicit intended-account assertions are included. | This is idle account switching, not switching while capture/export is active. |
| Physical edits/background/recovery | `PhysicalEditing03` saved the 0.5–2.5s trim, corrected manual caption and Beat 2→Beat 1→Beat 3 order, then backgrounded real capture. Private manifest contains a ninth ready camera take, 4.5983s, flagged interrupted and not selected. `PhysicalRecovery01`: **PASS**, cold-opened project, verified retained unselected take and saved edits, then completed another export. | The edit/background case itself failed its overly specific expected message: actual UI said "Camera interrupted…reopen recording." Its guard was corrected but the entire case was not rerun against a fresh project. Lock/forced termination and clear speech remain separate checks. |
| Independent physical export inspection | Private Studio-only backup after account switching contains **8 camera takes** and a completed **22.5333s, 1080×1920 H.264/AAC** MP4. Full decode passed; selected-trim sum is 22.53s (within a video frame). All four earlier camera originals have unchanged SHA-256 hashes. | Desktop decoding and in-app preview do not establish external physical playback, speech quality or semantic clip-order correctness. |
| Final physical media preservation/export | Final private Studio-only backup: **9 camera takes**, one interrupted and unselected, **2 completed exports**. All **11 earlier backup media files** retain their hashes. Latest MP4 fully decodes: **16.9667s, 1080×1920, 30fps H.264, mono 48kHz AAC**; selected-trim sum 16.9633s, within one frame. | No footage/app-container contents are committed. External physical playback request is pending founder observation; no external-player pass is claimed. |
| Mobile checks, rerun this pass | TypeScript and **28/28 Node tests passed**. | Transport/session/store logic includes mocks; no camera or provider assertion. |
| Database/worker checks, rerun this pass | **17/17 passed**: 12 local Postgres/injected-worker checks and five offline format-adapter checks. | No hosted parity or paid output established. |
| Actual local HTTP probe, this pass | Password login, own creator-row read, empty cross-account read, both mobile snapshots and probe-session sign-out passed. Exactly two disposable `.invalid` Auth accounts present. Phone Auth/library access through the private LAN also passed. | Local HTTP is explicitly test-only; hosted HTTPS/TLS and production parity are unverified. |
| Native store/export tests, rerun this pass | **4/4 passed**, `Mission012Native.xcresult`; owner/CAS/path/storage, missing/damaged/interrupted recovery, retake/trim/order/restart/export and cancellation checks. | Input media are existing synthetic colors/tones. No new fixtures created. |
| Independent inspection of this pass's native MP4 | Full decode; **6.00s, 1080×1920, 30fps, H.264/AAC**. Blue/880Hz → red/440Hz → green/660Hz; caption pixels present. | Decoding is not external iPhone playback. |
| Earlier simulator UI results, retained and checked | Four foundation Auth/share/session/account tests, one Studio workflow test and one format-to-Studio test: **6/6 passed**. Relevant native sources are unchanged. | Not rerun as physical tests. Format UI used matching PR A native binary plus PR B Metro JS. |
| Earlier standalone simulator result | Release app installed/launched with Metro stopped and local session/library restored. | Simulator only. |
| Earlier external-player result | Synthetic native MP4 played to the end in a browser HTML video player. | Not a physical phone, real camera footage or Photos/Files acceptance. |
| Repository checks, rerun this pass | **30/30** offline scripts; mobile Python lint; stamp **153 pages**, `20261129x`; whitespace checks passed. | No public deployment or provider contract assertion. |
| Existing local media preservation, this pass | SHA-256 comparison: **17 existing media files**, **0 deleted**, **0 changed**. | Manifest/source content was not published. Unit tests use separate temporary projects. |

Host: Xcode 27.2; iOS 27.2 simulator. Logs/builds/xcresults are ignored local
artifacts. The new iPhone compile is at `mobile/.build/device/Build/Products/Release-iphoneos/Lynxr.app`.
Original build output was moved under the existing ignored `.build/` directory
after completion; existing app media were neither moved nor uninstalled.

### Physical run ledger

| Ignored result bundle | Outcome |
|---|---|
| `PhysicalAuth01`, `PhysicalAuth02` | Failed test input/button interaction; not evidence of a successful sign-in. |
| `PhysicalAuth03` | Correct serial input and enabled/hittable button; keyboard submit reached a local-network permission grant, then showed a connection error. |
| `PhysicalAuth04` | **PASS:** actual password Auth and cold session recovery. |
| `PhysicalCamera01` | Failed ambiguous permission-button query in the harness, before capture. |
| `PhysicalCamera02` | Four genuine takes saved; **FAIL:** recorder exit unreachable. |
| `PhysicalCamera03` | Camera/retake/reopen/export/preview case **PASS** after layout fix; account case **FAIL** on Projects back navigation. Overall run failed. |
| `PhysicalLifecycle01` | Idle A→B→A isolation case **PASS** after route fix; edit case **FAIL** at harness field clearing before saved edits. Overall run failed. |
| `PhysicalEditing02` | Numeric edits worked; **FAIL:** the harness selected only a caption word rather than its assumed whole-field selection. No saved edits from this failed attempt. |
| `PhysicalEditing03` | Saved trim/caption/order, actual background interruption, retained take confirmed privately; **FAIL:** expected a different transient status message. No new export in this run. |
| `PhysicalRecovery01` | **PASS:** retained interrupted take is unselected; saved order/trim/caption verified after cold launch; a new completed export is required, rather than accepting the earlier MP4. |

These are selected per-case results, not a claim of a single clean four-case
suite. Public documentation contains only aggregates and reproducible source;
private camera frames, device identifiers, provisioning output and app containers
are excluded from Git.

## Review findings and acceptance gates

Severity here includes acceptance blockers, not only security defects.

- **High — physical acceptance incomplete.** Auth/cold recovery and actual
  camera/retake/export/in-app-preview cases now pass. Incoming share, long-text
  prompter movement, clear speech, lock/forced-termination scenarios and external iPhone
  playback still require their own evidence. Do not pass them using fixture imports.
- **High, fixed locally — recorder exit unreachable.** `PhysicalCamera02`
  recorded/saved all four takes but could not reach "Back to shots": the fixed
  overlay overflowed the viewport. Recorder controls now scroll and the prompter
  has a bounded height. `PhysicalCamera03` passed the full camera/export case
  with this fix. Originals were backed up privately before the rebuild.
- **Medium, fixed locally — project back navigation.** After
  Studio → Projects, `router.back()` returned to script detail despite the
  "Back to library" label, blocking the account test. Projects now explicitly
  replaces the route with `/`; the `PhysicalLifecycle01` account case passed
  with this correction.
- **High — provider cost is not currently hard-bounded.** One claimed job is not
  one paid request. `pipeline/process_adaptations.py:122` defaults SDK retries to
  five, and `:3402` permits a second adaptation request for a thin result. The
  opt-in mobile runner has no cumulative currency/request/token ceiling. Add and
  verify a validation-run-only spend fence before requesting execution approval;
  do not change production prompts or silently activate the worker.
- **High — client/backend version coupling.** `mobile/src/library.tsx:16` uses
  `Promise.all` for the legacy read and `mobile_snapshot`; missing/denied mobile
  RPC rejects the entire refresh. This is a concrete compatibility gate for any
  backend lacking the new migration, rather than proof that the old library is
  independently available there. The prepared local stack has the RPC and passes.
  Keep testing on that stack. Before an approved hosted test, verify the matching
  schema/RLS; if supporting old schemas is required, review a narrow compatibility
  fix without masking authorization or network errors.
- **Medium — thin-result disclosure is lost.** The existing generator may retain
  a nonempty but still-thin second result and annotate `a['thin']`
  (`pipeline/process_adaptations.py:3423`). `mobile/backend/mobile_worker.py:112`
  returns only adaptation/format/source, so the mobile result drops that warning.
  Before claiming generated-script acceptance, preserve a safe quality warning or
  explicitly reject that result in the mobile adapter. This report does not
  modify the shared production behavior. Human review remains necessary.
- **Medium — active account/lifecycle coverage gap.** Physical idle A→B→A now
  passes for scripts/projects and retains original files. Existing simulator UI tests verify
  script/inbox A→B→A isolation, while native tests verify project-owner fences.
  Neither proves account switching during real recording/export on a locked or
  interrupted phone. Include it in physical testing; retained old-owner media
  must remain inaccessible to the new owner and recoverable after returning.
- **Low — bounded duplication.** Legacy read-only and mobile transports retain
  some repeated Auth policy code; keep it frozen during acceptance. Share targets
  necessarily compile copied `SharedInbox.swift` and `LinkParser.swift`, but they
  derive from single authored sources. Fresh generated copies match, and the new
  project has exactly two native targets with no duplicate target names. All
  eight relevant authored Swift files match the tested PR A versions. The format
  adapters share one JSON catalog and reuse existing generator constraints; no
  second creator JSON writer or research application copy was found.

The reviewed native store uses owner-derived UUID paths, immutable script
snapshots, compare-and-swap revisions and atomic manifests. Retakes/archive and
failed exports retain files. The server queue derives owners from Auth, separates
client/worker grants, serializes allowances across callers and fences results
with lease tokens. The current tests pass these boundaries; they do not amount
to a proof against every OS interruption or future code change.

## Upstream workflow gate

At PR #17 head `3070f2e`, all three upstream workflows remain `action_required`:
[mobile](https://github.com/lynxrio/lynxr/actions/runs/46686533658),
[stamp](https://github.com/lynxrio/lynxr/actions/runs/46686533864),
[secret scan](https://github.com/lynxrio/lynxr/actions/runs/46686533643).
The mobile run and check suite report **zero jobs/check runs**; pending deployment
approvals are empty, and no run log is available. This is not an executed test
failure. Reading the fork-approval policy returns **HTTP 403**, so the exact
repository/organization approval setting cannot be confirmed with current access.
Fork approval is the likely explanation, explicitly an inference.

A maintainer with write access must inspect PR #17's changed files/workflows and
the run's Awaiting approval panel, then approve only if satisfied. If no approval
button exists, inspect repository/organization Actions policies and access for
this fork. Use [GitHub's documented process](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/approve-runs-from-forks).
No approval, permission change, rerun, `pull_request_target` workaround or token
escalation was performed. Existing fork runs actually executed and passed; they
are supplementary evidence and do not replace this upstream gate.

## Prepared isolated integration environment

The existing `lynxr-ios-local` Docker stack is healthy. API `127.0.0.1:54421`,
Postgres `54422`; project/config is `mobile/backend/supabase/config.jsonc`, CLI
pinned to 3.4.0. Checked-in schema bootstrap targets only the exact named local
container and refuses reinitialization. Automatic migration/seed application is
disabled. No hosted project was linked or provisioned, and no production data was
copied. The inspected current Supabase changelog has no relevant new JS/local
contract break; its CLI config-format update matches this checked-in JSONC.

Synthetic local users A/B and the optional disposable brand are ready. Test
credentials are intentionally public fixtures in the seed, not production
credentials. The local HTTP probe held public keys/tokens in memory and revoked
only its newly created sessions. No private credential or token was persisted.
The injected test processor was stopped during database tests to avoid stealing
test jobs; it is safe to restart for manual local queue testing. It is not real
extraction or generation. [Local setup](../INTERNAL_TESTING.md).

The actual provider runner currently requires an explicitly approved **HTTPS**
nonproduction origin. The local HTTP stack is not a substitute for that gate.
Do not expose it through a public tunnel or bypass the origin guard. If a hosted
project is desired later, founders must approve its identity, schema/RLS review
and cost separately; this mission performs no hosted deployment.

## Physical acceptance protocol — partially verified

Use [free-account installation](../INTERNAL_TESTING.md). The connected phone is paired. Founder: enable Developer Mode in Settings →
Privacy & Security, restart and confirm Turn On, reconnect/unlock, and add the free Apple Account
in Xcode Settings → Accounts. Do not send credentials. Set an agreed temporary
`.dev` bundle ID before prebuild in this isolated worktree; automatic signing
must use the same Personal Team for app and Share Extension, with matching App
Group. Preserve the eventual organization bundle ID. Do not uninstall any app
containing recoverable footage or change its identity expecting data migration.

Apple documents Personal Team testing with seven-day reprovisioning. Its current
capability table lists App Groups for free Apple developers; this account's two
actual provisioning attempts produced profiles without the required group.
A paste-only fallback does not pass native share
acceptance. [Account limits](https://developer.apple.com/help/account/basics/about-your-developer-account),
[capability matrix](https://developer.apple.com/help/account/reference/supported-capabilities-ios).

| Step | This pass | Remaining action/evidence |
|---|---|---|
| 1 — install/Auth | **PASS:** free signing, install, password sign-in, cold recovery and idle A→B→A library/project isolation. | Account switching while capture/export is active; physical share isolation remains blocked. |
| 2 — native share | **BLOCKED:** this Personal Team profile lacks the group; installed variant is paste-only. | Test full signed extension, real host URLs, cancel, signed-out intake and duplicates after legitimate matching capabilities are available. No automatic submission/charge. |
| 3 — permissions/prompter | **PARTIAL:** camera/mic grants, front/rear preview, recording overlay and font/speed/countdown-off controls worked. Recorder-exit overflow fixed and retested. | Deny/recover permissions, long-text movement, pause/manual scroll, countdown cancellation and readability need their own physical checks. |
| 4 — three real clips | **PASS for capture:** three beats plus retake, repeated once after fix; eight genuine camera files retained. First four fully decode with nonzero audio. | Listen to spoken-number/movement takes for intelligibility; track presence alone is insufficient. Recorded test durations are measured, not assumed from UI wait. |
| 5 — retake/edit | **PASS for bounded workflow:** retake, 0.5–2.5s trim, manual caption correction, reordered beats and cold recovery verified. Originals retained. | Human assessment of spoken-word/caption accuracy and semantic sequence remains necessary. |
| 6 — interruptions | **PARTIAL:** actual Home/background event stopped recording; ready interrupted file retained and unselected; cold-open recovery/export case passed. | The original end-to-end edit case failed on a status-message expectation. Lock/forced termination and missing/damaged physical files remain unexecuted; native synthetic checks cover only their simulated conditions. |
| 7 — export | **PARTIAL:** real-camera and edited exports completed; in-app preview and independent full desktop decoding passed. Outputs 22.5333s and 16.9667s match their selected trims within one frame. | Physical cancel/retry and external Files playback, upright picture, audible sound and captions/order to the end. Keep artifacts local; do not upload test footage. |
| 8 — account/storage | **PARTIAL:** idle A→B→A project fencing passed; earlier physical original hashes unchanged. | Active capture/export switching, real storage pressure, large text and VoiceOver. Do not delete the only recoverable copy to test low space. |

Capture actual observations/pass/fail, errors, source/take selection and private
artifact locations per row. Do not fabricate evidence for blocked rows or commit
real test footage. Local recording permission does not itself authorize sending
that footage to an AI provider.

## Smallest genuine extraction/generation test — NOT APPROVED/EXECUTED

Use **one founder-owned or explicitly creator-authorized 10–20s Reel**, clear
speech, a simple three-beat structure and no uncleared third-party music/persons.
Permission must cover permitted retrieval, local transcription, frame extraction,
Anthropic processing and the intended script use. A public URL alone is not that
permission. No qualifying URL/permission reference has been supplied. An authorized
original-file alternative would require a separately reviewed ingestion path;
the current queue accepts supported platform URLs, so do not pretend it already
accepts files or use synthetic media as the real-source result.

Use one synthetic account and brand in an approved nonproduction environment,
one idempotent queue request, one explicitly started worker pass and no broad
polling. Reuse the existing extraction/format/adaptation functions and unchanged
prompts. Disable source reuse, Apify fallback and preview/cover uploads as the
mobile adapter already does. No creator JSON graft, source-library upsert, real
allowance, research ranking, hook scorer or extra format-demo provider call.

Expected paid path: shot analysis (Haiku 4.5), tags (Opus 5), format extraction
(Opus 5), adaptation (Opus 5), plus at most one thin-script re-ask. Transcription
is local Whisper, not a paid transcription API. No prediction/performance claim
follows from one successful result.

**Proposed approval envelope: US$5 total for this one job, not yet authorized.**
Before seeking execution approval, a test-only client fence must enforce at most
five Messages attempts, zero SDK retries, fixed allowed models, at most 50,000
billable input tokens and 16,000 output tokens per request, no premium mode/tools
or extra provider, and reservation of the worst-case charge before dispatch.
Count/bound all text, image, schema and cache-write tokens, including the possible
re-ask; if the input bound cannot be established, do not send. Reserve ambiguous
failed/time-out requests at their full amount; no blind replay. This fence does
not yet exist in the committed runner, which is why the paid run remains blocked.

The published Opus 5 rates are $5/M input, $25/M output and up to $10/M for
one-hour cache writes; Haiku 4.5 is cheaper. Conservatively charging **every**
request at $10/M input and $25/M output gives
`5 × (50,000 × 10 + 16,000 × 25) / 1,000,000 = $4.50`, leaving $0.50 buffer.
This is a conditional test envelope, not a measured bill or the existing runner's
cost guarantee. Verify current pricing/model access and every modifier again at
execution. [Official pricing](https://platform.claude.com/docs/en/about-claude/pricing).
Do not make even preflight provider calls until approval covers them.

After source, environment and spend controls are concrete, obtain explicit
approval naming those inputs and the ceiling. Then record actual extraction,
queue states/lease, one reservation/charge or failure refund, request replay,
script fields, thin/claim checks, provider usage/cost, session recovery and mobile
library/Studio handoff. Compare to the source by human review; a usable script is
not proof of quality or virality. Abort if permission, bounds or isolation fail.

## Next actions and readiness

1. Developer Mode, free development signing, profile trust and physical launch
   are confirmed. Auth/cold recovery, camera/retake/export/in-app preview and
   idle account isolation have passed, as has saved-edit/interrupted-take recovery
   followed by another export. Finish the remaining physical protocol
   rows without erasing original recordings. **Device acceptance: partial;
   incoming share, external playback and unexecuted interruption/UX rows remain gated.**
2. Maintainer investigates/approves PR #17 workflows through the normal control.
   No inferred approval from fork CI. **Upstream CI: blocked before execution.**
3. Obtain the permitted source and approved nonproduction origin; review the
   cost fence and thin-result handling, then request the explicit one-job budget
   approval. **Provider acceptance: blocked, zero real provider calls.**
4. Keep all three drafts unmerged. Local, simulator and bounded physical evidence support review, not
   full acceptance, production rollout or public release. No new feature work,
   paid Apple enrollment, TestFlight or store submission is needed for this phase.

## Device continuation evidence

- Temporary development bundle, extension and matching App Group were prepared
  without changing the eventual organization identifier. Full-profile signing
  failed twice: both automatically generated Personal Team profiles have an empty
  App Group list, including after explicit capability metadata was added. This
  is the observed profile limitation, not a claim that every free account lacks
  App Group support. No paid membership was purchased as a workaround.
- The documented existing paste-only flag generated a separate signed app with
  no App Group entitlement. Prior generated projects were retained under ignored
  `.build/ios-before-personal-team` and `.build/ios-app-group-attempt`. App/Share
  Extension source remains intact. Current native share acceptance is blocked.
- `codesign --verify --deep --strict` passed. CoreDevice installation succeeded.
  The initial profile-trust denial was resolved by the founder on the device;
  the signed app and test runner subsequently launched. No security bypass was attempted.
- Signed app: `mobile/.build/personal-device/Build/Products/Release-iphoneos/Lynxr.app`.
  Physical test build log: `/tmp/lynxr-012-physical-test-build.log`. The physical
  suite now includes Auth, camera, idle account isolation and edit/background
  cases. See per-case results above; do not combine selected passing cases into
  a claim that a failed multi-case run passed. Potentially private screenshots
  and footage remain only in ignored local artifacts.
- Auth run evidence: ignored `.build/PhysicalAuth01.xcresult` and
  `.build/PhysicalAuth02.xcresult`. Serial email entry and masked password-length
  assertions passed in run 02, followed by a button-hittability failure. The
  `.build/PhysicalAuth03.xcresult` reached the permission grant and then a
  connection error; its button was enabled/hittable. The subsequent
  `.build/PhysicalAuth04.xcresult` passed through the shipping keyboard-submit
  path, including cold recovery. No token injection, synthetic session bypass or production request is
  used. Keep device IDs, screen recordings and local configuration out of Git.
- Apple source for intermediate repair: [Apple PKI](https://www.apple.com/certificateauthority/),
  [WWDR guidance](https://developer.apple.com/support/expiration/). Only the
  genuine G3 intermediate was added; no new root trust, custom trust exception,
  certificate deletion/revocation or exported private key.
