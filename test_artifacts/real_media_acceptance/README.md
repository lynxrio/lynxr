# Real-media pipeline acceptance

This is a nonproduction acceptance fixture for the local Lynxr media path. The rendered MP4 and downloaded source files are present in this worktree but deliberately excluded from Git to keep video/audio binaries out of repository history. `LICENSE_MANIFEST.json` contains their exact source pages, direct download URLs, authors/credits, public-domain labels, modification notes, sizes and SHA-256 digests.

## Deliverables in this worktree

- Final vertical edit: `output/real_media_acceptance_vertical.mp4` (42.5s, 720x1280, 9:16, H.264, AAC mono 48 kHz, plus a `mov_text` subtitle stream; captions are also burned in).
- Sidecar captions: `captions.srt` (19 cues, word-level MLX Whisper timing).
- Local model transcript: `transcript.json`; raw word timings: `word_timestamps.json`.
- Lynxr production encoder outputs: `output/pipeline_clips/` (H.264/AAC 480x270 clips made by `pipeline.process_adaptations.make_clip()`).
- Separate 6-second ISS research reference: `source_media/excerpts/iss_reference_6s.mp4`.
- A/B transition samples: `output/transition_A_hard_cut.mp4` and `output/transition_B_fade.mp4`; the final uses the 0.35-second alpha dissolve.
- Provenance and evidence: `LICENSE_MANIFEST.json`, `render_report.json`, `evidence/final_frame_contact_sheet_labeled.png`, `evidence/ab_transition_comparison.png`, `evidence/ab_audio_comparison.txt`, and `evidence/validation.txt`.
- Separate format-reference deliverables: `reference_transcript.json`, `reference_format_analysis.md`, and `evidence/reference_frames_contact_sheet.png`. The reference footage itself and extracted audio remain local-only under `source_media/`.
- Reproduction logs: `pipeline_run.log`, `production_clip_encoder.log`, and `reference_transcription.log`.

The final uses Scott Kelly's speech as uninterrupted audio. Ocean/moon-glint footage appears from 31–36s and Hurricane Erin footage from 36–41s; the B-roll audio is discarded. The short AHR 2024 clip is a separate NASA excerpt. The CC BY-SA 4.0 “POV TikTok Guy” video by Brian Park for the Wikimedia Foundation is a distinct format-analysis source only; it is not used in the final. No physical camera input was used.

## Processing and reproduction

On the current Apple Silicon host, Python 3.14.8, FFmpeg/ffprobe 9.1, `mlx-whisper` 0.4.3, Pillow 13.0.0, and the Lynxr `./venv` are used. The required local package setup was:

```sh
python3 -m venv ./venv
./venv/bin/python -m pip install mlx-whisper anthropic Pillow
```

`anthropic` is present only because importing the production pipeline module requires it; no Anthropic client/request was made. Whisper weights (`mlx-community/whisper-small-mlx`, revision `45f3915923c7a79a5a5b5a7d909d39aeb0e5630e`) were downloaded from Hugging Face and run locally; no paid service or hosted model inference was used.

Restore the four NASA source files using the `download_url` values in `LICENSE_MANIFEST.json`, placing them in `source_media/` with the manifest's filenames. For the format reference, also download the `pov_tiktok_guy_format_reference` asset from its `download_url` in `LICENSE_MANIFEST.json` to `source_media/pov_tiktok_guy_by_brian_park.webm`.

Then run:

```sh
./venv/bin/python test_artifacts/real_media_acceptance/render_acceptance.py
./venv/bin/python test_artifacts/real_media_acceptance/analyze_format_reference.py
./venv/bin/python test_artifacts/real_media_acceptance/validate_acceptance.py
```

The Commons file page licenses the audiovisual source as CC BY-SA 4.0 and lists no third-party rights exception. The analysis script runs local Lynxr Whisper transcription and the offline frame-extraction helper from `pipeline/analyze_visuals.py`; it does not call the visual analyzer's hosted model. The six sampled frames and transcript are local derivatives attributed and treated under CC BY-SA 4.0. See `reference_format_analysis.md` for observed structure and the limits of the analysis.

The render helper detects source silence with FFmpeg (`silencedetect`, -48 dB, 0.30s), removes the measured leading/trailing intervals (5.268s and 5.248s), and sends the retained audio through `pipeline/transcribe.py`'s `transcribe()` using the default local MLX Whisper model. A second local MLX pass (`word_timestamps=True`) supplies word-level cue times. Nineteen readable cues are generated as SRT and transparent Pillow overlays, burned into the video, then also muxed as `mov_text`. The production `make_clip()` function is run on the dialogue clip and all three excerpts. The final crop/transition/caption composition is a local FFmpeg fallback because the repository's existing production clip encoder does not compose multi-source edits or render captions itself.

The first AHR audio probe returned the low-confidence phrase “jazz music you”; it was not treated as a transcript or used in the final. The usable final-edit transcript is Scott Kelly's speech. The format-reference transcript is separately stored with source attribution; it is analysis input, not final-edit content. No current-trend metrics were queried or inferred.

## Inspection limits

The final MP4 fully decoded with FFmpeg; the local `afplay` command completed playback of the full 42.5-second file. A/B decoded audio PCM was byte-identical across the two transition variants, confirming the B-roll transition does not interrupt the speech track. Integrated loudness was -16.3 LUFS and true peak -1.5 dBFS.

The final-frame contact sheet and individual frames at 0.8, 12, 24, 31.7, 34, 37.2, 39 and 41.5 seconds were visually reviewed. The reference contact sheet at 0.5, 15, 30, 45, 60 and 75 seconds was reviewed separately; neither it nor its source footage is part of the final MP4. The hard-cut and dissolve comparison was also inspected; the dissolve was retained. No separate human listener was available to make a subjective audio-quality judgment: `afplay` completion and signal metrics establish playback/decode, not human auditory approval.
