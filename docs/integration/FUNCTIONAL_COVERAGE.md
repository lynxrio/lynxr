# Operation Integration functionality coverage

This is a source/action audit, not a physical-device acceptance report. “Working
source” means implemented behavior exercised by contracts/tests or preserved native
source; it does not assert current hosted availability or current hardware QA.
The 44-frame desktop/Mac storyboard remains preserved under `src/preview`; its
simulated actions are restricted to development. Release routes use Auth, real
owner documents, queue states and native Studio. No new functional candidate has
been uploaded yet. Build 22 and TestFlight build 24 remain unchanged.

Integration base: `b476b0bc999c67bfc9e13c40186412b015ca3e2b`.
Resolved feature heads: PR42 `a2e9794a`, PR46 `4208e2a3`, PR47 `c5651ecc`.
All passed their remote checks; they are consolidated locally with PR50
`f614123e` without merging foundation or main. Foundation already contains
PR43/44/45; PR49 is preserved through PR42 and PR48 through PR47.
Desktop `051edb0bafaa3aca0e1bfd4c914acd2d97dbc9de` survives as transferred patch/
ZIP provenance, not as a fetched Git object. Original worktrees and rollback
artifacts have not been overwritten.

## Every storyboard frame and functional equivalent

| Frame | Redesigned state | Functional route/action | Status | Evidence / remaining condition |
|---|---|---|---|---|
| 1 | Ready | Static introduction / bundled mascot assets; dev storyboard retained | Partial | Marketing frames are preserved as design source; functional entry is native Auth. No simulated action is reachable in a Release root. |
| 2 | Creating | Static introduction / bundled mascot assets; dev storyboard retained | Partial | Marketing frames are preserved as design source; functional entry is native Auth. No simulated action is reachable in a Release root. |
| 3 | Content | Static introduction / bundled mascot assets; dev storyboard retained | Partial | Marketing frames are preserved as design source; functional entry is native Auth. No simulated action is reachable in a Release root. |
| 4 | Replaced | Static introduction / bundled mascot assets; dev storyboard retained | Partial | Marketing frames are preserved as design source; functional entry is native Auth. No simulated action is reachable in a Release root. |
| 5 | By | Static introduction / bundled mascot assets; dev storyboard retained | Partial | Marketing frames are preserved as design source; functional entry is native Auth. No simulated action is reachable in a Release root. |
| 6 | Scrolling | Static introduction / bundled mascot assets; dev storyboard retained | Partial | Marketing frames are preserved as design source; functional entry is native Auth. No simulated action is reachable in a Release root. |
| 7 | Blank pages | Static introduction / bundled mascot assets; dev storyboard retained | Partial | Marketing frames are preserved as design source; functional entry is native Auth. No simulated action is reachable in a Release root. |
| 8 | Remember | Static introduction / bundled mascot assets; dev storyboard retained | Partial | Marketing frames are preserved as design source; functional entry is native Auth. No simulated action is reachable in a Release root. |
| 9 | Spark | Static introduction / bundled mascot assets; dev storyboard retained | Partial | Marketing frames are preserved as design source; functional entry is native Auth. No simulated action is reachable in a Release root. |
| 10 | Less scroll | Static introduction / bundled mascot assets; dev storyboard retained | Partial | Marketing frames are preserved as design source; functional entry is native Auth. No simulated action is reachable in a Release root. |
| 11 | Less guess | Static introduction / bundled mascot assets; dev storyboard retained | Partial | Marketing frames are preserved as design source; functional entry is native Auth. No simulated action is reachable in a Release root. |
| 12 | Email | sign-in.tsx email/password signup and sign-in | Working source | Existing guarded Auth contract and unit tests; current physical regression pending. |
| 13 | Code | sign-in.tsx email confirmation/resend | Working source | Real email link confirmation, not invented OTP boxes. Real delivery depends on configured Auth mailer. |
| 14 | Name | onboarding.tsx profileSave + CreatorAvatar.swift | Working source | Owner CAS name/display-username and bounded 240px/48KiB JPEG avatar thumbnail save with error/conflict handling; physical photo-picker QA pending. |
| 15 | Hello | onboarding.tsx + homepage greeting | Working source | Actual saved name; no timer asserts profile creation. |
| 16 | Niche | onboarding.tsx niches | Working source | Zero to three allowlisted selections with deselection and persistence. |
| 17 | Goal | onboarding.tsx goals | Working source | Weekly target/consistency persisted; progress from tracked observations only. |
| 18 | Brand | brands.tsx + discover.tsx campaign review | Working source | Existing brand/campaign forms and reviewed-writer gate retained; optional onboarding detour. |
| 19 | Drag | inbox.tsx + ShareViewController.swift | Partial | Native link intake, owner epoch and offline queue implemented; App Group provisioning and physical host sharing pending. |
| 20 | Dropped | inbox.tsx confirmed sourceSave | Working source | Cloud save confirmed before local acknowledgement; source save never queues inference. |
| 21 | Beats | script detail / Studio shot plan | Partial | Real source speech/OCR/visual directions preserved; onboarding instructional animation not wired to actual calibration. |
| 22 | Practice | onboarding.tsx + VoiceCalibration.swift + voice-calibration.ts | Working source | Optional three-hook native recording and on-device timing; explicit local estimate save, separate opt-in summary sync via owner CAS, manual-overridable calibrated teleprompter default, and independent audio/local-summary/cloud-summary removal. Simulator storage/privacy tests pass; physical mic/speech acceptance pending. |
| 23 | Day one | index.tsx homepage | Partial | Actual profile, UTC goals, tracked posts, source hooks and navigation; final appearance awaits CTO input. |
| 24 | New video | create.tsx request form | Working source | Manual paste and brand selection use existing queue/consent/entitlements; no simulation success. |
| 25 | Reference | create.tsx reference review | Working source | Canonical source parser and explicit provider-processing permission retained. |
| 26 | Watching | library.tsx + scripts/[id].tsx real queue status | Working source | Status comes from worker document; retries/failure retain existing behavior, no timed transition. |
| 27 | Hook | scripts/[id].tsx actual hook / script editor | Working source | Only a completed source can supply content; original/adapted versions remain distinct. |
| 28 | Writing | library.tsx worker queued/running state | Working source | Polls actual owner workspace. Provider operation and hosted writer compatibility require separate live acceptance. |
| 29 | Script | scripts/[id].tsx + script editor | Working source | Existing CAS editing/pristine recovery and recording readiness preserved. |
| 30 | Three | Native StudioCameraView countdown | Working source | Real capture countdown, not storyboard timer. Current hardware verification pending. |
| 31 | Two | Native StudioCameraView countdown | Working source | Real capture countdown, not storyboard timer. Current hardware verification pending. |
| 32 | One | Native StudioCameraView countdown | Working source | Real capture countdown, not storyboard timer. Current hardware verification pending. |
| 33 | Record hook | StudioCameraView + StudioStore | Working source | Real native AVFoundation takes; permission/error and account fences retained. |
| 34 | Choose take | studio/[id].tsx take selection | Working source | Retake and choose recorded take; no generated recording receipt. |
| 35 | Next scene | Studio shot plan / capture route | Working source | Uses actual selected project shot and saved takes. |
| 36 | Record scene | StudioCameraView scene capture | Working source | Same native recording implementation, no fake automatic completion. |
| 37 | All filmed | Studio project review | Working source | Filming readiness derives from recorded takes; source files retained. |
| 38 | Edit | edit/[id].tsx + StudioMedia | Working source | Trim/order/captions/local soundtrack/native MP4 composition and recovery preserved. |
| 39 | Destinations | PublishSheet.tsx native share / Photos | Partial | OS handoff implemented; official API publishing remains disabled pending authenticated service/approvals. |
| 40 | Posted | No synthetic posted page in functional routes | Externally blocked | OS sharing is not publication. Only actual provider observations/receipts may support a published state. |
| 41 | Notifications | inbox.tsx + homepage pending analyses | Partial | Real queue/inbox statuses available; push notification authorization/delivery not integrated. |
| 42 | Videos | library.tsx + projects.tsx | Partial | Cloud sources/scripts + local projects/exports preserved; publication feed is separate, combined sort/folders incomplete. |
| 43 | Profile | settings.tsx + onboarding.tsx + connections.tsx | Partial | Actual account/preferences/deletion/feedback/connections; avatar and calibration source paths are integrated; physical acceptance and full evidence profile remain incomplete. |
| 44 | Limit | plan.tsx authoritative entitlement RPCs | Partial | Actual plan/usage and existing paid access preserved. StoreKit/restore/sandbox lifecycle not integrated; no charge controls exposed. |

