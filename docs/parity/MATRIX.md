# WEB → MOBILE parity audit

Audit date: 2026-12-12. Web product source: main 963ec689. Native baseline: #20 773bdee8 + #26 1c2309e0. All those native changes are UNMERGED. The original physical app was 1.0.3/build 6. Build 11 was installed in place, launched after developer trust and returned from Google sign-in successfully. The creator P0 revamp is a separate unmerged increment; see docs/revamp/AUDIT.md and its runtime evidence.

## Evidence and limits

[Deployed receipt](deployed-receipt-2026-12-12.json) records SHA-256 equality for deployed /, creator.js, app.js, app.css, home.js, agencyonly and creatorsonly versus main. This establishes deployed source presence, not successful authenticated/backend flows. Current browser observations: landing waitlist and pricing, including free rolling-7-day, Pro rolling/daily limits, Max unavailable, coaching coming soon. No production account was mutated or payment/provider/OAuth flow executed.

Authenticated web behavior below is SOURCE-VERIFIED against that deployed source. Earlier #24 local acceptance is a separate receipt, not a new production test. Native unit/compile evidence and local/simulator/device evidence are reported separately in VERIFICATION.md. Unknown service availability stays unknown.

Legend: **partial** = some behavior implemented; **gap** = missing; **blocked** = external/service prerequisite; **native-only** = justified platform capability. Priority P0 protects identity/ownership; P1 coherent daily use; P2 later or service gated.

## Detailed matrix

