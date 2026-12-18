# Modality audit — December 16, 2026

Source audit, not a new provider/model benchmark or deployed behavior claim.

| Stage | Actual inputs / contribution | Limit |
| --- | --- | --- |
| `transcribe.py` / worker fetch | Audio decoded for Whisper speech recognition; timestamps and has_speech feed later steps | Speech text loses music, melody, prosody, sound effects and timing cues not captured in words |
| `analyze_visuals.py` | Up to six sampled frames → model shot descriptions and on-screen text | Sparse sampling misses motion and short events; descriptions are inferred, not measured labels |
| `retag_with_audio.user_content` | Transcript, speech flag, caption, optional opening image → taxonomy including Meme / Trend Clip | Despite its name/prompt's “hear” wording, this is not direct raw-audio classification. Model tags remain inferred |
| `process_adaptations.source_digest` | Caption/tags, timed transcript segments (first 40), shot descriptions/on-screen text reach format/adaptation prompt | Indirect audio and visual contribution; no complete three-modality fused acoustic model is established |
| `fused_format_and_adapt` | Same source digest plus brand; flag defaults off | Experimental optimization, not proof of better multimodal meme detection |
| Local native speech captions | User-requested on-device English recognition | Separate from cloud meme detection/generation; physical quality remains unverified |

Conclusion: transcript and visual-derived content contribute in checked-in code.
Raw acoustic understanding as a third independent modality is **not established**.
Neither code paths nor synthetic eval scores prove accuracy or production availability.
No production prompt/model was changed for this audit. Existing model constants are
source configuration, not verified provider availability or per-generation receipts.
Native feedback reports model version unavailable rather than inventing it.

## Reproducible experiment, independent of MVP

`pipeline/multimodal_ablation.py` reads a permission/provenance/hash-bound corpus,
emits all eight subsets of audio/transcript/visual (including none) and scores
separate receipt-bound predictions. Each derived input is independently hashed;
original media is never modified. Output uses exclusive creation, preserving runs.
Example: `python3 pipeline/multimodal_ablation.py corpus.json --output run.json`;
repeat with `--predictions predictions.json` and a different output filename.

The [real-meme protocol](MEME_BENCHMARK.md) specifies 50–100 rights-cleared clips,
all eight strata, separate evaluation/training permissions, retention, frozen paired
cases, prediction receipts and blind R1–R6 grading from the existing script harness.
The scorer reports precision/recall/F1 and format/adaptation human scores separately.
It rejects mixed configurations, unbound outputs and expired retention. Missing
conditions exclude the case from every compared arm; undefined rates remain null.
The empty corpus template is planning evidence only; no real results were generated.

Existing licensed NASA/interview media and all prior evaluation artifacts remain
retained in `test_artifacts/real_media_acceptance/`; they establish technical fixtures,
not a representative meme corpus. No customer content, automatic fine-tuning,
new paid inference or fabricated ablation results are introduced. Positive meme
corpus and raw-audio-capable adapter remain experiment prerequisites, not MVP gates.