## Navigation, forms and transition audit

- Auth: email/password, create-account, adult/terms agreement, confirmation link,
  resend, reset and private password entry retain the guarded transport. Google
  remains hidden in App Store release mode; no fake native OTP completion.
- Setup: name/username, max-three niches, weekly/consistency goals, adult attestation,
  optional analysis consent and next/previous step use owner CAS. Conflict reload
  preserves the draft and exposes current values for review. Optional brand/social
  routes do not force generation. Completion opens homepage.
- Home: creation, library, brands, profile, local Studio, inbox, connections, source
  viewer and source reuse navigate real routes. Save/unsave/dismiss persist through
  owner CAS. Metrics disclose tracked coverage/time; null stays unavailable.
- Inbox: refresh, save one/all, review and destructive discard operate on the active
  owner's captures. Partial/cloud failures retain unacknowledged items. No inference
  starts from link capture/cloud save. Signed-out or changed-epoch capture refuses.
- Social: real profile verification/tracking authorization, server-offered OAuth,
  status refresh, disconnect and confirmed profile removal reuse existing contracts.
  New TikTok connections use the official Display source candidate with explicit
  user-initiated synchronization and a bounded private snapshot. Home/connections
  show timestamped counts, actual source links, sample limits and missing metrics;
  no platform-wide trend, watch-time or provider approval is inferred. The shared
  strict projection and owner fences apply on web and native. Missing deployment,
  approved configuration or real authorization remains unavailable, not connected.
  Legacy Business grants cannot cross into the new Display family. Native SDK and
  real provider acceptance remain separate gates; see TIKTOK_DISPLAY.md.
  Instagram now shares atomic callback completion, revision-fenced refresh and
  signed-event revocation in source. Its provider protocol/DB checks are synthetic
  or local; no live Meta account analytics or publishing is claimed. Exact gates
  and configuration are in INSTAGRAM_LOGIN.md. Meta deletion callback/status now has a source/local candidate with first-grant withdrawal and refresh-race tests; real provider delivery, scheduled retention cleanup and policy review remain gated in META_PRIVACY.md.
  Private watching metrics and derived summaries now use atomic service writes
  and actual snapshot provenance; late background work cannot restore withdrawn
  data in local concurrency tests. Production activation is separately gated in
  PRIVATE_INSIGHTS_WRITES.md. This adds no validated meme/trend accuracy claim.