| ID / priority | Capability | Deployed web + main | Native baseline | Target / remaining gap | Source evidence |
|---|---|---|---|---|---|
| auth.password P0 | Existing account sign-in | Password, refresh, logout implemented | Password, encrypted device-only session; expiry recovery | Preserve session and owner fences; tests required across account switch | creator.js sbSignIn/refresh; mobile/src/auth-state.ts, session-storage.ts |
| auth.signup P1 | Signup, invitation, waitlist, confirmation | Signup/invite/seat gates, confirmation/resend | Existing-account only | Gap: native onboarding must respect signup_state and confirmation; no bypass | creator.js signup_state, signupError; mobile/app/sign-in.tsx |
| auth.oauth P1 | Google and password recovery | Google enabled in public production Auth settings; existing web authorize/reset form present; shared policy refinements remain unmerged | Implemented system-browser S256 PKCE, strict native callback and shared reset request to existing web form | Exact production native callback approved and saved; user confirmed Google returns to the iPhone app and signs in. User-reported local recovery failure remains unresolved; originals retained. Cloud-table and new-account playback acceptance remain unverified. Apple remains disabled on both. Signup gates remain server enforced. See AUTH.md | shared/auth.js; mobile/src/google-auth.ts; creator.js recover handlers |
| auth.onboarding P1 | Goal, name, verified social profile, tour | ONBOARD_V2_LIVE and profile RPCs | No equivalent stepper | Partial: cloud display-name settings added; goals/verification/tour gap | creator.js renderSetupV2; mobile settings |
| brands.read P0 | Owner's brands | ME.brands in owner creator row | Legacy + separate mobile brand projection | Implemented owner-row reads and cloud brand management; retain legacy mobile data visibly until migration approved | creator_tables.sql; mobile/src/jobs.ts |
| brands.write P1 | Add and edit name/site/description/niche/objective | Web persists ME.brands; website lookup optional | Create only through undeployed mobile_create_brand; no edit | Implemented create/edit through shared validation and owner CAS; website lookup remains a gap | creator.js addBrand, bind; shared/product.js |
| brands.delete P1 | Remove brand and trash scripts | Soft trash associated scripts, keep original library videos | Missing | Gap: matching trash/recovery protocol must precede deletion UI | creator.js trashAdaptations/removeBrand |
| navigation.home P1 | Home, composer, goals, quota, coach | Home is new-script view; server allowance; coach flag OFF | Opens library; separate create route | P0 draft: raised web composer outside the bounded conversation scroller; native library composer retained. Shared generation and goal/posts parity remain gaps | creator.js renderNewScript/renderPaneInner; mobile index/create |
| navigation.library P1 | By brand / all videos / originals, search | Implemented | Grouped library/search implemented | P0 draft: same no-brand default, originals projected from brand-source records without another generation, owner-scoped detail and direct Record actions; empty/error handling retained | creator.js libMode; mobile/src/workspace.ts |
| generation.queue P0 | URL → original / brand adaptation | Creator JSON queue; source checks, worker charging/allowance | Separate mobile_* queue; internal Release deliberately disabled | Unmerged shared creator-v1 request constructor and owner CAS submission now target the web worker document; old mobile pending requests are retained and blocked from crossing queues. Production enablement remains gated on the reviewed all-writer release; model/provider readiness is unverified | creator.js queueAdaptation; pipeline/process_adaptations.py; mobile/backend |
| generation.status P1 | Queued/running/failure/retry/quota | Durable browser outbox, retries, saved drafts, worker statuses | Durable per-owner mobile outbox; legacy cloud read/status; mobile-only retry | Shared-queue durable requests and real queued/status display implemented in the unmerged draft; legacy mobile-only retry remains separate. Production enablement and cloud retry parity remain gaps; no paid inference authorized | creator.js save/mergeUnsent; mobile/src/jobs.ts |
| scripts.read P0 | Cloud scripts and source metadata | Owner creator JSON, edited delivered scripts | Reads same owner row; also optional mobile snapshot | Same cloud row; no foreign-owner fallback; optional RPC outage must not hide web library | creator_tables.sql; mobile/src/library-read.ts |
| scripts.edit P1 | Edit hook, beat say/do/show, CTA, caption | Autosave + pristine original + draft recovery | Cloud script read-only; Studio edits local snapshot only | Implemented explicit cloud Save with shared text/pristine rules and CAS; drafts retain their original revision across reload; recording is disabled while an editor draft is unsaved and existing local snapshots stay immutable; autosave/offline draft/revert remain gaps | creator.js keepPristine/editInput; shared/product.js |
| scripts.trash P1 | Soft delete, restore, empty trash | Implemented in creator JSON | Missing | Gap; never delete native media to mirror web trash | creator.js renderTrash |
| historical P2 | Historical Format Intelligence | #21 draft, offline/private research; no deployed product API | Two disclosed authored examples; #22 private preparation bridge draft | Not production parity. Require authorized service, provenance, licensed evidence, missing-condition UI | #21 477278e8; #22 67d28e62; mobile/formats |
| live-trends P2 | Narrative/music/visual/fusion recommendations | #23 draft prototype only, not main/deployed | Missing | BLOCKED: no stable authenticated serving contract; never fabricate live recommendations | #23 9b653eca; research/trend_intelligence |
| trend-generation P2 | Freshness-aware trend-informed generation | #25 draft on #23, TREND_IN_PROMPT gate | Missing | BLOCKED: 0–24/24–48/48–72h publication windows and disclosed historical fallback must survive API design | #25 0d62494a |
| studio.capture P1 | Camera/mic recording, teleprompter, retake | TP_ENABLED false in web; inactive web capture code is not shipped parity | AVFoundation capture, countdown, scrolling, retakes | P0 draft: direct library/detail/editor recording entry and distinct original-source handoff; native prompter controls rendered in Simulator. Simulator capture is explicitly unavailable; fresh physical capture remains a separate gate | creator.js TP_ENABLED; mobile/modules/lynxr-studio |
| studio.edit P1 | Trim/order/captions/export | No active equivalent native pipeline on web | Native composition/export/in-app preview | Unmerged native editor increment: atomic unsaved-draft recovery, explicit stale-draft retention, clip overview, 0.25s trim controls, source/9:16 framing and manual top overlay alongside bottom captions. Swift tests verify simultaneous rendered panels/glyphs and byte-identical sources. P0 Simulator export/handoff/relaunch acceptance uses synthetic media. Physical acceptance remains separate | mobile/native-tests; #24 acceptance E |
| studio.sync P0 | Recording/cloud boundary | Cloud scripts sync; no native media sync contract | Local owner folders; immutable script snapshots | Explicit local-only label; cloud script edits cannot overwrite existing project/media | StudioStore.swift; studio/model.ts |
| entitlements.read P1 | Free/paid plans, grants, daily/window usage | my_allowance + my_plan, server authoritative | mobile snapshot's free-only allowance; generic free-account text | Implemented same read RPCs with strict runtime validators, paid/daily/window display; no inferred grants or purchase UI | supabase/billing.sql |
| entitlements.purchase P1 | Purchase, billing portal, cancel/refund | billing-checkout Edge Function; actual payment not tested | Missing native commerce | Gap: store policy/release review before purchase UI; entitlement display is independent | creator.js billingCheckout; supabase/functions |
| settings.profile P1 | Account name / preference settings | ME.name and settings | Email + links only | Implemented owner CAS display name; goal/profile settings remain partial | creator.js me-name; mobile settings |
| settings.delete P0 | Account deletion | delete_own_account: immediate, blocks uncancelled paid plan | mobile_request_deletion: manual ≤30-day request | Explicit mismatch retained as gap; no silent destructive behavior change; support path if mobile RPC absent | delete_account.sql; mobile settings |
| settings.analytics P2 | Product analytics consent | No equivalent consent-controlled native SDK requirement | Optional SDK defaults OFF/unconfigured | Native exception, fail closed and account scoped; never leak text, tokens, source URLs or recording paths | mobile/src/analytics |
| social.profiles P1 | Link/verify social handles, post tracking | Profile RPCs, Posts UI; pipeline dependencies | Missing | Gap: same profile/owner contracts needed; handle verification is distinct from OAuth | creator.js renderPosts/profilesRead |
| social.oauth P1 | Connected accounts / insights | INSIGHTS_APP_LIVE true; #24 observed missing insights-connect service (404 locally/earlier service receipt) | Explicitly unavailable | BLOCKED service configuration/approved OAuth apps; do not equate web flag with working provider | creator.js my_insights/insights-connect |
| social.handoff P1 | Share exported MP4 to social apps / Photos | External links do not prove upload | Native OS share sheet + Photos save | Keep native; cancellation/permission denied/export retained; destination success is not publication | mobile/src/publishing.ts; PublishSheet.tsx |
| agency P2 | Invitations, briefs, staff/manager tools | Separate agency portal + role checks; creator campaign briefs | Not implemented | Web-only role surfaces until explicitly scoped; never give creator mobile an agency-table bypass | app.js; creator.js my_roles/my_agency |
| release P0 | Current physical installation | Not applicable | Original build 6 profile expired Dec8 | Original team profile renewed through Dec19; same-identity in-place build 12 now launches; Google sign-in returned to Lynxr. All 25 original Studio files remain unchanged. Old-owner recovery failed and the user accepted leaving it unresolved; do not delete or retry it silently. Consolidated creator/speech build 12 is installed in place; all 26 pre-existing Studio files matched byte-for-byte. Actual camera/transcription acceptance remains pending. | private local diagnostics; no device IDs or recording contents committed |

