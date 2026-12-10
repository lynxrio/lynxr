# Supabase Source-Fidelity Migration & Backfill Plan (Draft — Not Executed)

## 1. Root-Cause Trace
- `pipeline/process_scraped.py` extracts `uploaded_at` (`createTimeISO` for TikTok, `timestamp` for Instagram, `date` for YouTube), but `pipeline/export_supabase.py` (`KEEP` list, lines 46–57) omits `uploaded_at`, so `lynxr_videos` only stores `updated_at` (batch upsert timestamp `2026-08-07`).
- `pipeline/tag_extra_dims.py` (`load_music()`, lines 111–115) and `pipeline/retag_with_audio.py` (`load_music()`, lines 147–152) read `musicMeta` from `data/*_parts*/*.json` but drop `musicId`, `musicAuthor`, and `musicUrl` (`playUrl`).

## 2. Backward-Compatible Migration SQL (Do Not Run Without Approval)
```sql
ALTER TABLE public.lynxr_videos
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS temporal_confidence text DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS music_id text,
  ADD COLUMN IF NOT EXISTS music_author text,
  ADD COLUMN IF NOT EXISTS music_original boolean,
  ADD COLUMN IF NOT EXISTS music_url text,
  ADD COLUMN IF NOT EXISTS platform_sound_id text;

CREATE INDEX IF NOT EXISTS idx_lynxr_videos_published_at
  ON public.lynxr_videos (published_at);

CREATE INDEX IF NOT EXISTS idx_lynxr_videos_platform_sound_id
  ON public.lynxr_videos (platform_sound_id);
```

## 3. Historical Data Recovery Assessment
- **Local `data/*_parts*/*.json` / `output/`**: `0` files found in this workspace.
- **Supabase `storage.buckets`**: Only `lynxr-brief-files`, `lynxr-clips`, `lynxr-covers` exist (no raw scrape backup bucket).
- **Recovery Path**: If historical Apify dataset exports exist on the founders' machine or Apify account, run a read-only join on `video_id` using `apify_adapter.normalize_apify_item()` to backfill `published_at`, `temporal_confidence`, `music_id`, `music_author`, `music_original`, `music_url`, and `platform_sound_id` without re-scraping.
- **Unresolved Records**: Until backfilled, existing `lynxr_videos` rows keep `published_at = NULL`, `temporal_confidence = 'unknown'`, and `audio_trend` resolves only to `provisional_title`.
