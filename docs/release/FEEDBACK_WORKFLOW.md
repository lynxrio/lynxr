# Feedback assignment and privacy workflow

Source candidate stacked on PR42 (`621d716f`); not deployed. Reuses its consented
v1 feedback envelope, INSERT-only creator boundary, staff-only RLS, retention and
metadata-only export. No new staff memberships, automatic diagnostics, attachments,
private media uploads or training permission.

Both web and native intake add General, Billing and Account categories. Native
camera, teleprompter, recording, Studio editing and export sources are unchanged.
The accepted Build22 source branch is separate and preserved; these changes are
for a later reviewed build, with no installation or App Store submission.

## Staff workflow

Gawin owns intake/triage, Junsa product priorities/UX, Kevin technical remediation.
Existing authorized staff can assign reports to another existing staff member,
link a related report UUID, record private triage/resolution notes and update
priority/status. The directory exposes bounded labels and IDs only, never Auth
metadata or email. Empty labels fall back to a short staff ID. Labels and membership
must be verified by the operator; this change does not create real team accounts.

Every update checks its original row revision. Another staff member's update or
assignment/link cleanup invalidates stale writes. Drafts survive filters, refresh,
other-row saves, conflicts and transport errors in memory. They are cleared on
logout/account changes and are not persisted to storage. Stale drafts are retained
for copying or explicit discard; they are never silently rebased or merged.

Category, priority, platform and status filters use actual report metadata;
missing platform remains explicitly unknown. List/search/counts cover at most200 loaded reports. This is not a complete-corpus
analytics system. Private notes, assignee IDs/labels, related reports, free text and
search queries are excluded from JSON exports. Rating and permitted consented
generation/model/app/build metadata are retained through one normalization pass.
The existing offline review tool consumes this metadata-only dashboard download
directly and prints fixed category/stage counts. It also retains authorized legacy
raw-array compatibility; filters, notes and arbitrary values are never echoed.
Five review regressions include the actual shared JavaScript exporter → Python
review path, malformed wrappers and adversarial PII-shaped fields.

## Migration and activation

1. Review PR42 plus this change together. Verify the existing staff-only policies
   and deletion policy on the intended environment; preserve its billing guard.
2. Apply prerequisite `20261217171500_feedback_triage_and_resolution.sql`, then
   `20261220173054_feedback_assignment_and_categories.sql`, transactionally in
   staging. **The prerequisite also contains an older deletion function: a hosted
   apply must retain or reapply the PR47 production guard in the same transaction
   and verify its definition and grants before commit. Never apply that older
   function over the production guard.** The canonical latter source is `supabase/feedback_workflow.sql`.
   Neither migration grants staff membership. Back up the current function
   definitions and schema before a hosted rollout.
3. Deploy matching web assets and uniform cache stamp together. The new staff
   dashboard is read-only when v2 directory/revision fields are missing. After
   migration, old staff update clients receive `client_update_required`; they
   must refresh. Creator inserts and older native envelopes stay compatible.
4. Verify real authorized staff directory, assignment, related links, conflict,
   resolution, denial/revocation, creator insert, logout and metadata export in
   staging. Confirm actual operator identities/labels privately. No customer
   feedback should be copied into test fixtures.
5. Only then schedule coordinated production migration/assets and smoke tests.
   Production baseline currently lacks these staff RPCs; the foundation branch
   also contains unrelated unreleased work. Do not deploy that whole branch just
   to activate this feature or overwrite the newly installed deletion guard.

Rollback should disable staff writes and preserve report data. Do not drop new
columns or silently restore a revisionless writer while new clients remain active.
Old intake remains available; legacy clients can still insert their known envelope.
No timer or job purges linked reports; existing detached retention cleanup remains
explicit and staff-only. Owner deletion still purges linked feedback.

## Validation boundaries

Passed:21 feedback shared/dashboard regressions,73 shared parity regressions,143
mobile tests plus typecheck, existing feedback SQL/RLS/retention tests, web
source-link/showcase checks, backend compatibility and cache/parity checks.

Tests exercise the actual shared contracts and dashboard JavaScript handlers with
synthetic DOM/RPC fixtures, including concurrent account loads, A→B→A/logout,
CAS responses, retained drafts, disabled forms, escaping and metadata exports.
They are not a real-browser or physical-device acceptance claim.

Seven actual Postgres regressions apply the exact migrations twice inside each
rolled-back transaction. A separate real local Auth/PostgREST test installs the
schema in the fixed disposable local stack, briefly commits synthetic accounts,
memberships and reports, and removes them in `finally`. It races two independent
HTTP staff updates from revision1 and requires exactly one winner; it also checks
creator/anonymous denial, trigger reset, directory projection, resolution and
membership revocation. Credentials remain in memory and are never printed.

Security advisor WARNING for preexisting `public.touch_updated_at` mutable search
path is separate from the new pinned-search-path feedback functions. No claim of
an entirely clean existing database is made. Hosted staging, native UI/device and
actual operator acceptance remain release gates.

## Separate browser verification

Actual in-app browser interactions against a loopback-only fixture at source
`5da97e3b15d526f4850ba9376ff62f2cf90a04e0` verified filtering without draft loss,
assignment/related-link save display, another report's retained draft, concurrent
refresh with disabled stale Save, and explicit discard showing refreshed text.
The actual JSON download retained consented build metadata while excluding prose,
notes, assignee/link identifiers and the search query. The page was prominently
labelled synthetic and used actual dashboard handlers/styles with fixture RPCs.
This is browser/DOM evidence, not hosted authorization or physical-device evidence.

Private fixture and sanitized receipt:
`/Users/sadius/.lynxr-builds/feedback-workflow-browser-fixture-20261220`.
The initial fixture's delete-button helper had a wrong signature and was corrected
before successful checks. An empty search correctly produced no export; a subsequent
nonempty export was downloaded and inspected. Test fonts/favicon were not copied,
so full visual typography and native accessibility are not claimed. The temporary
server was stopped and browser tab closed after verification.

All six CI checks passed at that implementation head. Later documentation/test
commits require their own exact-head checks; this receipt is not a CI bypass.