## Unmerged work inventory

#17 internal native foundation; #20 consolidated native; #21 historical research; #22 simulator/private preparation bridge; #23 Trend V2; #24 web functional fixes/audit; #25 trend-informed worker generation; #26 Apple release preparation. None is relabelled deployed. #24's inline quota failure and failed-card badge fixes are absent from deployed main and should remain a focused web fix.

## Required next release evidence

Publishing durability increment: isolated fixture adapters now support remote-ID
checkpoints and receipt restoration through a private local SQLite journal.
Queue/history, atomic leases, owner/account/digest checks, separate consent and
restart/backoff tests are implemented without changing either client. Web/native
official API capabilities remain disabled; Photos/native sharing is unchanged.
This is not deployed hosted Auth/RLS, real provider authorization, media hosting
or published-content evidence. See `integrations/social/JOURNAL.md`.

Pending-checkout increment (stacked on the deletion guard): service-only owner
reservations serialize first purchases and deletion, with durable uncertainty,
provider-ID reconciliation and default-off checkout activation. Neither client
gains an IAP/subscription feature or entitlement. Existing native account-deletion
and web generic checkout errors remain compatible; operator/support UX and real
sandbox acceptance are release gates. See `docs/release/CHECKOUT_RESERVATIONS.md`.

Known-state deletion follow-up: the existing no-ID account-deletion RPC now blocks
Stripe paused/incomplete/unpaid records as well as past_due, preserving active/
trialing period-end rules and non-Stripe grant behavior. Web/native retain the
same error code and existing billing/support instructions. Exact source migration
is exercised twice in rolled-back local SQL, including owner/feedback retention;
no hosted migration or native binary change. Pending checkout/provider-event races
remain separate. See `docs/release/UNRESOLVED_SUBSCRIPTION_DELETION.md`.

Run shared/web and native tests; exercise real isolated owner RLS/CAS and server entitlement compatibility; render native changed screens on the simulator; verify physical same-team over-install, pre/post Studio hashes, saved session, nonprivate capture/retake/export and external playback. Provider generation, OAuth, billing transactions, private research serving and production schema changes need their own prerequisites and approval.

