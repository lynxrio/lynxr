# WEB → MOBILE parity audit

Audit date: 2026-12-12. Web product source: main 963ec689. Native baseline: #20 773bdee8 + #26 1c2309e0. All those native changes are UNMERGED. The original physical app was 1.0.3/build 6. Final build 9 was installed in place and launched after developer trust; final verification is tracked in VERIFICATION.md.

## Evidence and limits

[Deployed receipt](deployed-receipt-2026-12-12.json) records SHA-256 equality for deployed /, creator.js, app.js, app.css, home.js, agencyonly and creatorsonly versus main. This establishes deployed source presence, not successful authenticated/backend flows. Current browser observations: landing waitlist and pricing, including free rolling-7-day, Pro rolling/daily limits, Max unavailable, coaching coming soon. No production account was mutated or payment/provider/OAuth flow executed.

Authenticated web behavior below is SOURCE-VERIFIED against that deployed source. Earlier #24 local acceptance is a separate receipt, not a new production test. Native unit/compile evidence and local/simulator/device evidence are reported separately in VERIFICATION.md. Unknown service availability stays unknown.

Legend: **partial** = some behavior implemented; **gap** = missing; **blocked** = external/service prerequisite; **native-only** = justified platform capability. Priority P0 protects identity/ownership; P1 coherent daily use; P2 later or service gated.

## Detailed matrix

