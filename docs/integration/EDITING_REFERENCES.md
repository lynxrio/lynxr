# Lynxr Sound & Editing Reference Pointers

Recorded: 2026-12-25  
Branch: `feat/junsa-override-build36`

> [!IMPORTANT]
> These Instagram links are **owner-supplied reference pointers** for SFX sound-design categories and editing principles. Third-party Instagram audio is **not** scraped, downloaded, or redistributed inside Lynxr without explicit rights/licensing. Populate cleared CC0 / royalty-free commercial SFX audio files into `public.lynxr_sfx_assets` (see `supabase/migrations/20261224173000_sfx_and_sound_trends.sql`).

## SFX Soundboard References
- https://www.instagram.com/p/DetxdNNhXqK/
- https://www.instagram.com/p/DUnObnSiKzT/
- https://www.instagram.com/p/DY39rKph07C/
- https://www.instagram.com/p/DUrV2mgDeIc/

## Editing Principles References
- https://www.instagram.com/p/Ddly-izuNoy/
- https://www.instagram.com/p/Dc0Ctq4xG2T/

## Related Engine Files
- `mobile/src/studio/cutline.ts` — 3-word `tiktok_default` captions, phrase segmentation, 5 presets, 4 platform safe areas, 5 pacing profiles, `200ms / 500ms / 1000ms` dead-air heuristics, restrained emphasis, and persisted preferences.
- `mobile/modules/lynxr-studio/ios/StudioCaptionWords.swift` — native on-device 3-word default caption grouper (`1...6` configurable).
- `mobile/src/studio/sound-trends.ts` — freshness-aware multi-snapshot sound velocity engine (`0–24h`, `24–48h`, `48–72h`, `>72h`).
- `supabase/migrations/20261224173000_sfx_and_sound_trends.sql` — RLS-enabled `public.lynxr_sfx_assets` and `public.lynxr_sound_observations`.