## Remaining P0 concurrency limit

Native rejects writes against stale creator revisions. Deployed web still performs unversioned full-row upserts and can later overwrite a native edit. Global writer convergence remains a release gate; the new client does not claim otherwise.

## Creator revamp increment

`codex/creator-p0-journey`, based on draft #30, adds web Original Script/composer improvements, shared recording readiness and intent validation, native direct Record actions and meaningful asynchronous states. It also carries the two focused #24 quota/failure-card fixes and a mechanical cache-stamp update. This is unmerged source, not deployed behavior. Detailed inventory and release gates: [revamp audit](../revamp/AUDIT.md), [dependency contracts](../revamp/CONTRACTS.md).


## Unmerged campaign prototype increment (after #34)

| Capability | Web / native shared implementation | Runtime and remaining gate |
|---|---|---|
| Manual email / forwarded brief / text document | Same labelled-field and keyword contracts; quoted spans, SHA-256, missing/conflicting values; explicit field/storage review | Real local web review and backend template save observed. Native Release extraction/hash and web-campaign → template → Studio acceptance passed; actual screenshots retained. PDF/Word/image parsing unavailable. Raw sources are not stored in campaign cloud records. |
| Campaign ownership / template scripts | Existing creator owner row, timestamp CAS, owned brand; eight authored concepts; once-only template ID; immutable native filming snapshot | Local actual SDK/Auth/RLS tests pass, including foreign-owner refusal. Production writes gated on coordinated reviewed release; no database migration or deployment. |
| Gmail | Separate mock OAuth/read-consent/disconnect/deletion contract; both UIs visibly unavailable | No live OAuth, mailbox reads or send capability. Approved server transport, encrypted credential storage, retention/deletion and Google review remain prerequisites. |
| Unified evidence / ranking | Disclosed brief wording matches and permitted measured evidence; authored structures distinct from live data | No feed configured. Publication windows 0–24/24–48/48–72h; exclude future/missing-time and >=72h live records. Inferred/authored/simulated records cannot masquerade as measured evidence. |
| Script → native recording | Owner library templates open existing native Studio, retaining reviewed brief constraints and all original media | Camera remains native. Physical capture and latest safe in-place iPhone install still unverified for the revamp. |

## Unmerged official social contract increment (after #35)

Both UIs consume shared unavailable TikTok inbox/direct-post and Instagram API capabilities; native OS sharing/Photos remains independent. Blocking web roster profile linking is disabled through shared policy, so scripts/recording/export require no bio tracking. Existing optional handle verification and insight grants are not publishing authorization. Server-only fixture adapters exercise owner/scoped OAuth consent, expiry/disconnect, TikTok whole-file byte transfer/status and Instagram professional container/status/explicit publish. No live provider transport, deployment, production credential change or database migration exists. Exact approval/durability/hosting gaps are documented in `integrations/social/README.md`.

## Consolidated native speech increment — draft #37

| Capability | Web / shared boundary | Native implementation and evidence | Remaining gate |
|---|---|---|---|
| Local speech captions | Native execution exception; no cloud recording/transcript sync or database change | User-initiated English on-device recognition, take-bound machine cues, editable timing/text in the durable draft journal, per-take preferences; permission/unavailable/error states retain originals | Actual recognition/model availability and caption accuracy on physical iPhone |
| Speech-gap review | Local editing only; never inferred live trend or verified source evidence | Optional recognized-gap cuts with 0.15s margins, mapped through trims into timed native export; no claim of acoustic silence or mistake detection | Natural-pause/missed-word review, actual realistic two-clip UI acceptance |
| Export timing | Shared release target remains 90% under 30s on agreed devices | Monotonic `processingSeconds` separate from output duration; caption raster allocations reduced | Representative benchmark corpus and hardware, transitions and audio normalization |
| Physical preservation | Original identity remains mandatory | Build 12 Release candidate compiled and verified with exact original bundle, team, profile and Keychain namespace. Fresh 26-file snapshot matched all prior bytes; 3 current manifests idle | After reconnect, repeated preservation checks passed and build 12 installed/launched in place. All 26 pre-existing files byte-identical; signed-in library visibly loaded. Camera/recognizer/export quality still unverified |


