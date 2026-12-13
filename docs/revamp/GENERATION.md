# Shared generation submission — unmerged implementation

Web and native now execute the same source-intake and queue constructor in `shared/product.js`. Native submits through its existing owner-only creator document and timestamp CAS. It no longer submits new work to the separate optional mobile RPC queue. This draft changes no production database, deployed service, billing policy or physical app.

## Request and authority

The stable request ID becomes the adaptation ID. `generationRequest` records version 1, canonical URL, owned brand/null, the `content-processing-v1` consent policy and confirmation time. It contains no token, owner override or entitlement grant. A repeated accepted request returns its original job, including after completion. Changed source/brand under the same ID fails closed. Recovery of an accepted request moved to Trash is explicitly blocked for review; nothing is resurrected. Another request for the same non-error source and brand returns the existing job. Original and brand adaptations remain distinct.

The URL-only rule reuses the web/worker `pipeline/link_shapes.json` fixtures, including full Instagram codes, older valid ten-character codes, TikTok video IDs and share links. Recognized HTTP and scheme-less links become HTTPS; credentials, deceptive hosts, multiple URLs, profiles and cut-off links are refused. No provider redirect is resolved, no media accessibility is inferred, and tracking query strings are omitted. Legacy unsupported records remain readable.

The worker still validates sources, claims work and calls service-only charge/refund RPCs. The read-only local compatibility check now verifies the revision trigger and that anonymous/authenticated clients cannot execute those RPCs. Queue acknowledgement is displayed as queued, with a worker-waiting state; it does not claim a generated result or successful inference.

## Consent, recovery and release

Web asks for the source, intended brands, rights and provider-processing consent in a bounded accessible dialog. Queue is disabled until checked; Cancel keeps the input without queuing. Native uses the same consent text, resets consent when source/brand changes, fences completion against account changes, restores pending requests before allowing a new submit, and shows a real busy indicator.

New native durable requests carry `contract: creator-v1`. An older unmarked pending request stays in storage and is blocked from being submitted to a different queue. The native list uses brands from the same creator document. Optional mobile-snapshot outages do not control this queue's availability.

Local isolated builds can exercise the contract. Production builds require `EXPO_PUBLIC_CREATOR_QUEUE_RELEASE=reviewed-v1`, which remains **unset**. All revised web/worker writers from #32 must be released together after review before that build gate is set. The gate grants no permission or allowance and cannot establish provider health. No paid inference has run as part of acceptance.

## Executed verification

- Shared tests execute browser and native JavaScript against worker URL fixtures, preserve unknown fields, exercise idempotency after completion, source/brand deduplication, original intent, ID collision, Trash recovery and consent/ownership failures.
- Native SDK tests cover the shared queue, accepted-request recovery, concurrent profile edits, bounded CAS retries, account changes, legacy requests and foreign brands. Existing native regressions remain separate.
- Real local Auth/PostgREST/RLS: native queues exactly one request into the web worker document and recovers it. A disposable **synthetic contract processor** exercises the actual Python revision helper with a concurrent profile edit. Native reads the labelled synthetic completion through its regular SDK and shared recording-readiness rule. No source fetch, model call, charge or refund occurred. These ephemeral fixtures are removed by the harness.
- The existing worker link/refusal/retry suite passes. Its stub now supplies the current creator ID/revision response shape instead of an obsolete data-only response.
- Actual web dialog at 390×844: x16, width358, y222.94, height398.12; opaque `rgb(42,43,49)` background; both buttons48px. Queue disabled before consent and enabled after. Cancel retained the URL; local Postgres confirmed zero jobs for that source after browser acceptance. Screenshots were displayed in the chat; browser screenshot-file export remains blocked by the earlier security-policy restriction and was not retried.

Simulator Release acceptance now passes: consent is required, the normal SDK queues the source, the detail shows a real queued/worker-waiting state, relaunch retains exactly one original row, and repeated attempts deduplicate the same source. See [receipt](generation-evidence.json) and native screenshots in `screenshots/native-generation-*.png`. Final result: `mobile/.build/shared-generation-final.xcresult`, one test, 50.442 seconds. The initial two test failures were incorrect accessibility-label assertions, corrected against the actual hierarchy. Production worker/model quality, paid billing/refunds, fresh physical recording, legacy pending-request reconciliation and a guided conflict resolver remain release gaps. Native build 11 remains on the physical iPhone; this draft has not been installed there.
