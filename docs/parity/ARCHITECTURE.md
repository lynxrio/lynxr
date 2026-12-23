# Web-first product, native execution

## Feedback workflow extension — proposal before implementation

Reuse the existing consented v1 envelope and `lynxr_feedback` privacy boundary.
Add `general`, `billing` and `account` categories in both clients; older servers
retain these envelopes as legacy rows until the additive categorizer is installed.
No new automatic diagnostics, script/media upload or training permission.

Add nullable staff assignment (`assigned_to` -> existing `lynxr_staff`), a nullable
related-report UUID, and a monotonic positive `revision` on each feedback row.
Creator insert triggers erase all staff-controlled values. A staff-only directory
returns IDs and an optional bounded `feedback_label` on existing staff membership;
fallback labels use a short ID, never Auth metadata/email. No membership is seeded
or granted by this change. Gawin owns intake, Junsa priorities, Kevin remediation.

New `staff_update_feedback_v2` checks current staff membership, known values,
assignment membership, related-report existence and expected revision atomically.
Every update increments revision, including FK cleanup; stale writes fail without
overwriting another staff member's changes. Existing list RPC remains compatible
and gains additive fields. Legacy update RPC returns `client_update_required`
instead of allowing a revisionless overwrite; new web code remains read-only if
the v2 directory/revisions are unavailable. Coordinate this staff-only transition
with cache invalidation and verify the missing-migration/error states.

Internal notes reuse existing private resolution notes. Assignment, report links,
staff labels, notes and search query never enter the standard metadata export.
The PR42 single-normalization fix and consent allowlist remain. Both clients keep
text drafts on failures; no native Studio, camera, recording or export changes.
Validate real local RLS/CAS/retention/deletion plus actual browser handlers before
any hosted migration. No App Store submission or Build22 update is authorized.

## Decision and scope

The web application is Lynxr's product source of truth. Supported web behavior drives the iOS backlog and release gates. Web and native use the same owner-authorized backend contracts. Native capture, teleprompter, editing, and export remain native; no WebView is introduced.

