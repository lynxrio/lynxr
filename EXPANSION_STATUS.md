# Expansion consolidation — December 21, 2026

This branch reconciles PR47 deletion protection and merged PR48 checkout
serialization with expansion foundation b476b0bc, which already contains PR43
export, PR44 billing and PR45 local audio. Feedback PR42/49 and publishing PR46
are reconciled separately; they are not yet part of this branch. Source integration, local tests, provider approval and
production deployment remain separate evidence stages.

| Area | Implemented source / evidence | Remaining boundary |
|---|---|---|
| Auth / native media | Existing email registration/verification/auth, account deletion, native camera/teleprompter/recording/editing/export and local audio retained | Physical acceptance of later functional redesign remains separate |
| PR42 + PR49 feedback | Single-normalization metadata exports, consented categories, staff-only assignment/notes/related reports and revision-safe updates | Hosted staff/browser acceptance and coordinated migration/assets rollout; no staff access grants |
| PR43 / PR45 | Native export simplification, local soundtrack import/trim/gain/preview/mixing | Existing synthetic AVFoundation tests do not establish physical camera/audio acceptance |
| PR44 billing | Existing cross-plan Stripe subscription guards retained | No native StoreKit or new charges/entitlements introduced |
| PR46 publishing | Separate fixture-only adapters and durable owner journal | Provider credentials/approvals, authenticated live transport and real publication remain incomplete |
| PR47 + PR48 billing/deletion | Separate unresolved-subscription retention and serialized checkout proposal | Merge/release reconciliation, Stripe sandbox lifecycle and rollout remain separate |
| Social / analytics | Existing encrypted insights token lifecycle and official CML reader reused | Approved provider configuration and measured ingestion; no fixtures presented as live metrics |
| Redesign | Desktop051edb0 patch preserved on separate PR50, with internal TestFlight1.0.1(24) | Its 44-frame tour is simulated and must be integrated with functional routes before a customer release |

Build22 source b9fb062d44eb32b3747ea90d5e8d930652bd5848 and existing installed
apps/Studio files remain untouched. No signing, phone update, production change,
new customer charge, public submission or main merge is performed by this
consolidation. The narrow previously deployed PR47 deletion guard is recorded
separately in docs/release/PRODUCTION_DELETION_GUARD_20261220.md; this is not a
claim that the other expansion migrations were deployed.

Feedback contract, privacy, retained-draft and rollout details remain in
[FEEDBACK_WORKFLOW.md](docs/release/FEEDBACK_WORKFLOW.md). Existing local audio
verification artifacts remain under ~/.lynxr-builds/expansion-audio-20261219/.
Only executed test results may be reported as passed; provider/physical acceptance
must not be inferred from local fixtures or source flags.

Gawin owns feedback intake, Junsa product/UX, Kevin technical implementation.
Official OAuth scopes/redirects/approval gates remain in API_REQUIREMENTS.md.
Do not add customer training, unapproved media processing or direct posting as
part of consolidation. Native OS sharing is distinct from provider publication.