| ID / priority | Capability | Deployed web + main | Native baseline | Target / remaining gap | Source evidence |
|---|---|---|---|---|---|
| auth.password P0 | Existing account sign-in | Password, refresh, logout implemented | Password, encrypted device-only session; expiry recovery | Preserve session and owner fences; tests required across account switch | creator.js sbSignIn/refresh; mobile/src/auth-state.ts, session-storage.ts |
| auth.signup P1 | Signup, invitation, waitlist, confirmation | Signup/invite/seat gates, confirmation/resend | Existing-account only | Gap: native onboarding must respect signup_state and confirmation; no bypass | creator.js signup_state, signupError; mobile/app/sign-in.tsx |
| auth.oauth P1 | Google/Apple and password recovery | authorize/provider and recover/user paths present; provider readiness not production-tested | Missing native callback and recovery UI | Gap: reviewed deep links, nonce/PKCE, same account required | creator.js OAUTH_FLAG and recover handlers |
| auth.onboarding P1 | Goal, name, verified social profile, tour | ONBOARD_V2_LIVE and profile RPCs | No equivalent stepper | Partial: cloud display-name settings added; goals/verification/tour gap | creator.js renderSetupV2; mobile settings |
| brands.read P0 | Owner's brands | ME.brands in owner creator row | Legacy + separate mobile brand projection | Implemented owner-row reads and cloud brand management; retain legacy mobile data visibly until migration approved | creator_tables.sql; mobile/src/jobs.ts |
| brands.write P1 | Add and edit name/site/description/niche/objective | Web persists ME.brands; website lookup optional | Create only through undeployed mobile_create_brand; no edit | Implemented create/edit through shared validation and owner CAS; website lookup remains a gap | creator.js addBrand, bind; shared/product.js |
| brands.delete P1 | Remove brand and trash scripts | Soft trash associated scripts, keep original library videos | Missing | Gap: matching trash/recovery protocol must precede deletion UI | creator.js trashAdaptations/removeBrand |
| navigation.home P1 | Home, composer, goals, quota, coach | Home is new-script view; server allowance; coach flag OFF | Opens library; separate create route | Partial: coherent Home entry + server allowance/settings; goal cards/posts gap | creator.js renderNewScript/renderPaneInner; mobile index/create |
| navigation.library P1 | By brand / all videos / originals, search | Implemented | Grouped library/search implemented | Retain same no-brand default and empty/error handling | creator.js libMode; mobile/src/workspace.ts |
| generation.queue P0 | URL → original / brand adaptation | Creator JSON queue; source checks, worker charging/allowance | Separate mobile_* queue; internal Release deliberately disabled | BLOCKED convergence: shared server-owned submission must be reviewed/tested; never claim the two queues equivalent | creator.js queueAdaptation; pipeline/process_adaptations.py; mobile/backend |
| generation.status P1 | Queued/running/failure/retry/quota | Durable browser outbox, retries, saved drafts, worker statuses | Durable per-owner mobile outbox; legacy cloud read/status; mobile-only retry | Partial; cannot enable real generation solely from client flag; no paid inference authorized | creator.js save/mergeUnsent; mobile/src/jobs.ts |
| scripts.read P0 | Cloud scripts and source metadata | Owner creator JSON, edited delivered scripts | Reads same owner row; also optional mobile snapshot | Same cloud row; no foreign-owner fallback; optional RPC outage must not hide web library | creator_tables.sql; mobile/src/library-read.ts |
| scripts.edit P1 | Edit hook, beat say/do/show, CTA, caption | Autosave + pristine original + draft recovery | Cloud script read-only; Studio edits local snapshot only | Implemented explicit cloud Save with shared text/pristine rules and CAS; drafts retain their original revision across reload; autosave/offline draft/revert remain gaps | creator.js keepPristine/editInput; shared/product.js |
| scripts.trash P1 | Soft delete, restore, empty trash | Implemented in creator JSON | Missing | Gap; never delete native media to mirror web trash | creator.js renderTrash |
| historical P2 | Historical Format Intelligence | #21 draft, offline/private research; no deployed product API | Two disclosed authored examples; #22 private preparation bridge draft | Not production parity. Require authorized service, provenance, licensed evidence, missing-condition UI | #21 477278e8; #22 67d28e62; mobile/formats |
| live-trends P2 | Narrative/music/visual/fusion recommendations | #23 draft prototype only, not main/deployed | Missing | BLOCKED: no stable authenticated serving contract; never fabricate live recommendations | #23 9b653eca; research/trend_intelligence |
| trend-generation P2 | Freshness-aware trend-informed generation | #25 draft on #23, TREND_IN_PROMPT gate | Missing | BLOCKED: 0–24/24–48/48–72h publication windows and disclosed historical fallback must survive API design | #25 0d62494a |
| studio.capture P1 | Camera/mic recording, teleprompter, retake | TP_ENABLED false in web; inactive web capture code is not shipped parity | AVFoundation capture, countdown, scrolling, retakes | Native-only implementation retained; fresh provisioning restored; new physical capture still requires device acceptance | creator.js TP_ENABLED; mobile/modules/lynxr-studio |
| studio.edit P1 | Trim/order/captions/export | No active equivalent native pipeline on web | Native composition/export/in-app preview | Retained native; 5 Swift synthetic-media tests pass including trim/reorder/export; physical interaction acceptance remains separate | mobile/native-tests; #24 acceptance E |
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
| release P0 | Current physical installation | Not applicable | Original build 6 profile expired Dec8 | Original team profile renewed through Dec19; same-identity in-place build 9 launches after trust; all 25 Studio files unchanged. See final verification. | private local diagnostics; no device IDs or recording contents committed |

## Unmerged work inventory

#17 internal native foundation; #20 consolidated native; #21 historical research; #22 simulator/private preparation bridge; #23 Trend V2; #24 web functional fixes/audit; #25 trend-informed worker generation; #26 Apple release preparation. None is relabelled deployed. #24's inline quota failure and failed-card badge fixes are absent from deployed main and should remain a focused web fix.

## Required next release evidence

Run shared/web and native tests; exercise real isolated owner RLS/CAS and server entitlement compatibility; render native changed screens on the simulator; verify physical same-team over-install, pre/post Studio hashes, saved session, nonprivate capture/retake/export and external playback. Provider generation, OAuth, billing transactions, private research serving and production schema changes need their own prerequisites and approval.

## Remaining P0 concurrency limit

Native rejects writes against stale creator revisions. Deployed web still performs unversioned full-row upserts and can later overwrite a native edit. Global writer convergence remains a release gate; the new client does not claim otherwise.