This proposal is recorded before contract extraction. It adds client declarations for existing contracts; it does not change a database schema, RPC signature, grant, policy, or production deployment. The native stack remains unmerged (#20 -> #26); parity work is reviewed as focused draft PRs stacked on it.

## Contract boundaries

| Domain | Authoritative existing contract | Native policy |
|---|---|---|
| Authentication | Supabase Auth password/refresh; web also signup, recover, OAuth | Retain encrypted device-only session storage; account fencing before/after reads and writes |
| Brands, cloud scripts, account name | public.lynxr_creators(id,data,updated_at), owner RLS in supabase/creator_tables.sql | Read same row; edits use timestamp compare-and-swap, preserve unknown JSON fields, stop on conflict, never use a foreign owner ID |
| Generation | Web queues adaptations in the creator JSON; worker checks rights, source, allowance and billing before spending | Existing mobile queue is a distinct UNDEPLOYED contract. Do not claim parity or silently fall back between queues; a worker-backed shared submission protocol remains a release gate |
| Allowance, subscriptions | my_allowance(), my_plan() in supabase/billing.sql | Display server results, including paid plans and daily/window limits; never infer entitlement from client flags or bundle |
| Account deletion | delete_own_account() in supabase/delete_account.sql; blocks uncancelled paid subscriptions | Web is immediate deletion; old mobile_request_deletion is a different manual request. Record this discrepancy; do not relabel it equivalent or silently enable destructive deletion |
| Social | my_insights(), disconnect_my_insights(), insights-connect Edge Function | Availability comes from service response; share-sheet success is not OAuth, upload, or publication |
| Trends | #21 historical research; #23 V2; #25 worker prompt A/B | Unmerged research, not a deployed product API. Define future contract only after evidence/rights/owner review; no synthetic result shown as live |
| Recordings | Library/Application Support/LynxrStudio + immutable script snapshot | Local-only and owner fenced; cloud script edits never rewrite an existing recording project's snapshot |

## Shared layer

shared/product.js is dependency-free CommonJS + browser global, with product.d.ts declarations for TypeScript. It supplies web/native feature switches, script-edit normalization/pristine snapshots, validated brand/profile/script mutations, and server entitlement parsing. Both platforms execute the same functions. Browser entry scripts load it before creator.js. Unknown stored fields survive edits; only explicitly allowed fields can be changed.

Contract discovery lives in shared/contracts.json. required web RPCs and optional legacy mobile RPCs remain distinct. Runtime response validators reject incompatible results rather than fabricate defaults. tools/parity/backend.py reads local pg_catalog and RLS without exposing keys. It never targets a hosted DB.

Design tokens are derived from the web CSS source and shared/design-tokens.json; platform exceptions require an explicit reason. The first native token update follows the current web palette; dark ink on orange remains an accessibility exception to web's low-contrast white label. Source-based checks detect drift; a rendered browser/physical review is still needed for visual acceptance.

## Continuous review and release

tools/parity/check.cjs inventories creator view routing and HTML pages, checks feature switches, API signatures, native UI-state registrations and token provenance, and requires a fresh path/hash-bound mobile assessment when product files change. Changing a registered screen without updating its review hash fails. Tests exercise mutation failures of the checker, contract validation, ownership, conflict handling, and shared web/native behavior.

CI runs on every PR, not only mobile paths. New views/pages must receive a classification; marketing/documentation pages may be explicitly web-only. A semantic feature within an existing route is caught through the mandatory impact assessment on product-file changes, not through an impossible claim of automatic semantic understanding.

Assessment digests may use a sha256 object so a token-named source file is not mistaken for an API credential by a generic scanner. The assessment records review, not proof that a human approved it. A repository administrator must make the parity job required and configure appropriate review/branch rules; this token lacks admin permission. CI never deploys mobile.

## Known concurrency boundary

### Proposed creator revision convergence (before implementation)

Use the existing `updated_at` trigger as the REST compare-and-swap revision, with `Prefer: return=representation`; a zero-row conditional update is a conflict, never success. Inserts must reject an existing owner row. No production migration or automatic service deployment is implied.

The shared pure `mergeCreatorRevision(base, local, remote)` contract merges independent object fields and unique-ID arrays. Unchanged local values adopt remote values, unchanged remote values adopt local values, and equal changes are idempotent. Missing keys differ from null. Concurrent edits of the same scalar, delete-versus-edit, different creations with the same ID, and incompatible simultaneous array reorders fail closed. Non-ID arrays are atomic. Unknown fields survive. Object property names are data, including `__proto__`. Root `updatedAt` is informational metadata: the remote value wins during rebase; the database revision remains authoritative. Remote ordering is retained unless only local reorders existing IDs; local additions are inserted before their next surviving local neighbor. Concurrent additions remain present.

Web retains the acknowledged base in its existing owner-scoped device mirror, serializes saves, fences the active account, and rebases edits made during an in-flight request. A legacy dirty mirror without a base is preserved with a visible conflict instead of guessed onto a newer server row. Conflicts stop automatic retries; drafts remain local for review. Pulls must not resurrect acknowledged server deletions.

Python workers implement this language-independent merge contract against common JSON conformance cases. Their baseline is captured before mutating each adaptation; grafts merge only those entry deltas onto the latest row and condition every write on its read revision. Deleted jobs remain deleted. Heartbeat and view refresh recompute narrow mutations on each CAS retry. Fixer requeue uses the same baseline/graft path. Existing allowance and charge RPCs remain server authoritative. Deployment of older unversioned web/worker writers remains an integration release gate until all writers are updated together.

Native CAS prevents its writes from replacing a newer row. The existing deployed web save still uses a full-row unversioned upsert, and the worker has its own merge behavior. A later stale web save can still overwrite a native edit. Converging all writers onto a reviewed atomic field-level update protocol is a remaining P0 release gate; this client change does not claim global concurrency safety. No production migration is introduced.

## Remaining release gates

Generation queue convergence, onboarding/signup/OAuth, brand deletion/trash, immediate deletion, social connection, historical/live serving and provider integration, physical media acceptance, remain separate gates. Original-team provisioning and in-place launch are restored; see VERIFICATION.md for limits. See MATRIX.md. Compile/unit/local tests do not establish production, provider, camera, or store acceptance.

## Production backend transition and local recovery proposal

Production and isolated Auth use distinct session storage keys. Changing backend must not reuse or erase the local session. The existing two recording projects belong to a development fixture identity; a production sign-in alone would hide them. Add an explicitly configured device-local recovery operation gated by a fresh production Auth getUser response, the intended verified email and active account. Stage a complete copy of the old owner folder, verify all source/copy bytes, rewrite only copied JSON owner metadata, and atomically commit to an absent target owner folder. Preserve the entire original owner tree; refuse existing-target conflicts, damaged manifests, links, insufficient space or identity changes. Recovery is idempotent via a local receipt. This changes no production database or shared cloud schema and uploads no media.

## Shared Google and password recovery proposal

Web remains authoritative: retain its existing Google provider and password-reset form, invitation/seat gates and account ownership. Extract provider declarations, email/password policy and non-enumerating reset request/errors into shared/auth.js, executed by creator web, agency recovery and native. Native Google uses the system auth browser and SDK PKCE with native cryptographic randomness/SHA-256, strict callback validation and encrypted pending-flow metadata; no token-fragment adoption. SDK sessions keep existing backend-scoped storage keys. Native forgot-password sends the same implicit recovery email contract to the existing approved HTTPS web reset page; the user chooses a password there and returns to the app. No separate native reset session or competing password policy is introduced. The single native Google callback must be approved in the production redirect allowlist after code/build review; no production database changes or deployments are implied.

## Creator journey navigation proposal

### Proposed native editor increment (before implementation)

Capture/edit/export remains a native-only capability. Add optional `overlayText` to a version-1 local shot, defaulting to empty when absent; existing `onScreen` remains filming direction and is never silently burned into output. Explicit manual overlay text is bounded to 140 characters, rendered in the upper safe area; existing whole-shot captions remain bounded to 280 and rendered below. Both span the trimmed clip, not inferred word timing. Record the overlay in the export recipe. Existing manifests, immutable script snapshots, takes and exports remain readable and retained.

Add a separate owner/project-scoped native `editor-draft.json` journal with a valid previous copy. Version 1 carries a UUID token, owner/project/shot IDs, base project revision, pending/applied/retained state and bounded text-form fields (including temporarily invalid numeric input). Native validates identities and paths, writes atomically and never changes a project or media file to save a draft. A malformed existing journal blocks replacement rather than erasing it. Acknowledgement marks the exact token applied only after a matching project CAS save; a newer pending token cannot be acknowledged accidentally. Pending drafts restore automatically only against the same revision and existing shot; stale drafts remain visible and block application for review. An explicit keep-current-project action can retain a valid stale draft byte-for-byte at `retained-drafts/<token>.json`, refuse an existing conflicting copy, and mark the journal retained without applying its fields. Retained drafts remain owner-scoped and copyable from the project UI; there is no automatic archive deletion. No recording recovery operation or owner transfer is invoked.

Quick trim nudges and full-take reset alter the form draft, validate at least 0.1 seconds within the selected media, and never mutate a source file. A clickable clip overview saves through the existing revision store before moving. Preview distinguishes source from a center-cropped 9:16 framing view and constrains playback to selected trim bounds. Captions and overlays are verified in the rendered MP4; framing preview alone must not claim rendered text accuracy. No cloud media sync, new production table, WebView, silence detection or automatic caption alignment is introduced.

### Proposed shared generation submission (before implementation)

Both clients execute `queueCreatorGeneration(data, request, now)` against the existing owner document. The request contains a stable ID, supported canonical source URL, owned brand or original intent, explicit content-rights/processing consent and an optional existing owned library item. The resulting legacy adaptation is immediately readable by the existing web worker; this is not a submission to `mobile_*` tables. A versioned request stamp makes retries idempotent even after completion or a lost response. A conflicting reuse of an ID fails; an existing non-error source/brand job is returned instead of charged again. Unknown creator/library fields survive.

Extract URL-only intake and attribution-code construction to shared JavaScript, with native TypeScript declarations. URL intake never resolves redirects or infers that media is accessible. Worker source validation, claim, billing and refunds remain authoritative. Web asks for explicit rights/provider-processing confirmation before queueing; native retains its existing review and consent switch. No agent-triggered paid inference is authorized.

Native submits through its existing owner session and timestamp-conditional REST writes with bounded CAS retries. A durable `creator-v1` request marker prevents an old outbox entry for the separate mobile RPC from being submitted to the new queue. Such legacy pending requests remain preserved and visibly blocked. Native uses only brands from the same creator row and no longer depends on the optional mobile snapshot to enable this queue. Local isolated builds can exercise the contract; production builds require the explicit reviewed-release build gate, which remains unset until all revised writers are released together. Availability gates never grant allowance or prove worker/provider health. Missing/failed generation remains a visible state; queue acknowledgement never means a script was generated.

A web recording handoff carries the existing cloud script ID in `lynxr-mobile://record/<id>` with an optional, strictly validated `?version=original` intent. It never carries script text, media paths, owner IDs, tokens or permission claims. Native resolves that ID from the signed-in owner's library before creating or opening a local project. No arbitrary project or foreign-account ID is trusted. Web keeps an explicit “Open Lynxr on iPhone” action and copy-script fallback; launching a URL is not evidence that recording succeeded. Existing native camera and Studio stages are reused, and choosing Record opens the existing project review before camera permission is requested. Existing project snapshots/media are retained.

Recording readiness is a shared product rule: a completed status also needs actual spoken words, visual directions or on-screen cues. A post caption or empty payload alone must not expose a recording action. Original-source intent uses the same readiness rule after source projection.

## Proposed campaign intake and concept prototype (before implementation)

Add one dependency-free `shared/campaign.js` contract, executed by web and native. Manual email, forwarded brief text and uploaded UTF-8 text documents are untrusted data, never instructions. Preserve original line-ending offsets, source kind/name, UTF-8 SHA-256 digest, quoted spans, ambiguous candidates and missing values. The prototype extracts only explicit labelled fields and keyword classification evidence; it does not claim model comprehension, verified sender identity, accepted contracts or automatic compliance. Obvious credential/code payloads are refused rather than stored. Raw source text stays in the current form; only reviewed values, relevant quoted spans and source metadata may be saved to the owner workspace after explicit consent.

Propose an optional version-1 `campaigns` unique-ID array in the existing creator JSON document; no table, SQL schema, RLS or production migration changes. Each record has an ID, owned brand reference, source digest/length/kind, classification evidence, reviewed field values with source/creator-edit origins, missing conditions, and `creator_confirmed_brief` state. Confirmation means review of a creative brief, never acceptance of an agreement. Mutations preserve all unknown fields and use the existing authenticated owner revision/CAS contract. Source storage and template-script writes require the coordinated reviewed-writer release gate, which remains unset for production. A valid local test build may exercise the complete flow against the isolated backend.

Generate eight distinct authored concept structures from a reviewed brief. Rank by disclosed brief-constraint coverage and permitted supporting evidence, never predicted virality. Unavailable or unvalidated trend evidence is explicit. Live evidence requires a permitted source, provenance and publication time; prioritize 0–24 and 24–48-hour windows, disclose 48–72 hours and exclude records at or beyond 72 hours or in the future. Historical baselines and authored templates never become live evidence. Creating a selected concept's script writes a deterministic, idempotent `campaign_template` completed script into the existing owner library, labelled as an authored template, not paid inference or an AI result. Mandatory/prohibited exact-text conflicts block creation for creator review. Its owned brand and provenance carry through the existing script → native Studio snapshot → recording/edit/export flow. Existing native media is never changed by campaign edits.

Gmail is a separate integration from Google sign-in. The standalone mailbox-body proposal uses `gmail.readonly` only; metadata cannot supply bodies and add-on current-message scopes do not apply to this standalone app. No send/modify scopes. Implement a fail-closed transport/consent/disconnect/deletion prototype with mocks; no real OAuth or email reads until approved client configuration, authenticated server transport, encrypted credential storage, retention/deletion controls, privacy disclosures and Google's applicable restricted-scope verification/security assessment are ready. Neither client receives provider refresh tokens or silently adds Gmail scopes to sign-in. Missing service configuration is a visible unavailable state and manual intake remains usable. Release A must not depend on Gmail, trend feeds or social publishing.

Native template snapshots preserve full source speech. If a source line exceeds the existing 280-code-unit manual caption bound, initialize its caption empty/disabled and require an explicit shorter manual caption; never truncate spoken words to make a caption fit. Template beat timing stays unspecified rather than inventing measured delivery timing.

New campaign template scripts embed a compact snapshot of all nine reviewed constraint values and their origins in `campaignSource.constraints`, so offline native filming retains mandatory/prohibited language, deliverables, timing/rights and approval conditions. Raw source remains excluded. Older experimental templates without this optional snapshot stay unchanged and disclose the missing context; no existing recording snapshot is rewritten.

## Proposed official social adapter contract (after campaign prototype)

Creation and native export require no social handle, bio-code tracking or OAuth connection. Shared feature policy disables the blocking roster link wall; optional tracking remains distinct from Content Posting authorization. Existing profile/insight credentials are not repurposed as publishing grants.

No new database or stored creator schema is proposed. Shared product exports will define the same unavailable publishing capabilities and precise provider/OS outcomes for web and native. Existing native share/Photos operations remain usable independently; app launch or OS share completion never becomes an API publication receipt.

New server-only, fixture-transport adapters will model separate owner-bound OAuth consent/state and revoked/expired accounts, TikTok inbox upload initialization/byte transfer/status, and Instagram professional media-container/status/explicit-publish steps. The adapter factory refuses live mode. Tokens/secret-bearing upload URLs remain inside transport/server memory, never creator JSON, client state, logs or receipts. Client inputs cannot enable real posting. TikTok direct publishing remains unavailable pending its distinct approval, creator-info/privacy/disclosure UX and audit. No Instagram draft API is invented.

Before live use, approve a server credential vault, approved provider applications/scopes/redirects, authorization against current Auth identity, durable idempotency/ambiguous-response reconciliation, provider URL allowlists, upload/public-hosting consent and retention/deletion. The prototype supports only whole-file TikTok uploads up to 64 MB; unsupported chunks/regions fail explicitly. Measurable progress comes only from acknowledged transferred bytes; asynchronous provider processing has no fabricated percent. No provider network request or local recording upload occurs in prototype tests.

## Copilot consolidation review — imported native media

The recovered integration history adds the optional `imported` take provenance within existing version-1 local Studio manifests. MOV/MP4 source bytes are copied into owner/project media and remain local; originals and prior takes are retained. Cloud creator schemas and bundle/team identity are unaffected. Malformed current manifests fall back to validated backups; cancellation remains distinct from failure. Generation retry visibility and account-deletion pending state use existing server authority. The new retry-limit SQL is an un-applied migration proposal, not a production database change.

Consolidation retains the existing owner-keyed forms, partial script edit payloads, campaign provenance/whole-phrase checks and unique measured-evidence identities. Source hashes/UI-state reviews must be refreshed against these exact bytes. Imported-media store/export tests are not document-picker acceptance or timed-caption/transcription proof. The separate local Whisper/FFmpeg artifacts remain evidence and reusable code, not a second shipping editor.

## Proposed integrated local speech editing (before implementation)

Extend only version-1 local Studio manifests with optional take `speech` metadata (engine/locale, actual recognition segments and source-relative cue windows), shot `speechEdit` (selected take ID, reviewed/editable cues, caption and pause-removal choices), and project speech preferences. These are machine transcripts, never measured literature, verified claims or live-trend evidence. Existing source clips, manual captions, drafts, unknown fields and prior exports remain retained. A retake cannot inherit another take's transcript. Recognition is user initiated, requests Speech permission at first use, requires on-device recognition and fails visibly when unavailable; no network fallback or paid provider is introduced. Completion checks the original owner, selected take and project CAS revision before persisting. Background/account cancellation leaves the source and previous edits intact.

The existing editing journal gains optional speech fields; old journals remain valid. Cue edits are journaled with the same revision/token acknowledgement as trims. Export validates source-relative finite, ordered non-overlapping cue windows, maps them through the selected trim and optional speech-gap cuts, and burns captions only in their timed windows. Pause removal is explicitly reviewed, based on recognized speech gaps with safety margins; it is not proof of acoustic silence or mistake detection. Manual captions remain available when timed captions are disabled. Persist export processing seconds using a monotonic clock independently of video duration; no benchmark target is claimed from a single fixture.

Refinement before release: keep reviewed speech edits in a shot `speechEdits` dictionary keyed by immutable take ID, rather than a single active edit. Choosing or recording a retake selects only its own entry; other takes' reviewed captions/preferences remain retained and reappear when that take is selected again. A dictionary entry whose embedded take ID does not match its key is rejected at export.

## Teleprompter and exported text separation — December 14

Native capture remains a justified platform capability. Spoken script text is a viewfinder aid, not an automatic export caption. New shots initialize manual captions empty/disabled; editing speech never rewrites existing caption text or choices. Preserve all legacy/manual caption data. Add a per-export `includeText` choice, initially off in the current owner/project view; only explicit opt-in renders saved manual captions, timed captions and top overlays. Reviewed pause removal remains independent. A new native `exportMovieWithOptions` entry point carries this choice while the old entry point retains its legacy behavior for compatibility; record the choice in each immutable export recipe, without migrating existing manifests or recipes. Opted-in text uses outlined glyphs over transparent pixels rather than a fixed purple panel. The viewfinder uses a neutral reading guide, measured reading insets and voice progress; it is never composited into the movie. No web recording/export implementation or backend contract changes are involved; the shelved web teleprompter remains governed by its existing release flag.

## MVP feedback contract proposal — December 16, 2026

Before implementation: reuse existing `lynxr_feedback` insert-only creator / staff-read
RLS contract; no new cloud schema, recording upload or analytics identity. Encode a
versioned, bounded feedback envelope in its existing message column. Kinds retain
`broken`/`idea`; envelope categories distinguish rating, correction, bug and request.
Explicit send consent is required; optional context defaults off. Context is rebuilt
from fixed stage/platform and bounded app/build/model/generation identifiers only.
No source URL, script/transcript, email, media, diagnostics or arbitrary object is
attached automatically. User-written corrections are explicitly submitted text.
No public Sheet mirror, automatic training, session replay or implicit analytics
consent. Native reads no feedback; authorized staff retain existing dashboard access.
Operator review consumes an explicitly exported local file and emits counts only.
Unavailable table/permissions remain an error with the form retained, not success.

Feedback retention follow-up: the existing account-deletion RPC currently detaches
feedback and preserves its text/email. Proposed fix before implementation: purge
feedback still linked to the deleting owner inside the existing same transaction,
then delete Auth. Retain subscription/auth guards and no-ID RPC. This is a reviewed
source change for local testing, not authorization to deploy or delete a real account.
Previously detached legacy messages require a separate retention review.

Feedback transport refinement (before implementation): extend the native transport
allowlist only for POST to `/rest/v1/lynxr_feedback`, without query parameters,
with a bounded consented envelope and exact legacy row keys. GET/PATCH/DELETE
remain blocked. Component ownership checks and server RLS remain authoritative.

## App Store 1.0 release configuration — December 16

User authorizes a separate production archive/upload: io.lynxr.mobile, organization
G2JZAB7Q74, version 1.0, build 18 or higher. Preserve the installed development
bundle/team and all Studio data. Freeze model/UI expansion. Production v1 uses
existing email/password login and recovery; omit Google until an equivalent
privacy-preserving login is configured. No web OAuth removal or new identity
provider. Incoming share extension remains deferred; native export sharing stays.
Reuse the existing owner-scoped delete_own_account RPC to align native deletion
with web, retaining server subscription guards. Production changes require a
concrete migration/rollback review and owner confirmation before execution.

Deletion release refinement before implementation: pin the verified original
account's access token on the no-argument deletion RPC; an account switch must not
delete the new account. After cloud success, remove only that owner's local Studio
folder through a validated, owner-fenced native operation, refusing live capture
or export and symlink traversal. No existing recording/camera/export path changes.
The destructive action requires an explicit account-deletion confirmation; this
mission never invokes it against a real account or touches Crash's sandbox.

Complimentary launch access proposal before implementation: reuse the existing
service-only lynxr_feature_grants table with feature `complimentary_pro`; its
existing granted_at starts a non-renewing 30-day grant. entitlement_for gives it
Pro quotas only while unexpired, after paid entitlement and before ordinary free
allowances. No checkout, card, billing subscription row, client grant API or new
payment schema. Existing free/paid contracts and deletion guards remain intact.
Gawin identifies early testers; an authorized operator grants only selected users.

December 17 review recovery: uploaded build 20 compiled both generation release
arguments false. A replacement release must fail configuration when required
production/reviewed-writer variables are absent; this does not authorize deployment
of those writers. Preserve the existing native media path. Reconcile account name
and submitted-feedback analysis in the privacy manifest and ASC disclosures;
manual consented feedback review is distinct from the disabled PostHog SDK.
The requested physical TestFlight/deletion demonstration uses a disposable account,
preserves the reviewer and development accounts, and requires actual device evidence.

## Proposed reference-media recovery contract — December 17

Keep `source.script.text` and `segments` exclusively for automatic spoken
transcription. No-audio, silent and non-speech audio are valid inputs, not empty
successful analyses. Do not assert music versus ambience from ASR silence alone.
Reuse the existing multi-frame vision/OCR service and `source.shots` (`t`,
`visual`, `onscreen_text`); OCR text stays separate and never becomes dialogue.
Visual strings identify AI-generated, sampled-frame descriptions and their times
so already-uploaded build 21 can disclose their origin using its existing view.
Optional additive `source.script.reference_analysis` metadata records version,
audio detection/basis, sampled timestamps, coverage limitations and model versions.
This lives inside existing JSON, not a new SQL column, table or RPC. Old clients
ignore the metadata and retain it through the existing revision merge.

Use the probed full media duration for visual sampling, include scene-change and
distributed samples within a fixed budget, and reject model-invented timestamps.
Reprocess legacy non-speech caches without this contract; never turn a failed
decoder/model call into proof of silence or a successful empty reference. No
customer backfill, corpus benchmark, training, provider change or production
deployment is authorized by this proposal. Validate actual media processing and
separate stubbed provider contracts from measured vision/ASR quality. Preserve
build 21, accepted native camera/export and the existing production approval gate.

## Native account creation — Build 22 proposal (December 18)

Reuse the web's existing email/password `/auth/v1/signup` and `/resend`
contracts, eight-character minimum, consent metadata versions and approved
`https://lynxr.io/` email-confirmation landing page. Native registration is an
explicit mode of the existing sign-in screen; the user agrees to linked terms
and privacy before sending. Confirmation stays in the email browser, then the
user returns to native password sign-in. Do not mix native PKCE Google callbacks
with implicit email verification. If the server returns a session immediately,
adopt it only through the existing SDK and secure storage. Keep duplicate-account
confirmation responses indistinguishable, sanitize service failures and prevent
concurrent actions. Server signup/invitation limits remain authoritative. This
adds no database schema, provider configuration or entitlement grant and changes
no Studio, camera, recording, editing or export implementation.

## Expansion feedback review integration proposal (December 19)

Reuse the unmerged feat/web-feedback-infrastructure migration and agency triage
interface rather than implement a second inbox. Existing creator feedback JSON
and INSERT-only access remain unchanged. Add normalized category/status/priority,
resolution metadata, staff-only list/update RPCs and explicit detached-retention
cleanup. No staff member is provisioned by this change. Native Build22 payloads
must remain accepted; account deletion must continue purging linked feedback.
Apply and test migration twice in a rolled-back local transaction before staging.
Review staff authorization, escaping and graceful unavailable states before any
production rollout. Assignment, attachments and extra feedback categories remain
future additive contracts, not claimed by the reused implementation.

## Feedback export privacy correction — before implementation

Inbox rows are normalized once when loaded. Export accepts an explicit normalized
input option to preserve rating, diagnostic context and timestamps without
reparsing a plain message as an envelope. Default raw-row callers stay compatible.
Standard exports contain bounded structured metadata only: no message, resolution
notes, arbitrary action references, page URLs, email/owner IDs or search query.
This is a pseudonymous authorized support export, not a claim of anonymization.
Keep originals in the staff inbox; no regex-based anonymization claim for prose.
Missing shared export code fails closed rather than falling back to text export.

## Durable publishing rehearsal proposal — before implementation

Reuse the existing fixture-only `integrations/social/adapters.cjs` and disabled
shared web/native publishing capabilities. Add a private local SQLite journal for
rehearsing upload/container jobs across worker restarts. This is not a hosted
schema, HTTP endpoint, credential vault or authorization source. Only trusted
server code supplies the authenticated owner; a future HTTP layer must derive it
from verified Auth, never a client owner parameter. Production mode remains
rejected. No publishing UI or native binary changes are introduced.

Persist only allowlisted owner/account/operation/export identifiers, media digest
and dimensions, caption digest, provider receipt IDs, enum states, timestamps and
bounded retry counters. Resolve actual bytes, captions and approved hosting URLs
in memory; never persist OAuth grants, token handles, source/transfer URLs or raw
provider errors. Separate sending/hosting consent from Instagram final publication
confirmation. The existing native share fallback remains independent.

Journal claims are atomic across processes, bound to a lease and the exact
operation. Checkpoint the remote receipt before transfer; restore only after a
fresh matching fixture connection. A timed-out or crashed upload/publication
becomes uncertain and is never reinitialized automatically. Read-only status
polling has persisted backoff; inbox delivery and ready containers are not posts.
A late response cannot overwrite another worker's recovery. Unresolved operations
retain deduplication history; owner-authorized explicit local erasure must not be
mistaken for remote deletion. Local tests must exercise disk reopen, concurrent
claims, consent, owner switches, payload mutation, interrupted publication and
secret-free journal bytes. Live rollout still requires reviewed server storage,
Auth/RLS, encrypted token lifecycle, media hosting/retention, provider approval,
rate limits, sandbox calls and account-owner publication confirmation.

## Unresolved billing deletion guard — proposal before implementation

Reuse the existing no-argument `delete_own_account` RPC and its literal
`active_subscription` response, preserving existing web/native handling. Stripe
`paused`, `incomplete` and `unpaid` ledger states must block deletion regardless
of scheduled-cancellation metadata; they are unresolved subscriptions, not proof
of termination. Continue blocking `past_due`; retain the existing active/trialing
period-end cancellation rule. Non-Stripe complimentary/internal grants and
terminal ledger states keep their current behavior. Add a versioned migration
that replaces only this function/grants, without rewriting applied migrations,
changing a shared signature, charging, canceling or changing entitlements.

Test the exact migration twice in rolled-back local SQL, owner isolation,
blocked Auth/feedback/billing retention, terminal cleanup and unchanged anonymous
denial. This guards known ledger states, not a missing/delayed webhook or concurrent
first checkout. Durable pending checkout and provider reconciliation remain
separate gaps; deployment still needs production authorization.

## Pending checkout serialization — proposal before implementation

Add one service-only `lynxr_checkout_attempts` row per Auth owner, retaining a
random attempt UUID, authoritative plan/price, state, provider session/subscription
IDs and timestamps. Never persist payment URLs, card details, caller email,
credentials or raw provider payloads. RLS denies browser/native access. Service
RPCs serialize claims on the Auth row and check current unresolved billing before
creating any Stripe session. The Edge Function alone verifies Auth and calls
Stripe; clients keep the existing checkout/portal request shape.

Only a newly created durable claim may POST a Checkout Session, with its attempt
UUID as the Stripe idempotency key and metadata. A timeout or lost response is
uncertain, never a reason to create another attempt. Known open session IDs can
be retrieved with the same owner's verified metadata; expired sessions become
terminal only after a provider response. Completion blocks another checkout until
the matching subscription's terminal state has reconciled. An unknown attempt
without a session ID requires authorized operator reconciliation; wall-clock
expiry alone cannot prove an earlier payment did not complete.

Account deletion locks the same Auth row, blocks pending/unknown/open/complete
attempts and removes only terminal attempt rows before deleting Auth. Foreign-key
restriction supplies a second barrier. This closes the first-checkout/deletion
race for this coordinated writer, not externally created subscriptions or missing
historical customer records. Reuse existing Stripe prices/customers, entitlements,
webhooks and portal; no automatic charges, cancellation or product creation.
New schema/RPC/migration requires local concurrency/RLS/deletion tests and a
coordinated source-only rollout plan. No production deployment is authorized.

## Local soundtrack proposal — expansion, before implementation

Build23 expansion only: optional `audioMix` in the existing version-1 local Studio
manifest carries originalVolume (0–1) and optional imported track with UUID-derived
media path, duration, trimStart/trimEnd, volume, kind=imported, and a bounded measured
waveform. Old projects default to originalVolume1 and no soundtrack. Native validates
all values and owner/project paths; import and edits use existing revision CAS.
Only explicit user-selected local audio with acknowledged usage rights is copied;
no external music downloads, cloud sync or implied platform license. Removed tracks
are detached from the project, with original imported bytes retained locally.
Export starts the chosen trimmed soundtrack at video time0, truncates at video end,
and does not loop or stretch it. Original audio and soundtrack volume are mixed
natively. Original/no-soundtrack exports keep the existing render path. Waveforms
are measured amplitude, not speech recognition. Existing immutable snapshots,
source media and completed exports remain unchanged. Build22 is not updated.


## Functional redesign contracts — proposal before implementation (Operation Integration)

Reuse the authenticated `lynxr_creators.data` document and timestamp CAS. Add an
optional `creatorProfile` version-1 object for a display username (not a globally
unique identity), at most three allowlisted niches, weekly posting target (1–21),
consistency goal, adult eligibility attestation timestamp, resumable onboarding
step/completion timestamp and explicit account-analysis consent with policy version.
No birth date, precise age, appearance traits, credentials or provider tokens belong
in this document. Existing name/brands/scripts/campaigns and all unknown fields
must survive mutations. Unknown profile versions must not be overwritten.

A narrow shared profile mutation validates every supplied field, permits moving
back through onboarding, requires a name and adult attestation before completion,
and never grants entitlements, account connections or background-analysis success.
Analysis authorization records permission only; no analysis is claimed until a
verified server job returns provenance-bearing results. Revocation clears consent.
Legacy users retain access to their existing library/Studio and can complete setup
voluntarily; new users receive resumable setup after confirmed authentication.
Optional brand/campaign setup reuses current CAS forms; completion routes home.
Profile read/save failures preserve the visible form and require conflict review.

Saved/dismissed source interactions will be keyed to existing owner library IDs,
not arbitrary remote content or guessed publication IDs. Homepage analytics will
read existing authenticated post/insights RPCs and display unknown values as
unavailable. Local export is never a verified publication. Homepage composition
remains provisional pending CTO visual input.

Share Extension correction: retain per-owner queue files across account switches;
never adopt anonymous legacy files into the next account. Capture a non-secret
owner/epoch before asynchronous attachment loading, then reject a changed epoch
at atomic batch insertion. Per-owner capacity and deduplication precede writes.
Only the active matching owner can list/acknowledge an item; inspect its stored
owner before removal. Sign-out disables new captures; retained items remain private
to the original owner. No Auth token goes in the App Group. Link capture remains
offline-only and requires a separate in-app AI/rights confirmation for processing.
Extension versions follow the host version/build on every prebuild. App Group
provisioning and physical host-share acceptance remain explicit release gates.

Native social reads/writes reuse `lynxr_profiles`, `my_insights`,
`set_my_profile`, `request_profile_check`, `remove_my_profile` and
`disconnect_my_insights`; no new provider grants are inferred. Requests pin the
original account bearer token in memory, scope table reads to that owner, reject
redirects and check session identity after each response. Profile verification is
not OAuth. Adding a public profile requires explicit tracking authorization;
OAuth starts only when the server offers that platform and the profile is verified.
Only exact official authorization URLs returned by the authenticated existing
service may open. Native return refreshes status, never assumes authorization.
Provider configuration remains fail closed. TikTok's existing unverified Business
connector must not be represented as approved Login Kit/Display API support.

Homepage publication observations reuse read-only `lynxr_posts` owner rows with
explicit observation timestamps and source labels. These are Lynxr tracking
snapshots, not evidence of API publication or platform-wide trends. A capped feed
must disclose coverage; missing counts stay null. No client writes metric values.

Source persistence proposal: `sourceStates` is an optional version-1 dictionary of
existing library IDs to saved/dismissed state and update timestamp. Add-source
accepts only the existing shared Instagram/TikTok canonical URL parser and a
bounded unique ID. Deduplicate against the owner's library before inserting;
never queue inference or create fabricated transcript/title/metrics. Unknown state
versions fail closed. Owner revision/CAS surrounds source additions and actions.
Share links are acknowledged locally only after a confirmed cloud save; ambiguous
network failures retain the item, so retry can deduplicate safely. Discard removes
only the selected active owner's local capture after an explicit action.

The Auth observer is the only non-destructive writer of the Share Inbox owner.
It changes the native owner synchronously before rendering a new account. Screens
only list/acknowledge the expected owner; they must never rebind storage from a
late async load. Successful sign-out clears the owner through Auth; a failed sign-
out retains the actual account. Account deletion separately purges only that
owner's captured links. Tests must cover late account-switch work and no silent
anonymous adoption.

Provider review hardening proposal: Instagram callback must obtain the authorized
account username before persisting its grant and require a verified match to the
state-bound profile. An absent/malformed identity, provider outage or network
failure is unknown identity, not permission to attach a grant. Reuse the consumed
single-use state and existing failure redirect; no schema or client contract
change and no production deployment. Exercise mismatch, missing, invalid and
failing identity responses, replay refusal and successful matching identity in
the existing no-network Edge Function harness before review submission.

## Native avatar and optional voice calibration — proposal before implementation

A user-selected avatar is a bounded JPEG thumbnail in the existing private
owner profile document, not a public bucket or remote tracking URL. Use the iOS
system photo picker for one selected image, downsample with ImageIO, redraw and
JPEG-encode at at most 240px/48KiB so original metadata and full-size bytes are not
uploaded. The form previews locally; an explicit Save confirms cloud upload via
owner CAS. Removal clears only the avatar field. Account deletion removes it with
the creator document. No blanket photo-library permission, face analysis or new
storage migration. Picker completion must check the same active native owner and
close on account changes; cancellation never reports a saved avatar.

Optional voice calibration uses three original authored hook prompts, real native
microphone recording and the existing on-device-only speech recognition engine.
Audio remains in a private per-owner folder excluded from backup, never in the
App Group or cloud. Pace/pause estimates must be computed from actual recognized
timing and recording duration, labelled estimates, with no guessed measurements
on silence/unavailable recognition. Delivery/pronunciation preferences are manual
creator input, not personality/accent/competence inferences. Derived summary sync
requires separate opt-in, revision-safe save and no raw audio/transcript upload.
Suggested teleprompter speed is an editable default; manual controls remain.
Stop/cancel on background, interruption, sign-out and owner switch; isolate the
camera/audio sessions and preserve existing Studio captures. Provide separate
recording deletion and calibration-data removal. Incomplete recording/recognition
must remain retryable and must not claim three-hook calibration success.

## Official TikTok Display integration — proposal before implementation

Reuse `insights-connect`, its authenticated single-use state, encrypted grant
storage, owner/profile binding and disconnect/delete lifecycle. The unverified
Business API connector is not Login Kit/Display API and must not receive Display
tokens. New connections will require explicit `TT_API_MODE=display_v2` and an
allowlisted, dashboard-approved scope configuration: user.info.basic,
user.info.profile and video.list, with user.info.stats optional. Publishing and
commercial-music permissions are separate; this connection cannot grant them.

The server protocol client will use fixed official HTTPS endpoints, bounded
responses, rejected redirects, timeouts and sanitized errors. Code exchange and
refresh use the documented top-level token envelope, actual expiry fields and
rotating refresh tokens. A successful exchange alone is insufficient: read the
authorized open_id and username and match both to the grant and state-bound
verified handle before saving. Unknown identity fails closed. Browser Login Kit
is a web integration; native SDK/PKCE and Universal Links remain a separate gate,
never claimed from opening an authorization URL in the system browser.

Proposed additive private grant metadata will distinguish API family and grant
revision, plus scoped refresh claims/uncertain outcomes and a bounded latest
provider-evidence snapshot. In-flight state also records the API family. Old
Business grants are not converted. A Display-specific key-ID namespace makes an
old function fail closed during rollback rather than return a Display token to a
Business caller. Workers must explicitly accept the API family. Missing migration
or configuration is unavailable, never a legacy fallback. No migration is deployed.

Display API exposes video/profile counts, not watch time, completion or retention.
Never populate existing watch-time fields with counts or infer absent metrics.
Reuse private grant lifecycle for a bounded latest snapshot before adding a
historical store: provenance, observed time, authorized scopes/fields, page limit
and truncation accompany actual nullable values. No customer token or raw provider
payload enters creator JSON or a client receipt. Owner-only read contracts expose
only normalized evidence. Disconnect/profile/account deletion must remove this
snapshot; public tracking observations remain a separate consent/lifecycle.
Atomic grant-revision checks must prevent late sync or refresh from recreating
revoked data. Refresh ambiguity must not trigger automatic duplicate rotation.
Rights and account authorization do not imply model-training permission.

Display callback state will be claimed once but retained until a service-only
atomic completion RPC verifies the same claim, expiry, active Auth owner and
verified profile. Start cancels older in-flight Display states for that profile.
Disconnect locks the Auth/profile boundary, removes pending states and deletes
the grant. Completion uses the same lock order, so an already-started callback
cannot reconnect after a completed disconnect. No external HTTP request is made
while database locks are held. Existing Instagram callback completion needs the
same cancellation audit before Meta review; its identity hardening alone does not
establish that race guarantee.

## Proposed Instagram callback completion hardening

Reuse the private state claim and Auth/profile lock boundary for Instagram too.
Promote the Display completion implementation into a service-only provider-aware
completion RPC; retain the existing Display RPC as a compatible wrapper. A strict
API/platform pairing and provider-specific token-field checks precede persistence.
Instagram callbacks retain their claimed state through external HTTP, validate a
lossless provider ID and actual token expiry, and complete atomically only if the
same verified owner/profile and unexpired claim still exist. New starts cancel
older profile attempts. Disconnect or profile removal must beat a late completion.
Do not revoke an unrelated/newer provider authorization as failed-callback cleanup.

Provider requests need bounded responses, explicit timeouts and refused redirects;
errors/logs may contain only fixed safe categories. Refresh and deauthorization
also need grant-revision fencing so an old response cannot change a replacement
connection. This reuses existing tables and client routes, introduces no public
metrics or publishing permission, and does not establish live Meta acceptance.
The local migration remains a proposal requiring separate production approval.

## Proposed atomic private-insights writes and derived-source proof

The legacy insights worker checks a token before separate figure/post writes;
the brain worker can persist an earlier private summary after disconnect. Add a
service-only record_platform_insights RPC that locks Auth/profile/grant, verifies
the exact service-token grant revision, and writes figures/process metadata in
one transaction. New per-observation evidence_revision UUIDs identify actual
stored snapshots independently of rotating tokens. Direct legacy private writes
must fail closed, and stale process metadata cannot imply a retained insight.
Newly tagged Instagram token requests require an explicit API family and return
their grant revision only to the authenticated service caller.

Keep the existing numerical derivation. The brain worker carries the actual
counted observation revisions in how_people_watch.source_revisions. A service-only
store_creator_brain RPC locks Auth before its row, validates every supplied source
against current owner observations, and removes the private subsection when
consent/source data changed. A table guard strips unproven private summaries from
old direct writers. Other public/derived sections and unknown fields are retained.
Auth-before-row locking avoids inversion with disconnect's deletion trigger.

The migration must preserve existing rows, owner RLS and Build22 reads. Coordinated
worker/function/migration activation and rollback are separately authorized
production work. Until then only the named disposable local stack is changed.
These evidence IDs prove database provenance, not meme quality or causal effects.

## Proposed Meta privacy callbacks and deletion receipts

Reuse the verified Instagram app-scoped identity and existing private-insights
revocation transaction. Add service-only Meta subject-withdrawal tombstones and
bounded deletion receipts; no raw signed request, provider ID, Auth owner, token
or confirmation code is stored in these new tables. A domain-separated HMAC
under the existing vault key identifies the subject; an opaque confirmation code
is derived with the app secret and only its SHA-256 digest is persisted. These
are standard WebCrypto operations, not new cryptographic primitives.

Instagram completion receives the subject digest as private service metadata.
Completion and provider withdrawal take the same subject advisory lock before
Auth/profile locks. A withdrawal received before the first grant is mapped must
still block an older in-flight callback. Later explicitly initiated authorization
may reconnect. Event timestamps have whole-second precision; use the end of the
event second conservatively. Drain outstanding OAuth states before vault-key or
app-identity rotation. No external HTTP request runs inside database locks.

POST /ig-delete verifies Meta's signed_request and atomically purges matching
private grants, figures, process metadata and derived watch summaries with an
idempotent receipt. GET /ig-deletion-status exposes only an opaque receipt's
completion/expiry and exact deletion scope through a no-store, asset-free page.
It does not delete the separate Lynxr account, independently submitted public
tracking or local Studio media. No false success on a failed transaction.

Receipts and pseudonymous tombstones expire after 30 days. Reads and callbacks
remove expired rows; expose a service-only cleanup RPC for an operator's daily
maintenance job. Scheduled cleanup and monitoring must be configured and verified
before production activation; opportunistic cleanup alone is not a guaranteed
physical retention deadline. Real Meta app-scoped callback identity, policy/legal
review, provider demonstration and production approval remain release gates.

Delayed Meta event ordering also needs the authorization attempt's start time:
a grant can finish after an earlier withdrawal was issued but before its delayed
delivery. Add private nullable authorization_started_at on grants, populated from
the claimed state's created_at. Provider event cutoffs use this value; legacy
grants lacking it fall back to connected_at with that uncertainty documented.
Do not equate a later exchange completion or token refresh with fresh consent.

## Build 26 onboarding remediation

Use the supplied preview's intro, landing, name, niche, goal, brand and tutorial
composition as production native onboarding. Reuse existing creatorProfile steps
and existing brand mutation validation; save a new brand and its next profile
step in one owner/revision-checked creator JSON write. No SQL/schema or new shared
field is introduced. Tutorial examples are authored guidance, never generated or
published results. Optional practice opens an owner-scoped local native Studio
project with an authored introduction script, reusing an existing practice project.
Actual capture/export stays in native Studio; setup completion makes no filming
or posting claim. Restore the existing system-browser Google PKCE action in store
builds; provider credentials and consent remain with Google. Public submission is
separate from internal QA and requires its existing login-policy review.

## Recognized filler timing proposal — native Build27 follow-up

Preserve frozen Build27 and prepare this independently on a follow-up branch.
Extract native caption grouping without changing the stored cue schema. Keep only
actual Apple-recognized timed segments; recognized um/uh/erm/hmm cues must remain
isolated so the existing explicit filler-cut review can use their exact boundaries.
Do not merge neighboring words into a filler cue, invent omitted words/timestamps,
change recognition to a remote service, or claim recognition recall improved.
Existing captions stay valid. The native change requires a later build and physical
recognition/cut review before release; it cannot modify the uploaded Build27.

## Build 27 Creator Engine contract proposal

Add a shared, pure showcase ranker accepting explicitly verified account-owned observations, independently verified Lynxr publication links, and niche-labelled references. Return at most eight deduplicated canonical videos. Missing counts remain null; sorting uses observed views, then observed engagement, then observation recency, within provenance priority. Submitted URLs and profile bio verification never establish account ownership. Native consumes only supported provider evidence; unavailable integrations cannot populate personal rankings. Web can reuse the ranker without changing its deployed UI.

Keep Studio version-1 files and owner/revision CAS. Extend local projects with optional versioned editing recommendations and workflow checkpoints. Recommendations bind immutable take IDs, source timings and prior field values; accepting changes only reviewed fields, rejecting retains the proposal, undo refuses intervening edits. Source media and old exports are never rewritten. Speech-gap cuts remain identified as recognition evidence, not acoustic silence. Native analysis may add measured audio windows and timing; no footage leaves the device. Actual rendered MP4 is the effects preview. Source inspiration, script snapshot, editing decisions and export IDs remain linked locally; sharing is not proof of publication. Cloud learning requires an independently authorized publication/observation link and must describe sample size without causal claims.

Provide direct, unscripted Studio creation with an explicitly authored empty shot, not a generated script. Existing queued analysis/scripts and local Studio projects are the resume records. Apple authentication uses the established native Apple credential and Supabase ID-token exchange with nonce verification; production provider availability and entitlement must both be configured before exposing it. Google PKCE and all session storage namespaces remain intact. No production migrations are part of this increment.

Build27 implements Apple as a native-only platform capability. The production Auth
provider accepts the existing native bundle audience with nonce checks enabled;
web `providers.apple` remains false until its independent Services-ID/OAuth setup.
Creator-reported publication links bind an existing finished export and its
recipe revision; they never enter verified rankings or posting counts. Explicit
inspiration and publication drafts retain work without retaining generation
consent. Added recording slots contain authored empty directions and no media.

Build27 cache-stamp exception: `shared/creator-showcase.js` is consumed only by native code in this change; no served HTML or web entry point imports it. No served asset changed. The documented `[skip stamp]` exception avoids changing cache URLs across unrelated web pages. Plain cache-stamp consistency checks still run.

## Warm light native look and continuous takes — proposal, before implementation

Owner request, 2026-12-22. The native palette in `shared/design-tokens.json` moves to
the landing page's warm light look; `app.css`, its recorded hash and every web surface
are unchanged. Recording and full-screen video stay warm near-black.

Extend version-1 local Studio manifests with optional fields only: project `roll`
(id, start time, line order, state), take `rollWords` (engine, locale and actual
recognized words with file-relative times) and take `attempt` (roll id, source range,
heard text, score, complete). One continuous recording may be referenced by several
takes that share its immutable file; each has its own ID and belongs to one shot.
Existing readers ignore the new fields and existing projects need no migration.

Recognition stays on device. Attempts are aligned to the script's own lines;
incomplete attempts are retained and swappable but never picked automatically. The
score only ranks attempts at the same line by words heard, fillers and pauses. It is
not a quality, performance or virality measurement. A line without a complete attempt
is reported to the creator and refilmed alone. Source footage is never deleted or
rewritten. Interrupted rolls stay recoverable. No cloud table, API, web surface or
publishing behaviour changes; posting still finishes in the destination app.

## TikTok secret-name compatibility proposal — Build27 follow-up

Keep the uploaded Build27 source immutable and prepare this server-only follow-up
on a separate branch. Resolve TT_CLIENT_KEY/TT_CLIENT_SECRET as one canonical pair;
a partially configured canonical pair must fail closed rather than mix app
credentials with aliases. When neither canonical value exists, accept the existing
TIKTOK_CLIENT_KEY/tiktok_client_secret names and their explicit all-lower/all-upper
variants. Conflicting alias values fail closed. Never print or copy values.

Apply the same resolver to Display authorization/exchange/refresh/revoke and the
existing legacy refresh path. No scope, API-mode, vault-key, owner, protocol,
provider-offering or production-release gate changes. No production secret rename,
new key generation, migration or deployment follows from source compatibility.
