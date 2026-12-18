# Format-to-script — bounded internal integration (PR B)

This change depends on Creator Studio (PR A), which remains independently usable.
No research branch is merged. The stable `manual-format-v1` role/hook/delivery
vocabulary is taken from PR #16 `formats.py` at b2c922f; its permission/missingness
rules and `intelligence.py` limitations inform this contract. No licensed real
Reel, annotation, counter or private workspace is copied into the mobile bundle.
Research review rights are not assumed to authorize commercial video reuse.

`catalog.json` is shared, versioned **synthetic authored design**, not measured
video structure. Fields include identity/provenance, hook, ordered beats, delivery,
pacing, visual structure, product entry, reveal, CTA and audience/niche. Unknown
fields remain null. Beat seconds are design targets. Performance is null and the
library has no predictive ranking. A future `PerformanceEvidence` interface takes
source/definition-separated, age-comparable, timestamped observation IDs and
permission references; this prototype does not manufacture those inputs or scores.

## Creator flow

In the labelled local Debug app: Format Library → inspect a design and its rights/
limitations → select an existing owned brand → acknowledge the synthetic demo →
Create labelled brand-script demo → Creator Studio. The resulting source snapshot
contains the request/format/brand provenance. It is a **synthetic editable fixture**,
not model output, source extraction, real performance evidence or a production job.
It does not charge allowance or write `lynxr_creators.data`, jobs or research data.
Brand descriptions are not promoted to verified factual claims; the demo supplies
an explicit placeholder for the creator to correct before recording. This is not
proof of the real generator or claim safety. The native demo takes/exports remain
account-scoped and local through the existing studio service.

The first template may be demonstrated with the disposable local brand created by
`python3 mobile/tools/format_seed.py`. No private creator record is used. Build the
branch normally with the same native modules as PR A, or run its JS bundle in the
existing matching Debug binary. The demo action is unavailable outside the
explicit local Debug environment; descriptive format browsing remains available.

## Existing-generator adapter

`mobile/backend/format_adapter.py` is a bounded, **unconnected** adapter. It accepts
only known format IDs/versions and compares the owner and brand snapshot against
separately supplied server-resolved context. Both staging and inference approvals
are required; mobile request fields cannot grant them. There is no endpoint,
queue activation, credential loader, import-time model client or deployment.

An approved future runner can inject the existing pipeline module/client. The
adapter passes its **unchanged ADAPT_SYSTEM and ADAPT_SCHEMA** to `structured`,
keeps `thin_script`, applies the existing pure `script_checks.tidy`, and reports
hook/CTA repetition, obvious unbacked tokens, escaping and placeholders. It does
not fabricate a source transcript, has_speech measurement or observed duration to
fit the legacy source-video prompt. Its bounded user message explicitly states
that the format is authored and has no observed video/performance support. The
production generator and its prompts are unchanged.

Obvious unsupported offer tokens block display; that detector is incomplete.
Human factual/rights review remains required. No source-relative length/timing,
visual agreement, future reach or causal effect can be assessed without relevant
evidence. An actual provider invocation has **not** been run. Integration into an
approved nonproduction queue, charging/idempotency and mobile result display are
part of PR C's authorization gate, not quietly added here.

## Tests and staging gate

- `npm --prefix mobile test` includes format eligibility, null evidence, brand
  tracing, absence of copied product claims and fixture/staging separation.
- `python3 -m unittest mobile.backend.tests.test_format_adapter -v` uses an
  injected stub and actual production constants parsed without importing the
  side-effectful pipeline module. It checks unchanged constraints, no call before
  approvals, owner/brand/version scope, rejection of extra source dialogue,
  obvious unsupported offers and empty/thin output. No network/inference occurs.
- Existing local DB tests stay separate; no SQL migration is added by PR B.

PR C cannot run yet: obtain an explicitly approved staging project and schema/RLS
review, synthetic test account, licensed source with extraction permission and a
bounded model budget. For source URLs, exercise PR #17's opt-in extraction worker;
for authored formats, review/wire this adapter only in staging. Record actual
status transitions, source extraction where applicable, script fields, one-time
allowance charge/refunds, explicit retry and mobile display. Preserve request IDs
and distinguish unavailable media from model errors. Do not deploy or connect
production as a shortcut. No App Store enrollment, TestFlight or submission.

[Observed verification and exact limitations](VERIFICATION.md) includes the actual
simulator format-to-Studio screenshot, 28 mobile tests, 17 backend tests and the
30-script repository gate. It separates fixture, native and provider evidence.
