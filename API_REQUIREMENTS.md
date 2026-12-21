# Expansion API requirements

Audited December 19, 2026. Secrets belong only in the existing server secret
store. Never use EXPO_PUBLIC or browser globals for provider secrets. None of
these optional social integrations blocks recording or existing generation.
Existing customer billing remains independent of optional social connections.

| Provider | Existing / planned server configuration | Approval and remaining verification |
|---|---|---|
| Instagram | Existing `IG_APP_ID`, `IG_APP_SECRET`, `IG_REDIRECT_URI`, `INSIGHTS_TOKEN_KEY`; Supabase injects its server keys | Reuse encrypted `insights-connect` state/token lifecycle. Professional accounts only. Request `instagram_business_basic` and `instagram_business_content_publish` for publishing; verify additional insights permission against the selected app product. Register exact HTTPS callback ending `/functions/v1/insights-connect/ig`. Verify app review, approved permissions, deauthorization and data-deletion callbacks, account eligibility and an owner-confirmed sandbox post. Publishing is not implemented by the insights connector. No rate/cost guarantee. |
| TikTok Login / Posting | Existing `TT_CLIENT_KEY`, `TT_CLIENT_SECRET`, `TT_REDIRECT_URI`; older connector also has configurable `TT_*` endpoints/scopes, which must NOT be enabled using guessed defaults | Register Login Kit and Content Posting API. Use `user.info.basic`, `video.upload` for drafts, `video.publish` for direct posts as approved; user must authorize each requested scope. Exact registered HTTPS callback; verify webhook configuration in app portal before enabling status ingestion. Token rotation must replace encrypted refresh tokens. Unaudited direct posting is private-only. Domain verification required for URL-pull media. Confirm account-specific posting caps and audit approval. |
| TikTok CML | Reuse `TT_CLIENT_KEY`, `TT_CLIENT_SECRET`; new server-only `LYNXR_TIKTOK_CML_APPROVED=1` after approval | Implemented reader in integrations/music. Requires approved Content Posting API and app-level `discovery.cml.read`; no user OAuth for discovery. Client token fetched server-side; API limit documented as 50/min/app. No webhook/redirect needed for discovery. Verify real response, licensing and rate handling before attaching ingestion/UI. No permission to export this audio or reuse on Instagram inferred. |
| Google Trends | No credential name or endpoint invented; alpha access pending | Apply for authorized alpha and obtain its current contract/usage terms. No scraping fallback. Credential, quotas and pricing remain unverified until accepted. |
| Licensed intelligence vendor | None chosen | Optional. Owner selects licensing and spending separately; no purchase or commercial enrollment authorized. |
| Apple StoreKit / App Store Server | No new products or prices. Existing Team G2JZAB7Q74 and bundle io.lynxr.mobile must remain | Reuse server entitlement resolver. Product IDs, sandbox agreements/testers and server notification configuration are prerequisites to transaction verification. No StoreKit payment bridge currently exists. Do not unlock access from client assertions or modify Stripe customers. Owner approval required for new paid products. |
| Anthropic | Existing worker secret/configuration | Existing generation remains operationally separate. No new model training or customer-data permissions granted by this mission. |

After credentials arrive: verify the selected app/product and scopes, configure
server secrets without printing them, run sandbox calls, verify denial/revocation
and tenant isolation, then activate the appropriate flag. Mere secret presence
must never report a connected account or enable publication. All actual posting
requires the account owner's final confirmation.

Prepared without credentials: `integrations/social/journal.cjs` now rehearses
durable queue/history, owner/account isolation, explicit rights/sending/hosting
and final publish consent, restart recovery and bounded status backoff using the
existing isolated adapters. Production mode is refused. The private SQLite file
stores no tokens, captions or media URLs. See `integrations/social/JOURNAL.md` for
the exact local evidence and remaining hosted Auth/RLS, quota, media/deletion and
provider approval gates. Secret presence alone never activates this service.

Billing reservation candidate additionally requires the reviewed additive
`billing_checkout_attempts.sql` / coordinated migration and the explicit activation
flag `LYNXR_DURABLE_CHECKOUT_ENABLED=1`. Checkout is disabled by default in that
candidate; portal/entitlement reads remain independent. This is not a replacement
payment provider or StoreKit bridge. Sandbox Stripe and legacy open-session
reconciliation must pass before owner-authorized activation. See
`docs/release/CHECKOUT_RESERVATIONS.md`; no production deployment authorized.

Official references checked for this audit:

- [TikTok developer portal](https://developers.tiktok.com/)
- [TikTok CML discovery contract](https://developers.tiktok.com/docs/en/content-posting-api-reference-get-popular-tracks)
- [TikTok music and Direct Post](https://developers.tiktok.com/docs/en/content-posting-api-add-music)
- [TikTok posting approvals and limits](https://developers.tiktok.com/docs/en/content-posting-api-overview)
- [TikTok Login Kit redirects](https://developers.tiktok.com/docs/en/login-kit-web)
- [TikTok token rotation](https://developers.tiktok.com/docs/en/oauth-user-access-token-management)
- [Meta developer portal](https://developers.facebook.com/)
- [Instagram Login capabilities and scopes](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login)
- [Google Trends alpha](https://developers.google.com/search/apis/trends)
- [Apple payment rules](https://developer.apple.com/app-store/review/guidelines/)

Apple payment review remains a release gate: existing web-purchased digital access
cannot be declared compliant merely because the native app has no checkout.
Guidelines 3.1.1 and 3.1.3 depend on storefront and business model; no exemption
has been established here. Sandbox StoreKit integration must preserve web billing
identifiers and existing grants. No real purchase, price edit or cancellation has
been performed.

## Feedback workflow / existing Supabase

The assignment/category extension needs no new external provider key. It reuses
existing authenticated feedback inserts and staff-only RPCs. Operators must verify
actual Gawin/Junsa/Kevin staff identities and optional bounded display labels; no
membership is automatically granted. The connector account cannot access Lynxr,
but the existing CLI session can. Never switch to its unrelated project. Hosted
feedback activation still needs coordinated migration/assets and staff acceptance;
its prerequisite deletion definition must not undo the production PR47 guard.
See docs/release/FEEDBACK_WORKFLOW.md and the dated production deletion receipt.
