# Lynxr Trend Intelligence V2 — 3-System + Multimodal Fusion Architecture

Isolated research prototype on `feat/trend-intelligence-v2` (PR #23).

## Architecture

1. **System 1: Narrative Intelligence** (`narrative_intelligence.py`)
   - Separates `genuine_speech` from `song_lyrics_suspected`, `sfx_or_music`, and `silent` before concept clustering.
   - Extracts specific creative premises (`price_anchor_under_x`, `unpopular_opinion_receipts`, `pov_client_objection`, `three_step_myth_bust`, `silent_visual_transformation`).
2. **System 2: Music & Audio Intelligence** (`music_intelligence.py`)
   - First-class audio discovery independent of transcripts.
   - Normalizes `audio_trend` / `musicMeta` into canonical IDs (`aud_*`), distinguishing `song`, `remix`, `original_sound`, `voiceover`, `sfx`, and `unknown`.
   - Builds a sound adoption graph tracking creator independence, niche spread, platforms, provenance, and `commercial_use_status` (`unknown` when rights metadata is absent).
3. **System 3: Visual Intelligence** (`visual_intelligence.py`)
   - Reuses existing `visual_hook`, `visual_cues`, and `onscreen_text` to assign independent `vis_*` IDs without redundant frame processing.
4. **System 4: Multimodal Fusion Engine** (`fusion_engine.py`)
   - Links each video independently to `(narrative_trend_id, audio_trend_id, visual_trend_id)`.
   - Supports `audio_only`, `narrative_only`, `visual_only`, `bi_modal`, and `tri_modal` trends without requiring all signals or inferring copying from similarity.
   - Outputs substitutable creator recommendations (e.g., swapping commercial-unverified audio while retaining narrative/visual structure).

## Verified Supabase Audit (`esakjfogplfszievvabi`, `lynxr_videos`: 9,165 rows)
- `transcript`: 6,582 (71.8%) | `hook_spoken`: 6,337 (69.1%)
- `audio_trend`: 5,931 (64.7%, 858 distinct; 3,381 `Original Audio`, 1,393 `Voiceover`, 1,157 named tracks)
- `visual_cues`: 5,309 (57.9%) | `visual_hook`: 3,259 (35.6%) | `onscreen_text`: 2,720 (29.7%)
- `format_type`: 9,101 (99.3%) | `lynxr_posts`: 716 | `lynxr_post_views`: 1,981

## Key Gaps & Limitations
- **Missing canonical music IDs in Supabase**: `pipeline/tag_extra_dims.py` reads `musicMeta.musicName` and `musicMeta.musicAuthor`, but `lynxr_videos` only persists collapsed `audio_trend` text — dropping `musicId`, `musicAuthor`, `musicOriginal`, and `musicUrl`.
- **Commercial licensing**: Marked `unknown` (`commercial_license_unverified`) until platform music-library rights metadata is ingested.
- **Sample bias**: Named audio trends in the current export are predominantly TikTok (`single_platform_sample`).

## Data Fidelity & Audio Identity Resolution Audit
- **Where `musicMeta` is lost**:
  - `pipeline/tag_extra_dims.py` (`load_music()`, lines 111–115) drops `musicId`, `musicAuthor`, and `musicUrl` (`playUrl`), keeping only `musicOriginal` and `musicName`, which `audio_trend()` collapses into a single text column.
  - `pipeline/retag_with_audio.py` (`load_music()`, lines 147–152) drops `musicId` and `musicUrl`.
  - `pipeline/merge_data.py` and `pipeline/export_supabase.py` only persist `audio_trend`.
- **Local Backfill Coverage**: `0` cached Apify `data/*_parts*/*.json` files exist in this workspace, so **0 / 1,157** named-audio rows could be backfilled locally; all 1,157 remain `provisional_title` until re-linked.
- **Chronological Acceleration Reliability**:
  - `lynxr_videos.updated_at` reflects batch ingestion (`2026-08-07`) rather than original `createTime`/`published_at`. Consequently, all 15 named-audio clusters (e.g. `Chopin Nocturne No. 2 Piano Mono`, `FREAKED OUT`, `Aesthetic`, `Yacht Club`, `Classic classical gymnopedie solo piano`) are flagged `historical_frequency_not_accelerating` (`acceleration_score=0.0`).
- **Creator Scripting Integration**:
  - Pass `(narrative_trend_id, audio_trend_id, visual_trend_id)` independently into Lynxr's script generator / Creator Studio so creators can adopt a verified `narrative_trend_id` (e.g. `nar_price_anchor_under_x`) and `visual_trend_id` (e.g. `vis_split_before_after`) while swapping `commercial_license_unverified` audio for an approved track.
