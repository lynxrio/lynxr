# Instagram API with Unified Login — Implementation & Setup Record

Docs: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started

## 1. Phase 1 Audit Summary
- **Preserved untouched:** TikTok Display v2 (`_shared/tiktok-display.ts`, `_shared/tiktok-config.ts`, `insights-connect/index.ts`), legacy Instagram Login (`_shared/instagram-login.ts`), privacy callbacks (`_shared/meta-privacy.ts`), and all `social_display.sql` tables/RPCs.
- **New additive modules:**
  - `supabase/functions/_shared/instagram-unified.ts` — Meta Unified Login OAuth (`config_id`), `exchangeCode()` using Meta App ID/Secret, `discoverAccounts()` (`GET /me?fields=client_business_id` + `GET /me/assigned_instagram_accounts?fields=id,username`), `inspectToken()` (`debug_token`), Reels container create/poll/publish/permalink, and normalized media/account Insights.
  - `supabase/functions/instagram-webhook/index.ts` — `GET` challenge verification (`META_WEBHOOK_VERIFY_TOKEN`, constant-time), `POST` `X-Hub-Signature-256` HMAC verification (`META_APP_SECRET`), SHA-256 event deduplication, feature-flagged messaging ingestion (`META_MESSAGING_ENABLED=false` by default).
  - `supabase/migrations/20261224053000_instagram_unified_login.sql` — additive `lynxr_instagram_accounts` (multi-account + active selector + RLS), `lynxr_instagram_publish_jobs` (duplicate-safe Reels journal + RLS), and `lynxr_instagram_webhook_events` (service-role 30-day dedup table).
  - `.env.example` — complete environment variable checklist with zero real secrets.

## 2. Meta Developer Dashboard Setup Checklist
1. Create/select a **Meta Business Portfolio** owned by **LYNXR LLC**.
2. In your Meta App (Business type), add **Facebook Login for Business** and **Manage messaging & content on Instagram**.
3. Create a **Facebook Login for Business Configuration** (`config_id`) enabling Unified Login with these **least-privilege** permissions (no ad permissions):
   - `instagram_basic`
   - `instagram_manage_insights`
   - `instagram_content_publish`
   - `instagram_manage_comments`
   - `instagram_manage_messages` *(required by Unified Login configuration even while `META_MESSAGING_ENABLED=false`)*
4. Set **OAuth Redirect URI** *(exact match)*:
   `https://esakjfogplfszievvabi.supabase.co/functions/v1/instagram-unified/callback`
5. Set **Webhook Callback URL** & **Verify Token**:
   `https://esakjfogplfszievvabi.supabase.co/functions/v1/instagram-webhook`
   (`META_WEBHOOK_VERIFY_TOKEN` generated and set live in Supabase; local backup at `~/.lynxr-builds/meta_webhook_verify_token` `0600`).
6. Keep app in **Development Mode** while testing with authorized tester professional accounts. Switch to **Live Mode** only after Meta **App Review** approves **Advanced Access** for each requested permission.

## 3. Release Readiness Matrix
| Status | Items |
|---|---|
| **Implemented & locally verified (offline tests)** | `instagram-unified.ts` (`config_id` OAuth, `client_business_id`, multi-account discovery, `debug_token`, Reels create/poll/publish/duplicate-guard/permalink, normalized Insights with `comparableToTikTokViews: false`), `instagram-webhook/index.ts` (challenge, HMAC-SHA256, dedup, messaging flag), additive SQL migration, `.env.example`. |
| **Awaiting credentials & deploy authorization** | `META_APP_ID`, `META_APP_SECRET`, `META_UNIFIED_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN`; deploying `instagram-webhook` + applying `20261224053000_instagram_unified_login.sql`. |
| **Awaiting Meta App Review** | Advanced Access for `instagram_content_publish`, `instagram_manage_insights`, `instagram_manage_comments`, `instagram_manage_messages`; Live Mode switch. |
| **Awaiting manual device QA** | Real professional Instagram account OAuth handoff on iOS, multi-account switching, Reels container upload & publish confirmation, webhook delivery. |
| **Platform limitations (honest disclosure)** | Instagram API has **no** general-purpose access to native unpublished Instagram drafts (drafts remain inside Lynxr). Meta `views` / `reach` are **not** identical to TikTok `view_count` and are flagged `comparableToTikTokViews: false`. Unrestricted historical DM access is not available. |
