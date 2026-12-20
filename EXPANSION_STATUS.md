# Lynxr expansion — implementation status

December 19, 2026. Current candidate: `codex/expansion-local-audio`, based on
foundation `c731f3cf28c382ec9e85d2a08b12a85cdb43dbbc`.
Source, synthetic verification and production functionality are distinct below.

## Branch and release state

| Work | State |
|---|---|
| Original native signup / Build22 | Original snapshot `b9fb062d` preserved. Distribution/physical acceptance was not reverified here. No phone installation or Apple submission performed. |
| PR41 audit / gated CML reader | Merged into its designated native-signup branch. Seven isolated provider contracts passed; no live TikTok authorization verified. |
| PR43 native export simplification | Merged into foundation. Fixed encoding details are disclosed, with existing preview/cancel/Photos/sharing retained. |
| PR44 billing guard | Merged into foundation at `c731f3cf`, after all five CI checks passed on exact head `99a1fd7f`. No deployment. |
| PR42 feedback correction | Open for review at `621d716f`, conflict-free against foundationc731f3cf. All five CI checks passed. |
| Local soundtrack | Separate Build23 source candidate in this branch; not a signed archive, TestFlight distribution or physical acceptance claim. |

No production deployment, hosted migration, customer charge, subscription change,
social publication or App Store submission occurred in this expansion work.
Existing development installations, Studio data and release archives were untouched.

## Existing functionality discovered and reused

| Area | Existing source / reuse | Remaining boundary |
|---|---|---|
| Auth/account | Supabase Auth; encrypted native sessions; email signup/confirmation/reset; owner deletion | Build22 physical registration/Apple recording require separate verification |
| Native media | AVFoundation Studio; immutable script snapshots; protected owner folders; take/trim/caption editing;1080x1920 export; Photos/share sheet | Physical speaker/mic, lifecycle, accessibility and export acceptance remain pending for the new candidate |
| Billing | billing.sql centralized my_plan/my_allowance; Stripe checkout/webhook; event ledger; complimentary/internal grants | StoreKit bridge absent. Simultaneous first-checkout concurrency still needs a durable pending-session contract |
| Plans | Seeded Free3/7days; Pro150/30days daily30; Max300/30days daily40 | Prices external to SQL; no new products/prices or customer entitlement changes authorized |
| Generation | Existing ASR, sampled visual/OCR reference analysis and Claude worker; owner revision checks | No new model training, model-quality claims or provider inference in this work |
| Social | insights-connect encrypted token lifecycle; platform_insights.sql; native sharing fallback | Older TikTok connector's guessed defaults remain gated; direct publishing is not implemented by OS sharing |
| Feedback | Existing consent envelope, INSERT-only creator access, staff RLS and deletion purge; reused prior feedback branch | PR42 remains separate from this audio candidate; no hosted migration or staff-role grants |
| Admin | Agency app.js with server is_staff/my_roles | Gawin intake, Junsa priorities/UX, Kevin implementation; actual staging staff access not supplied |
| Trends/music | Historical trend-intelligence branch, music_intelligence.py and official-provider prototypes | Research assumptions/simulated reports are not live observations or a licensed commercial corpus |
| Evaluation | Existing script-evaluation-release and multimodal ablation/rights tools | Approved real-meme corpus remains unverified; evaluation rights never imply training rights |
| Infrastructure | GitHub Pages, Fly worker, Supabase Auth/DB/Edge, existing CI | Production runtime not reverified or changed here; staging access remains required for deployment validation |

## Completed implementations

Foundation: read-only server CML reader using fixed official endpoints, client-token
refresh in memory, cache/filter validation, rate backoff, sanitized errors and
source-labelled rankings/history. Missing views/engagement remain null. No audio
preview/export licensing inferred and no fabricated replacement results.
See API_REQUIREMENTS.md for approvals, scopes and configuration.