- Existing Library, script editor, generation, brands, campaigns, Studio, export,
  feedback, deletion and plan screens preserve their functional implementations.
  Their individual state anchors remain in the parity registry. Combined regression
  and compiler evidence must be refreshed before any new candidate upload.

## Remaining implementation and external gates

Kevin owns implementation/remediation/model evaluation; Gawin owns intake/annotation
triage; Junsa owns product prioritization and final homepage UX.

Native avatar/calibration implementation now includes local retention/deletion and teleprompter wiring; photo picker, real microphone/Speech and calibrated scrolling still need physical acceptance.

Not complete:
live approved provider authorization, native Login Kit SDK and publishing transports/receipts;
source performance/format evidence service; authorized expert annotation workflow;
StoreKit and sandbox lifecycle; Discord opt-in/roles/unlink; integrated media
polish and device QA. Existing research/taxonomy/provider/feedback/billing sources
must be reused before adding services. No permission to train on customer media.
No approved dedicated real-meme corpus has been verified.

No production deployment/migration, customer charge, social publication, main merge
or public App Review submission is authorized. Internal TestFlight is authorized
only after the functional candidate is validated and the next build is checked.

## Phase 15 — platform approval

Owner authorized functional TikTok/Meta developer review submissions, including
Direct Post audit and Advanced Access where applicable. Existing-app inventory,
configuration, test accounts, authentic demonstrations and exact permission
justifications are tracked in PLATFORM_REVIEW.md. No preview submission is allowed.
Public Apple release remains separately blocked pending owner confirmation.
