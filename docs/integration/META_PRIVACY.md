# Meta privacy callback candidate

Source and named disposable local evidence only. No hosted migration, credential
change, Meta configuration, real provider callback or developer submission. This
implements the callback/status contract described in [Meta's data-deletion
reference](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/data-deletion-callback)
and [signed-request fields](https://developers.facebook.com/docs/reference/login/signed-request).
The intended Instagram app's actual signing credential and app-scoped ID mapping
must be demonstrated with app-role accounts before activation. A generic Facebook
App ID cannot be assumed equivalent to an Instagram professional-account ID.

## Requests and data boundary

- POST `<approved-backend>/functions/v1/insights-connect/ig-delete`: bounded
  URL-encoded signed_request, verified HMAC-SHA256, string app-scoped user_id,
  issued_at seconds. Exact retries return the same opaque confirmation code/URL.
  Unavailable storage returns 503 and no acknowledgement of completion.
- POST `.../ig-deauth`: same verified subject-withdrawal transaction, no receipt.
- GET `.../ig-deletion-status?code=<opaque-code>`: completed/expiry and deletion
  scope, no customer identifier, raw payload, token, request hash or counts.
  Invalid/expired codes have the same generic 404; storage failure is 503.
  No remote assets, analytics, CORS or caching; strict CSP and no-referrer.

A service-only transaction purges matching credentials, private figures, associated
provider process metadata and derived watch summaries. It retains independently
submitted public tracking and unknown nonprivate summary fields. Separate Lynxr
account/profile, user-authored scripts and local Studio files are not erased by
this provider-specific request. New future Meta-derived stores must extend this
inventory and its deletion tests before activation. This is not permission to
train on customer content or to delete a reviewer's entire Lynxr account.

## Race and receipt handling

The event and Instagram completion share a keyed subject advisory lock before
Auth/profile locks. A minimal tombstone blocks an older in-flight first callback
without needing a persisted grant-to-owner mapping. Callback metadata carries the
subject digest service-side only; it never enters a client receipt. Provider
whole-second timestamps are conservatively interpreted through the end of that
second. An authorization explicitly begun later can reconnect.

Refresh rotates grant_revision without renewing consent. The deletion transaction
reads its current revision under the grant row lock, so an in-flight refresh cannot
escape deletion. A later explicitly initiated connection is protected by private authorization_started_at copied from its state. Exchange completion time alone is not new consent. Legacy grants lack their original attempt timestamp and fall back to connected_at; this uncertainty requires acceptance review and no historical backfill is invented. No external
HTTP runs under these locks. Receipt insertion and revocation commit together;
a conflicting/failed receipt write rolls back the entire transaction.

The confirmation code is standard HMAC-derived from the verified request digest
and app identity using the app secret. Only its SHA-256 digest, the request digest
and dates are stored. Subject tombstones store a domain-separated HMAC under the
existing vault key, cutoff and expiry; no raw provider ID or owner reference.
These pseudonymous digests are privacy data, not a claim of anonymization.

## Activation and retention checklist

1. Review/apply the additive social_display.sql changes in an explicitly authorized
   environment, preserving the private-write guards in social_insight_writes.sql.
   Deploy the full insights-connect directory and shared modules with JWT gateway
   verification off; the callback performs its own signature verification. There
   is no fallback to an older function missing subject metadata or atomic RPCs.
2. Configure the exact callback/deauthorize URLs in the existing verified app.
   Use the intended Instagram App ID/Secret, valid INSIGHTS_TOKEN_KEY and approved
   HTTPS backend base; do not paste secrets into review evidence or source.
3. Receipts/tombstones expire at 30 days. Each callback/status lookup purges expired
   rows. Before activation configure a daily, monitored service-only call to
   purge_expired_meta_privacy(), with alerts on failure and an owner for cleanup.
   Concurrent cleanup is nonblocking: retry a busy sweep and verify expired-row counts. No scheduler was found/created or deployed; opportunistic cleanup alone does
   not guarantee physical removal at the deadline. Verify production-sized query
   cost/lock behavior and indexes. Confirm the retention text with the owner.
4. Drain/cancel outstanding OAuth states before changing the vault key or app
   identity, so a state cannot cross subject-key epochs. Do not merely replace
   the key with active exchanges. Existing receipt lookups survive app-secret
   rotation; old signed retries must authenticate under the currently valid
   provider secret. No automatic key/secret rotation is implemented here.
5. Verify API gateway/hosting logs do not retain signed bodies, credentials or
   receipt query capabilities. Application code logs none of them. Confirm
   infrastructure logging, backup retention and privacy disclosures separately.
6. With authorized professional app-role accounts, trigger authentic revoke and
   delete events, verify lossless identifier correspondence, read the real status
   page and confirm grant/private-data removal. Exercise concurrent refresh,
   retries and a later explicit reconnection. Do not submit synthetic fixtures as
   the provider demonstration. Analytics/publishing serving remain separate work.
7. Preserve the new guards on rollback. An older Instagram completion missing the
   subject digest must fail closed. Do not drop tombstones, receipts or privacy
   protections to restore an old worker/function. No production execution is
   authorized by these candidate source instructions.

Local evidence: seven no-network signature/route cases; thirteen PostgreSQL/API
cases, including actual local PostgREST and concurrent row-lock behavior. Existing
provider lifecycle, vault, private-writer and client regressions remain covered in
VERIFICATION.md. No physical-device or real Meta acceptance is inferred.
