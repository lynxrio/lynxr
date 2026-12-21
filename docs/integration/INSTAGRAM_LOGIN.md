# Instagram Login hardening candidate

This increment reuses insights-connect, the existing private grant/state tables
and owner profile verification. It is source and local evidence only: no hosted
migration, credentials, app configuration, authorization or review was performed.
The Meta developer inventory remains blocked on owner authentication.

## Implemented boundary

The official server protocol uses Instagram App ID/Secret, the exact HTTPS
callback, and only instagram_business_basic plus instagram_business_manage_insights.
Short-token and long-token exchanges validate actual types, permissions and expiry.
No missing expiry becomes an invented 60-day grant. Provider responses have a
one-megabyte bound, explicit timeout and refused redirects; raw errors, URLs and
credentials never enter logs or creator receipts.

The /me app-scoped id and authorized username must match the exchanged grant and
state-bound verified profile. The separate professional-account user_id is not
substituted for an app-scoped OAuth/deauthorization identifier. Version v25.0 is
retained from the existing connector; exact real response shape/ID semantics must
be confirmed with app-role testers before activation or review.

Both providers now share service-only complete_insights_connect with strict
API/platform and metadata checks. The existing complete_display_connect signature
remains a wrapper. Claimed callback state survives external HTTP until atomic
Auth/profile/state-locked completion. Disconnect/profile removal beats a late
callback; a replacement grant cannot be revoked as failed-callback cleanup.

Instagram refresh respects the provider's minimum 24-hour token age. A private
single-flight claim and grant-revision compare-and-swap precede confirmed encrypted
persistence. Confirmed rate limits release the claim for later retry. Lost refresh
or save outcomes require reconnection; they never return unconfirmed plaintext
or automatically repeat an ambiguous request. Definitive token rejection uses
revision-conditional revocation and the existing private-data deletion trigger.
New/refreshed grants use an instagram-v25 key-ID namespace that an older function
refuses during rollback. Existing untagged grants retain compatibility and move
into the guarded namespace only after a confirmed refresh. No key is changed.

Deauthorization accepts bounded, signed URL-encoded requests with an app-scoped
string ID, the supported algorithm and valid issued_at seconds. A retryable
database failure is not acknowledged as deletion. The SQL boundary rechecks the
revision and event cutoff, preserves later grants/authorization attempts, and
deletes private figures for the matching grant. Provider timestamps have only
whole-second precision; ordering within that second is not established. Actual
Meta payload compatibility and replay behavior remain app-role acceptance gates.
A separate source-only /ig-delete callback and opaque /ig-deletion-status receipt now reuse this boundary; see META_PRIVACY.md. Both need actual provider acceptance before activation.

## Exact activation checklist

1. Sign into the existing Meta developer account and inventory its apps. No
   existing App ID or business verification has been verified; do not duplicate
   an app or invent business/legal attestations.
2. In the intended Business app, use Instagram API with Instagram Login and its
   Instagram App ID/Secret, not an unrelated generic Meta app credential. Add only
   authorized professional tester accounts; their private sign-in is manual.
3. Configure the byte-identical `/functions/v1/insights-connect/ig` callback on the
   approved backend base and `/functions/v1/insights-connect/ig-deauth` deauthorize
   URL, plus `/functions/v1/insights-connect/ig-delete` as the data-deletion callback. The candidate defaults to no trailing slash. Production is not deployed.
4. Configure IG_APP_ID, IG_APP_SECRET, INSIGHTS_TOKEN_KEY and any exact optional
   IG_REDIRECT_URI in an authorized secret manager. Do not copy values into chat,
   the repository, review recordings or client binaries.
5. In an authorized nonproduction environment apply platform_insights.sql then
   social_display.sql before deploying the reviewed function. The middleware must
   allow anonymous OAuth/deauthorization delivery; function routes enforce their
   own creator Auth, claims, service credentials and signature checks. Deploy the full function directory and shared modules, not a single pasted file. Configure/monitor daily purge_expired_meta_privacy cleanup before activation.
6. Exercise actual grant/deny, identity matching, expiry/refresh, disconnect and
   delayed deauthorization with professional app-role accounts. Confirm the
   existing insights worker returns only supported metrics and null for missing
   data. Account/media insights UI and publishing still need their own completed
   serving integration; this hardening does not establish analytics or publication.
7. Provide an accurate deployed privacy policy, data-deletion mechanism, authentic
   permission demonstrations and owner business/legal attestations. Do not submit
   Advanced Access for previews or unsupported permissions. The deletion callback/status candidate is locally tested; authentic provider delivery and its real app-scoped ID still need verification.

Official contracts checked: [Business Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login),
[account identifiers](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/get-started),
[insights permissions](https://developers.facebook.com/documentation/instagram-platform/insights),
[signed-request fields](https://developers.facebook.com/docs/reference/login/signed-request),
and [data-deletion contract](https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/data-deletion-callback).
