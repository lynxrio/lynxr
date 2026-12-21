# Durable checkout reservations — source candidate

PR44 prevents a known subscriber from buying another plan, but its read-before-
Stripe flow does not serialize two first purchases. This candidate adds one
service-only reservation per Auth owner and coordinates it with account deletion.
No payment, product, price, customer entitlement or production change occurred.

## Authoritative lifecycle

`begin_checkout_attempt(creator, plan)` locks the Auth owner row, rechecks the
billing ledger and reads the existing price. Exactly one claim can become
`initializing`. Competing same/different-plan requests see the same pending UUID.
Only the newly created claim may POST to Stripe, using that UUID as its idempotency
key and metadata. The browser supplies no price, customer or attempt identifiers.

The Edge Function verifies Auth through the existing server endpoint. Returned
session ID, mode, owner, attempt metadata, status, subscription ID and expiration
are validated before a reconciliation-only receipt is stored. URLs are returned
only from the approved Stripe checkout host and are never persisted. The existing
customer, managed-payment configuration, webhooks and entitlement resolver remain
independent. Portal actions keep their existing behavior.

A known session is retrieved read-only on a repeated checkout request. It resumes
only for the same plan/current price. Provider-confirmed `expired` becomes terminal;
the next explicit checkout request may reserve anew. `complete` blocks another
purchase until the **same subscription ID** has reconciled to canceled/refunded.
A delayed webhook, different old subscription, or missing billing row never
authorizes a new purchase. A stale attempt cannot mutate its replacement, and
terminal session states cannot regress.

A lost request/response becomes `unknown`. If the session ID is known, a later
request can reconcile it by GET; otherwise an authorized operator must locate and
verify the attempt at Stripe. There is **no automatic timeout reset**, blind POST
retry, failed-charge retry or inferred expiry. Database failure before reservation
prevents any provider POST; failure after reservation leaves it blocking another
purchase. The durable UUID supplements Stripe's idempotency retention; it does
not rely on a key remaining there forever. Contracts verified against current
[session creation](https://docs.stripe.com/api/checkout/sessions/create),
[retrieval](https://docs.stripe.com/api/checkout/sessions/retrieve) and
[idempotency](https://docs.stripe.com/api/idempotent_requests) documentation.

Account deletion locks the same Auth row. Pending/unknown/open attempts block with
the existing `active_subscription` error; complete attempts require the matching
billing record to be terminal or meet the existing safe scheduled-cancellation
rule. Only then are that owner's attempt, feedback and Auth rows deleted. An
Auth FK restriction supplies a second barrier. No-ID RPC and native cleanup/error
handling remain compatible. This does not resolve externally created subscriptions,
unknown historical customers, missing legacy events or provider-side changes made
outside this writer.

## Data and local evidence

`lynxr_checkout_attempts` contains owner/attempt/plan/price/session/subscription IDs,
enum state and timestamps. RLS has no browser/native policies; direct access and
the service RPCs are revoked from anon/authenticated. No email, card data, URLs,
credentials, raw exceptions or provider payloads are stored. Terminal rows persist
until replaced by a new owner-initiated checkout or purged by account deletion;
unresolved linkage is retained for reconciliation, not automatically evicted.

Canonical SQL: `supabase/billing_checkout_attempts.sql` and `delete_account.sql`.
Exact coordinated migration:
`supabase/migrations/20261220070000_serialize_checkout_attempts.sql`.

Tests:

- `python3 -m unittest discover -s tools/billing -p 'test_*.py' -v`.
- `node --experimental-strip-types supabase/functions/test_edge_billing.mjs`.
- `node --experimental-strip-types --test supabase/functions/test_checkout_concurrency.mjs`.

The fixed isolated Docker database installs the exact migration twice. Separate
Postgres connections race same/different-plan claims and account deletion. Test
Auth fixtures are synthetic, committed briefly for connection visibility and
registered for cleanup; temporary local price values are restored even if class
setup fails. The local schema/function installation remains as a checked-in test
contract. The earlier seven deletion-policy regressions use fully rolled-back
transactions. Real local PostgREST requests verify service receipts, void-response
compatibility and anonymous refusal; the Edge reader accepts both null and empty
void responses. None connects to a hosted database or Stripe. Edge transport tests
use stateful fixtures for delayed/lost responses, wrong-owner metadata, persistence
failure, open/complete/expired receipts, plan changes and default-off activation.

## Authorized rollout and rollback gates

This PR is **not deployed**. Checkout requires
`LYNXR_DURABLE_CHECKOUT_ENABLED=1`; absence disables checkout with503. Portal and
already-paid entitlement reads remain independent. Missing service RPCs fail closed.
Production activation still requires explicit owner authorization.

Before any activation, test in isolated staging with sandbox Stripe, including
real session retrieval/expiry, webhook delay, cancellation and duplicate requests.
Verify existing-price/customer mappings, managed-payment eligibility/API version,
hosted checkout domains, service grants, both clients' existing error handling and
operator access for uncertain attempts. Existing web errors remain generic and
direct users to Feedback; confirm the support/reconciliation procedure before
enabling paid acquisition. No new native purchase path or StoreKit claim is made.

For a separately approved production rollout: first install the new Edge writer
with its flag **off**, wait for prior unreserved requests to settle and reconcile
pre-existing open sessions/subscriptions, then apply the reviewed migration in an explicit transaction and
validate schema/grants. Only after those checks and owner approval set the flag1.
Do not enable an unreviewed historical writer during this sequence.

Rollback keeps checkout disabled and preserves the reservation table/deletion
guard until every unresolved attempt has provider-backed reconciliation. Do not
drop the table, reset unknown rows on a timer, cancel a real subscription or
restore the old unreserved Edge writer as an automatic rollback. A forward fix is
preferred; any production state mutation needs its own concrete approval. No
production SQL, charges, TestFlight or Apple submission is part of this work.
