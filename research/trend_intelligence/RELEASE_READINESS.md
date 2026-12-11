# Lynxr Consolidation, Live Trend Integration & App Store Release Readiness

## 1. PR Consolidation & Dependency Graph
- `main` → **PR #20** (`codex/mobile-app`): Consolidated Expo iOS app (`mobile/`).
  - → **PR #22** (`codex/format-intelligence-mobile`): Simulator bridge from Historical Format Intelligence to `studio/[project].tsx`.
- `main` → **PR #21** (`codex/historical-format-intelligence`): Historical Format Intelligence v1 (`research/format_intelligence/`).
- `main` → **PR #23** (`feat/trend-intelligence-v2`): 3-system (Narrative, Music, Visual) + Multimodal Fusion + official adapters (`research/trend_intelligence/`).
  - → **PR #25** (`feat/live-trend-script-gen`): Freshness-aware retrieval (`0-24h / 24-48h / 48-72h`), `recent_pipeline.py` (YouTube Atom + Data API v3 + `LocalTrendStore`), and runtime `TREND_IN_PROMPT` integration in `pipeline/process_adaptations.py`.
- `main` → **PR #24** (`feat/platform-audit-and-fixes`): Web P0/P1 fixes, `20261209h` stamp, smoke tests, and `PR24AdditionalTests.swift` triage.

## 2. Authorized Data-Source Coverage (`esakjfogplfszievvabi` + Live Feed)
- **Supabase `lynxr_posts`**: `0` posts in last 72h (latest `posted_at`: `2026-11-09`).
- **Supabase `lynxr_videos`**: `9,165` rows, `6,582` transcripts, `1,157` named-audio rows, but `updated_at` (`2026-08-07`/`2026-12-11`) is batch ingestion time, not `published_at`.
- **Live Public YouTube Atom Feed (`UCK8sQmJBp8GCxrOtXWBpyEA`, zero paid cost)**: Verified live retrieval of **15** entries including **4** videos published within the last 72h (`live_0_24h` `1.17h`, `live_24_48h` `30.12h` & `34.44h`, `live_48_72h` `56.79h`) and `historical_baseline` (`174.45h`).

## 3. Feature Verification Matrix

| Feature | Code | Mocked | Real Data | Live Provider | Simulator | Physical Device | Staging | Public |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Freshness 0-24/48/72h Retrieval** | Yes | Yes | Yes | Yes (YT Atom) | N/A | N/A | Ready | Pending DB migration |
| **Runtime Script-Gen (`TREND_IN_PROMPT`)** | Yes | Yes | Partial | Pending `ANTHROPIC_API_KEY` | N/A | N/A | Ready | No (flag off) |
| **TikTok / Meta Official OAuth (`insights-connect`)** | Yes | Yes | No | Blocked (`404` / missing secrets) | N/A | N/A | Blocked | Blocked |
| **iOS Core Creator App (Release A)** | Yes (PR #20) | Yes | Yes (local QA) | N/A | Partial (`N37` blocked) | Blocked | Ready (internal) | Blocked (Apple config) |

## 4. Phased App Store & TestFlight Strategy
- **Release A — Core Creator App**: Auth, script creation, recording, editing, MP4 export, OS share sheet. *Blockers*: Add `PrivacyInfo.xcprivacy`, set `ITSAppUsesNonExemptEncryption: false`, gate `NSAllowsLocalNetworking` to non-release builds, configure App Store Connect record & distribution signing.
- **Release B — Trend Intelligence**: Live `<=72h` discovery + `TREND_IN_PROMPT` recommendations. *Blockers*: Apply `lynxr_videos` `published_at` + `musicMeta` migration and backfill.
- **Release C — Advanced Integrations**: Official TikTok/Meta OAuth (`insights-connect`), analytics, Meme Intelligence. *Blockers*: Deploy `insights-connect`, configure `IG_APP_ID`/`IG_APP_SECRET`/`TT_CLIENT_KEY`/`TT_CLIENT_SECRET`/`TT_SCOPES`/`INSIGHTS_TOKEN_KEY`, pass Meta & TikTok App Review.