PR42: inbox rows are normalized once; explicit normalized export input preserves
rating, stage/platform, app/build, generation/model identifiers and timestamps.
The standard export is metadata-only: prose, resolution notes, arbitrary references,
page URLs, email/owner fields and search query are omitted. Unconsented context is
not forwarded. Missing shared helper fails closed. Original text remains in the
staff inbox. This is an authorized pseudonymous export, not anonymization.
Ten regressions include the actual download payload and account-switch isolation;
CI includes those regressions and rolled-back migration/RLS/deletion tests.

PR44: a renewing/unresolved Stripe subscription cannot create another subscription
through a different-plan checkout. Active/trialing/past-due/paused/incomplete/unpaid
states are guarded; complimentary/internal grants stay separate. Raw exception
logging removed. Existing prices, customer IDs and entitlements are preserved.
74 isolated Edge billing tests passed, without real Stripe calls.

Local audio: explicit rights acknowledgement; local Files import;64MB/10-minute
bounds; measured64-bin amplitude waveform; native preview of saved trim; original
and imported volume; trim validation; removal without deleting imported originals.
The native mixer starts the trimmed soundtrack at video0, truncates at video end,
and never loops/stretches shorter tracks. Older projects retain their default
render path. No platform music download, third-party processing or cloud sync.

Audio storage uses owner checks, existing revision CAS, UUID-derived paths,
protected copies and damaged-manifest recovery. The existing picker validator
removes newly allocated cache copies on success/failure without deleting external
originals. Preview is paused during backgrounding, recording/import/export/share.
Camera/recording implementation and immutable snapshots are unchanged.

## Files and schema

Audio candidate changes: StudioMedia.swift, StudioStore.swift, LynxrStudioModule.swift,
studio/model.ts, service.ts, import.ts, audio.ts, AudioEditor.tsx, the project screen,
native/JS tests and parity/status documentation.

Optional `audioMix` is a backward-compatible addition to the local version1 Studio
manifest, proposed in docs/parity/ARCHITECTURE.md before implementation. No cloud
schema or RPC changes. PR42's separate additive feedback migration was tested only
in a rolled-back local transaction; no production database changes were applied.

## Verification

- 147 mobile tests and typecheck passed;73 shared tests, web link/showcase and local
 backend compatibility checks passed.
- Full native suite:18 cases,17 passed, one optional real-media case skipped.
 Three targeted audio/manifest tests also passed; repeated cases are not extra
 independent acceptance evidence.
- Full arm64 simulator app compilation and iOS JavaScript/Hermes bundle export
 passed using the locked dependency versions. No signed distribution build made.
- Actual native synthetic export independently decoded by FFmpeg:3.0seconds,
1080x1920,0.0second stream-start offset. Selected660Hz soundtrack dominated the
 muted440Hz source; the shorter soundtrack's tail was silent without looping.
 Export SHA256:79010fca38002d8f2836070dfbd2e50106e1a07de4069805bc2bf27178d58d8a.
- These are labelled synthetic media, not camera footage, real-meme quality results,
 perceptual lip-sync validation or an Apple review recording. Physical playback,
 recording, lifecycle and accessibility acceptance remain pending.

Private compiler/test/video receipts are under
`/Users/sadius/.lynxr-builds/expansion-audio-20261219/`; no customer media or credentials
were committed. A redundant dual-architecture simulator build was stopped; the
actual arm64 app build completed successfully with limited parallelism.

## Remaining independent work and external gates

Independent work remains: durable checkout-session concurrency, StoreKit/native
commerce bridge, full feedback categories/assignment/attachments, publishing queue
and adapters, Discover/analytics integration, expert-evaluation portal and gated
trend-aware generation. Existing research/evaluation branches must be reused where
appropriate; these features are not represented as complete.

External requirements: provider credentials and approved scopes/products, sandbox
purchase access and approved product mapping, authorized staging staff/project,
rights-cleared real clips and physical Crash QA. Missing credentials never produce
fake connections, tracks, metrics, purchases or publishing successes.

Rollback: candidates remain isolated/unmerged unless explicitly listed above.
No production state needs reversing. Future native updates require fresh Studio
backups/hashes and matching identity; never uninstall to repair signing. No final
Apple submission without the owner's confirmation.
