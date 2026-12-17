# Official APIs Audit, Status Matrix & Incremental Apify Replacement Plan

## 1. Supabase Deployment & Secrets Audit (`esakjfogplfszievvabi`)
- **Edge Function `insights-connect`**: **NOT DEPLOYED** (only `billing-checkout`, `waitlist`, `waitlist_count`, `billing-webhook` are active).
- **Edge Function Secrets**:
  - `IG_APP_ID`: **MISSING**
  - `IG_APP_SECRET`: **MISSING**
  - `INSIGHTS_TOKEN_KEY`: **MISSING**
  - `TT_CLIENT_KEY`: **MISSING**
  - `TT_CLIENT_SECRET`: **MISSING**
  - `TT_SCOPES`: **MISSING**
- **OAuth & Insights DB State**:
  - `lynxr_oauth_states`: **0** rows
  - `lynxr_platform_tokens`: **0** rows
  - `lynxr_post_insights`: **0** rows
  - `lynxr_posts.insights_state`: **716 / 716** rows are `'pending'` (**0** succeeded).
- **Insights Worker (`pipeline/insights.py`)**: Watch-time unit constants (`INSIGHTS_IG_WATCH_UNIT`, `INSIGHTS_TT_WATCH_UNIT`, `INSIGHTS_IG_SKIP_SCALE`, `INSIGHTS_TT_RATE_SCALE`) are all `NOT YET` measured.

---

## 2. Provider-by-Provider Status Matrix

| Provider | Credentials Configured | Verified Permissions | Functional Endpoints (Live) | Missing Approvals / Secrets | Available Discovery Data | Exact Dashboard Action Needed |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **TikTok Business / Discovery API** | `TT_CLIENT_KEY`: MISSING<br>`TT_CLIENT_SECRET`: MISSING<br>`TT_SCOPES`: MISSING | **None** | **0** (code in `insights-connect` & `insights.py` marked `UNVERIFIED`) | TikTok for Developers App approval + Business/Discovery scopes + `insights-connect` deploy | Creator-owned video list, `create_time`, `music_info` (if authorized); **no transcripts** | 1. TikTok Developer Portal: approve app & scopes.<br>2. Supabase Dashboard -> Edge Functions -> Secrets: set `TT_CLIENT_KEY`, `TT_CLIENT_SECRET`, `TT_SCOPES`, `INSIGHTS_TOKEN_KEY`.<br>3. Deploy `insights-connect`. |
| **Meta / Instagram Graph API v25.0** | `IG_APP_ID`: MISSING<br>`IG_APP_SECRET`: MISSING | **None** | **0** (`insights-connect` not deployed; 0 tokens) | Meta App Review (`instagram_business_basic`, `instagram_business_manage_insights`) + Business/Creator IG account requirement | Connected creator's `/me/media`, `timestamp`, `shortcode`, `ig_reels_avg_watch_time`, `reels_skip_rate`; **no public hashtag/audio discovery**, **no transcripts** | 1. Meta App Dashboard: complete App Review for `instagram_business_basic` & `instagram_business_manage_insights`.<br>2. Supabase Secrets: set `IG_APP_ID`, `IG_APP_SECRET`, `INSIGHTS_TOKEN_KEY`.<br>3. Deploy `insights-connect`. |
| **YouTube Data API v3** | No `YOUTUBE_API_KEY` / OAuth secret in Supabase | **None** | **0** | Google Cloud project + YouTube Data API v3 enabled + API key / OAuth consent | Public `/youtube/v3/search` & `/youtube/v3/videos` (`publishedAt`, `statistics`, `snippet`); **no inline spoken transcripts**, **no TikTok-style music IDs** | 1. Google Cloud Console: enable YouTube Data API v3 & create restricted API key.<br>2. Add key to worker/Supabase secrets. |

---

## 3. Official APIs vs Apify Coverage & Incremental Replacement Plan

| Capability | Apify (Existing) | Official APIs (TikTok / IG / YT) | Incremental Replacement Decision |
| :--- | :--- | :--- | :--- |
| **Public Cross-Creator Discovery** | TikTok, IG, YT public hashtag/trending scrapes | YT Data API v3 supports public search; IG Graph API is **creator-owned only**; TT Discovery requires Business/Research approval | **Replace YT public discovery** with YouTube Data API v3 first; retain permitted Apify collection for IG public discovery until/unless Meta expands public endpoints. |
| **Creator Retention / Watch Time** | Unavailable | IG `ig_reels_avg_watch_time` + TT Business video insights | **Use Official APIs exclusively** via `insights-connect` + `pipeline/insights.py` once secrets & unit calibration are complete. |
| **Spoken Transcripts** | Video download + Whisper | **Not provided** by TT Business, IG Graph, or YT Data API v3 | **Retain Whisper** (`pipeline/attach_transcripts.py`) on permitted media URLs. |
| **Music Identity (`music_id`, `music_url`)** | `musicMeta` on TikTok | TT `music_info` (if authorized); IG limited; YT none | **Preserve `musicMeta` now** via `apify_adapter.py`; switch TikTok to official `music_info` once TT scopes are approved. |
