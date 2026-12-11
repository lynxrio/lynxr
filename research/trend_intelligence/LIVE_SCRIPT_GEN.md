# Live Trend-Informed Script Generation Integration

Connects **Trend Intelligence V2** (`research/trend_intelligence/`) + **Historical Format Intelligence** to `pipeline/process_adaptations.py`.

## Freshness Windows (UTC, `published_at` only)
- **0–24h (`live_0_24h`)**: Highest priority (`weight=1.00`, `is_current_trend=True`)
- **24–48h (`live_24_48h`)**: Secondary priority (`weight=0.78`, `is_current_trend=True`)
- **48–72h (`live_48_72h`)**: Fallback (`weight=0.52`, `is_current_trend=True`)
- **>72h or `temporal_confidence == "unknown"`**: `historical_baseline` (`is_current_trend=False`). Never labeled as a current trend; `ingested_at`/`updated_at` is never substituted for `published_at`.

## Controlled Experiment Feature Flag
- `TREND_IN_PROMPT` in `pipeline/process_adaptations.py` (default `"0"` = `A_baseline`).
- `research/trend_intelligence/script_gen_bridge.py`: `build_generation_context(brand, records, mode=...)`
  - **Arm A (`baseline`)**: Standard `adapt_prompt()` output (byte-identical to pre-experiment prompt; `ADAPT_SYSTEM` prefix cache untouched).
  - **Arm B (`trend_informed`)**: Appends `=== TREND & FORMAT INTELLIGENCE ===` to the USER message with concept, hook structure, narrative format, visual/pacing evidence, baseline comparison, source citations, and explicit uncertainty/freshness labels.

## Cold Start & Data-Source Availability
- When `< min_live_evidence` videos exist in `<=72h` for the target niche, `LiveTrendRetriever` broadens across niches within `<=72h`, and if still insufficient, falls back to `historical_fallback` (explicitly labeled `"HISTORICAL BASELINE ONLY — DO NOT present as a current trend"`).
- **Live-Data Blockers**: Existing `lynxr_videos` (9,165 rows) currently store batch `updated_at` (`2026-08-07`) without `published_at`. Applying the `ALTER TABLE` migration + Apify `published_at`/`musicMeta` backfill (or deploying `insights-connect` + approved TikTok/Meta/YouTube APIs) is required before live `<=72h` recommendations populate in production.
