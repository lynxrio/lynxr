# Lynxr expansion status

December 20, 2026. This is an implementation and deployment inventory, not a claim
that all ten expansion phases are complete. New feedback-workflow candidate:
`codex/expansion-feedback-workflow`, based on PR42 `621d716fe5dd1bf907d4faef1a3cf8178eb4d809`.
Foundation remains `c731f3cf28c382ec9e85d2a08b12a85cdb43dbbc`.

## Build22 and production

Build22 signup source `b9fb062d44eb32b3747ea90d5e8d930652bd5848` remains on its
original `codex/native-signup-build22` branch. Expansion work has not installed,
uninstalled, uploaded or submitted any iPhone app, changed signing identities,
or touched Studio files. Existing camera, teleprompter, recording, editing and
export are preserved. A fresh signed Build22 archive, physical acceptance and
Apple recording are not established by these expansion tests.

A narrow production deletion guard from PR47 was deployed under the owner's
conditional deployment authorization. Exact source, pre/post definition checks,
permissions, anonymous REST refusal, advisor scope and rollback artifacts are
recorded in [the production receipt](docs/release/PRODUCTION_DELETION_GUARD_20261220.md).
No customer deletion, subscription cancellation, charge or entitlement change was
performed. No production migration history was invented. No Apple submission.
All other expansion deployments remain unverified/unperformed here.

## Current source inventory

| Work | State and evidence | Remaining gate |
|---|---|---|
| PR41 foundation / CML | Merged by owner into designated branch; existing official CML reader, consent/licensing checks and seven isolated provider-contract tests | Credentials, approved scopes and genuine provider validation; no live music feed, preview/export rights or scraping fallback |
| PR43 native export | Merged by owner into foundation; progressive export details, preparation/errors, existing native Photos/share preserved; synthetic actual-file verification harness | Representative physical export quality/timing; no fabricated resolution selector or universal performance claim |
| PR44 billing guards | Merged into foundation at c731; guards known Stripe subscriber states across plans and removes raw exception logging;74 isolated contracts | Edge production rollout and Stripe sandbox lifecycle validation; no StoreKit or new product/price |
| PR42 feedback privacy | Draft source621d716f; single normalization retains rating/context; exports exclude text, notes, email, URLs and search queries;10 regressions and real rolled-back RLS/deletion checks | Coordinated staging and production assets/schema; no real staff membership grants |
| New feedback workflow | Extends PR42: General/Billing/Account categories in web/native, assignment, related reports, private notes, revision CAS, retained in-memory drafts, account-change clearing, platform/priority/status/category filters | Hosted staff/browser acceptance and coordinated migration; no attachments, new automatic diagnostics or native install. See [workflow and tests](docs/release/FEEDBACK_WORKFLOW.md) |
| PR45 local audio | Draft37276912; local import, rights acknowledgement, waveform, trim, gain, preview and native mixing; actual synthetic export/decode verification and Simulator compile | Physical audio/camera/export/accessibility acceptance, review and later signed build. No licensed platform track downloading |
| PR46 publishing durability | Drafte913866c; fixture-only adapters, SQLite owner journal, claims/checkpoints/restart recovery, conservative uncertain outcomes;32 isolated publishing tests | Real provider OAuth/approvals, encrypted tokens, authorized hosting, tenant/Auth/RLS and production rate handling. Production mode remains rejected; no actual posts |
| PR47 deletion guard | Draft5aeca9b7, exact guard deployed separately;7 actual local SQL tests and exact-head CI green | Source merge/release tracking; provider reconciliation gaps remain. Emergency rollback reopens unresolved-subscription deletion |
| PR48 checkout reservations | Draft43928bfa stacked on PR47; owner reservations, durable uncertainty, service-only reconciliation;12 actual local DB/API tests plus7 deletion regressions and11 Edge fixtures | Not deployed or activated. Sandbox Stripe, legacy open-session reconciliation and support readiness; no timer reset of uncertain purchases |

## New feedback candidate validation

Passed:21 shared/dashboard feedback regressions with synthetic DOM/RPCs;7 actual
Postgres workflow regressions with exact migrations applied twice and rolled back;
existing feedback migration/RLS/retention/deletion regression; actual local Auth/
PostgREST and simultaneous staff CAS acceptance, with synthetic fixtures cleaned
up;73 shared/web parity regressions;143 mobile tests and typecheck; web source-link
and showcase regressions; local backend compatibility. Cache/parity and exact-head
CI must also pass before review. No real-browser/native-device result is inferred
from handler fixtures. Local security advisors report the preexisting mutable
search-path warning for public.touch_updated_at; new feedback routines pin paths.
Local CLI migration listing is informational; tests use explicit local SQL, not
fabricated migration-history entries.

## Remaining expansion work

- Feedback: optional attachments need a consented private-storage, owner/staff RLS,
  file validation and deletion/retention contract. Expanded script accept/reject,
  corrections, export and regeneration instrumentation require separate explicit
  consent/data-minimization review; current generation ratings are retained.
- Social: fixture contracts and durable queue exist, but no live authenticated
  publishing service is complete. Preserve OS sharing as the actual native fallback.
- Trends/music: reuse historical/taxonomy/ingestion work and the CML reader.
  Licensed observations, multi-worker caching/rate control, serving and full
  web/native Discover remain incomplete. Never present fixtures as live statistics.
- Performance analytics: authorized account/media metrics, timestamped outcomes
  and normalized comparisons remain unwired; correlations must not imply causality.
- Expert evaluation: reuse existing script harness, rights manifests and rubric
  work before adding evaluator roles, blind assignment, adjudication and agreement.
  Full portal and held-out genuine evaluations remain incomplete. No auto training.
- Trend-aware generation: preserve the existing generator/fallback and experimental
  flags. Approved retrieval, provider measurements, reranking and representative
  human quality evidence remain prerequisites; no accuracy result is invented.
- Payments: retain centralized server entitlements, existing grants and customer
  IDs. Native StoreKit/restore/server verification and actual sandbox lifecycle
  remain incomplete; credentials alone must never unlock purchases.

Credentials do not block local contract, safety and integration preparation.
Provider-specific scopes/redirects/approvals are in [API_REQUIREMENTS.md](API_REQUIREMENTS.md).
No paid enrollment, new commercial agreement, customer-data training or real social
publication is authorized by these tests. Gawin owns intake, Junsa prioritization,
Kevin remediation. Continue independent work in isolated drafts, then validate
hosted dependencies before enabling real transports.
