# Concrete production remediation proposal

No production changes have been made in this recovery. Review this separately
from permission to upload/submit a native binary.

## A. Retention, deletion guard and complimentary entitlement functions

Apply only `supabase/migrations/20261217043745_appstore_feedback_retention_and_complimentary_access.sql`
to `esakjfogplfszievvabi` in its explicit transaction.
SHA-256: `253a8e33150372bd5c12f195e50ad84f421c3c24fbcaee43d26dd65b0b21b8a2`.

- Future owner-initiated account deletion purges that owner's linked feedback
  before auth deletion can detach it. No retrospective purge is performed.
- Non-Stripe complimentary/internal accounts can delete themselves. Stripe
  active/trialing/past_due accounts retain the stricter billing-safety guard.
- Existing service-only complimentary_pro grant records, if explicitly issued,
  confer Pro allowance/features for 30 days, then fall back to normal entitlement.
  Live paid plans retain precedence. No customer grants are issued by this SQL.
- No account, media, subscription, charge, payment-provider setting or customer
  billing record is created/deleted by executing the migration itself.
- Function execution permissions remain owner-authenticated or service-only as
  appropriate; no new staff/client access is granted.

Validation completed now: 20/20 isolated local backend tests; billing-guard fixture
test passed (nine states); no hosted customer account deletion was performed.
After approval, read back all three deployed definitions/ACLs, authenticate the
preserved review account read-only, and perform disposable-account checks only
with explicit owner authorization at the deletion step.

Rollback captured read-only from this production project before any mutation:
`/Users/sadius/.lynxr-builds/20261217/review/rollback-release-functions.sql`.
SHA-256: `785ccd57f8bb0d024e4f6f5ad902abaaa26840425968e5de65d7c31bee3bd683`.
Restoring definitions cannot restore accounts/feedback that users subsequently
choose to delete. The public privacy disclosure must match actual retention.

## B. Generation — separate rollout, not authorized by A

Build 20's native generation gate is compiled off. Public web writers have no
revision merge; simply enabling the native flag risks stale full-document writes.
The reviewed web/worker CAS implementations must be deployed together (or a
reviewed isolated request path supplied), then validated before a generation-enabled
replacement is uploaded. Do not ship a flag-only fix against current writers.

Before requesting this deployment's approval, prepare the exact file/commit
manifest, running worker baseline, existing web/worker rollback versions and
permission-bound end-to-end source input. The current source checkout is not proof
of deployment. No model experiment or benchmark is required for this rollout.

## C. Monetization and disclosures

No StoreKit exists. Native shares server entitlements with the web Stripe product.
Do not claim 3.1.3(f) applies merely because native has no checkout; a creator tool
does not obviously fit its listed VoIP/storage/email/web-hosting categories.
3.1.3(b) requires equivalent IAP for covered multiplatform purchases. US external
link permission in 3.1.1(a) must not be presented as a blanket exception to all
other payment rules. Owner must choose/approve the actual release business model
if remediation changes web subscriptions or who receives paid functionality.

Reconcile actual cloud collection with ASC privacy fields; publish reviewed native
Studio/feedback/AI/retention policy text through the authorized web release. Do not
state legal review or universal media licenses without evidence.