Stopping checkpoint: original-team build 12 is installed and launched with all 26 pre-existing files preserved. Owner reports black camera preview; camera acceptance is failed/unresolved. Voice-following prompter is requested and missing. The displayed physical export metadata (31.43s video, 14.25s processing) has not been independently checked for valid camera imagery/audio. Latest source Speech permission hardening and clarified library warning are not installed. The required real NASA simulator measurement is 281.22s processing for 43.33s output; no 90%-under-30s claim is made. Resume with physical preview diagnosis before declaring recording functional.


## MVP feedback increment — December 16, 2026

Unmerged source adds collapsed native feedback in Settings and script detail:
rating/correction/bug/request, separate send/context opt-ins, known app/build and
optional generation/model identifiers only. Web uses the same bounded envelope,
requires send consent, no longer auto-adds email or forwards to a public Sheet.
Existing INSERT-only creator / authorized staff SELECT RLS is reused; native
transport admits bounded feedback POST only. Linked feedback is purged by the
source account-deletion RPC, tested locally; no hosted rollout is implied.
See [release status](../mvp/LAUNCH.md) for remaining production/policy/device gates.

## Reference media without speech — December 17 recovery

Backend-only candidate reuses `source.script` for ASR and `source.shots` for
timestamped, explicitly AI-labelled descriptions and separate vision OCR. Existing
build-21 readers/Studio accept visual-only sources without moving OCR into speech.
Full-duration/distributed/scene-change sampling is bounded; no continuous-motion,
music-classifier or model-quality claim. Cache refresh applies to new requests
only. No SQL migration or native camera/export change for this fix. See
[reference recovery](../../mobile/launch/app-store-20261216/REFERENCE_MEDIA_RECOVERY.md)
for actual media, stubbed-provider distinctions and remaining production/Crash gates.

## Feedback assignment candidate — December 20, 2026

Both web and native intake add General/Billing/Account to the same consented v1
envelope. Authorized staff assignment, related-report links, private notes and
revision-checked updates are web-only role tools; creator mobile has no staff
table access. Platform/priority/category/status filters cover at most200 reports.
Drafts remain in memory across refresh/filter/conflict and clear on account
changes. Metadata exports retain approved rating/context and exclude notes,
assignment, links, prose and search queries. Local DB/API/CAS and actual-handler
fixtures are separate from hosted browser/physical acceptance. No new native
media code or Build22 installation. Release/rollback: ../release/FEEDBACK_WORKFLOW.md.

PR47's narrow deletion guard was separately deployed to production from exact
source5aeca9b7; signature/grants and anonymous REST denial verified. This is not
a deployment of the feedback candidate or checkout reservations. Receipt:
../release/PRODUCTION_DELETION_GUARD_20261220.md.

## Local soundtrack expansion — Build23 source candidate

Native-only optional audio import, measured waveform, saved trim preview, volume
and removal reuse owner-scoped Studio storage and revision checks. Sources remain
local and byte-identical; removal detaches rather than deletes imported bytes.
The native mixer starts the trimmed track at video0 and ends it naturally.
Original audio controls default to the legacy level. Camera/recording code is
unchanged; audio preview stops while recording, picking files, exporting or sharing.
Synthetic AVFoundation tests verify actual rendered tone selection and tail silence.
Full simulator app compilation passed; physical speaker/latency/permission UX and
Crash acceptance remain pending. No Build22 installation or App Store submission.

Audio component states: preview waits for native readiness; import disables
controls; errors retain files and settings; absent soundtrack defaults to original
audio; platform discovery remains unavailable. Foreign project owners are hidden
synchronously, and file URLs resolve only through the owner-scoped native service.

## Internal44-frame design preview — Build24 candidate

Desktop051edb0 is integrated as an opt-in in-memory native walkthrough, not44
production service screens. Simulated registration, camera, editing, billing and
posting do not use Auth, Studio, providers or purchases. Exit restores original
product routes; original authentication/deletion/native media source is unchanged.
Preview palette is isolated from shared product tokens. Foundation b476b0bc audio
and export improvements are retained; Build22 rollback checkout remains untouched.
The build is restricted to internal TestFlight with testFlightInternalTestingOnly.
Apple closed the approved 1.0 train; only this preview Release configuration uses
1.0.1 (24). General production version settings and selected Build22 stay intact.
Current source assessment: assessments/white-design-preview.json. Measured release
evidence and pending gates: [Build 24 verification](../../mobile/launch/BUILD24_VERIFICATION.md).
No public App Review or production change is authorized.
