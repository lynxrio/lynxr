# Social integration requirements — verified 2026-12-08

This is a configuration/approval matrix, not a claim that Lynxr has platform
approval. No developer-app identifiers have been supplied in this session. The owner
confirmed that both social apps are installed but approved disposable accounts
are unavailable. No social token, API upload, public hosting,
OAuth redirect or production backend is enabled by this increment.

## Instagram

[Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login)
supports professional business/creator accounts without a linked Facebook Page.
Use `instagram_business_basic` and `instagram_business_content_publish` for that
setup; personal accounts are not eligible for this API.

[Business Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login)
requires exact registered redirects, server code exchange and server-held secret.
Long-lived Instagram user tokens last 60 days; refresh valid tokens after their
first 24 hours. Handle denial, expiry and revoked grants as disconnected. Standard
Access covers configured app-role/test accounts; external accounts need Advanced
Access through App Review.

The current docs also offer [Unified Login authentication](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/authentication)
with a configuration ID, business-scoped SUAT and configuration-dependent expiry.
Do not mix that token/host/identity model with Instagram Login. Its
[permissions](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/permissions)
use `instagram_basic`/`instagram_content_publish`; external clients require
Advanced Access and Live mode. Select and register one setup before wiring auth.

[Publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing)
uses a REELS container, processing-status checks, then media_publish returning a
media ID. Instagram Login needs provider-fetchable media hosting; resumable
uploads are documented for Facebook Login for Business. Obtain separate consent
before exposing even a temporary media URL; use narrow expiry and retention.
Do not mark container creation or transfer as publication. Query live publishing
limits rather than hard-coding conflicting guide limits. System sharing cannot
force a Reel destination or establish a media ID. Stories is a different flow.

[Media insights](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights)
are account/media/permission dependent; missing/unsupported metrics remain unknown.
The detailed insights reference was unavailable through the documentation reader;
endpoint-specific metric eligibility must be rechecked before implementation.
No insights access or engagement measurements are implemented here.

## TikTok

[Login token management](https://developers.tiktok.com/docs/en/oauth-user-access-token-management)
currently documents two-hour access tokens, 180-day refresh tokens and refresh
rotation. Use returned expiry fields, not fixed lifetimes. Server exchange,
refresh and revocation; keep tokens and client secret off the phone. Treat
revocation/invalid grants as requiring reconnection, not an automatic retry loop.

[Share Kit for iOS](https://developers.tiktok.com/docs/en/share-kit-ios-quickstart-v2)
requires a registered client key/product, universal-link callback, installed SDK
and Photos access/local identifiers. It is not configured here. System sharing
is the credential-free fallback; installed target extensions control availability.
A Share Kit success alone is not proof of a public post.

[Upload](https://developers.tiktok.com/docs/en/content-posting-api-get-started-upload-content)
requires approved/user-granted `video.upload`; creator must finish through TikTok's
inbox. FILE_UPLOAD or a verified-domain URL are distinct transfer choices.

[Direct Post](https://developers.tiktok.com/docs/en/content-posting-api-get-started)
requires `video.publish`, app configuration and audit; unaudited clients are
restricted to private visibility. Query fresh creator information before consent:
allowed privacy choices, max duration, comments/duet/stitch restrictions. No
preselected public visibility. Account identity and commercial-content disclosures
must be shown in the approved UX. Respect provider errors and rate limits.

[Status](https://developers.tiktok.com/docs/en/content-posting-api-reference-get-video-status)
must distinguish inbox delivery, processing, failure and provider-confirmed
publication. Lost initialization responses require reconciliation, not duplicate
initialization. An uploaded draft is not a published video.

## Server implementation gate (not connected)

Before enabling Connect or either API adapter: supply Lynxr-owned developer-app
configuration, registered HTTPS callback/universal links, reviewed scopes and a
reviewed nonproduction server with encrypted token storage. Authenticate Lynxr
owner from the verified session; bind each one-use expiring OAuth state to owner,
provider and redirect; use documented PKCE/S256 where the chosen flow supports
it. Reject replay, mismatch, expired state and cross-owner callbacks. Never trust
client-provided owner IDs or user_metadata for authorization.

Owner-scoped account summaries may return provider identity, granted scopes,
expiry and capabilities, never tokens. Disconnect must revoke with the provider,
remove/disable the grant, cancel queued jobs and explain remote revocation failure.
Revalidate ownership and grants before every operation and status lookup. Never
write social records into lynxr_creators.data.

A publishing intent needs immutable export fingerprint, destination account,
caption/privacy consent snapshot and a server idempotency key. Persist provider
container/publish ID before status polling; reconcile timeout ambiguity. Disable
retries after revoked/expired authorization. Only a verified provider result may
produce confirmed_published. None of these server guarantees is claimed tested
by a mocked client response; they remain an explicit release gate.

Supabase changelog was inspected before this review; no Supabase SDK, allowlist,
RLS, schema, secret or production service changes were made.
