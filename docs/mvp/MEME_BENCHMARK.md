# Real short-form benchmark protocol v1

Status: **not evaluated**. No approved real-meme corpus is verified. This is a
post-launch experiment, not an MVP submission gate. The empty
[machine-readable template](meme-corpus.template.json) contains no invented cases,
permissions, labels or results. Keep actual media, consent receipts, private
identifiers, outputs and review sheets outside Git in a restricted evaluation folder.

Gawin (CMO) coordinates creator submissions, rights receipts and human format
labels. Junsa (CEO) owns product priorities and UX decisions. Kevin (CTO) owns
implementation, remediation and model evaluation. These roles grant no new system
access. Customer upload, a public URL, historical ingestion and support feedback
are not permission for evaluation or training.

## Reuse and boundaries

The existing `taxonomy.py` remains the product taxonomy. Map benchmark subformats
to it; do not silently replace its locked labels. `retag_with_audio.py` uses speech
text and optional cover imagery; its `tag_source=audio` is provenance for an inferred
model tag, not a measured human label. Its silence-to-meme heuristic conflicts with
positive-evidence taxonomy guidance and motivates silent negative controls.
`eval_scripts.py` already freezes cases, blocks live writes and produces blind
sheets plus judge agreement. Reuse its R1–R6 rubric and card/grading conventions.
Do not invoke its legacy snapshot commands on customer backups without explicit
scoped permission; their technical write guards do not confer data rights.
`ab_format_adapt.py` compares two generation paths and spends API budget; it is
not a three-modality experiment and is not run here.

Existing historical research was inspected at `codex/historical-format-intelligence`
(commit `477278e8`) and `codex/historical-backtest-poc` (`a586a883`): the former's
DATA-RIGHTS inventory distinguishes 983 Bright Data metadata samples and 237
permitted educational annotation records from underlying footage permissions;
the latter is a synthetic temporal feasibility prototype. Neither is an approved
real-media meme corpus or deployed feed. Do not reopen reserved labels or reinterpret
metadata permission as footage permission. Creator reference URLs in the generation
contract describe the requested task, not blanket research/training grants. Existing
NASA/interview fixtures validate media processing only. Preserve their manifests,
failed language conditions and conflicting license metadata for review.

## Sampling and intake

Prefer 80 clips; accept a frozen panel of 50–100. Use one primary stratum per clip,
plus secondary labels to preserve overlaps. Preferred allocation:

| Primary stratum | Clips |
| --- | ---: |
| Text-overlay memes | 10 |
| Trending audio / lip-sync | 10 |
| Reaction | 10 |
| POV / skits | 10 |
| Visual humor without speech | 10 |
| Dialogue-based humor | 10 |
| Ordinary talking-head negative controls | 10 |
| Advertisement negative controls | 10 |

For a smaller panel keep every stratum represented (at least five per stratum),
including ambiguous cases and silent non-memes. Balance language, duration and
creator sources; document selection bias. Freeze creator/duplicate groups and
reserve at least 20% as held-out cases before tuning prompts. Inspect duplicates
and reuploads manually; no perceptual detector is claimed validated. Two humans
label independently, blinded to model outputs; preserve disagreement and an
adjudicator's final label. Missing/ambiguous meme labels remain unevaluated.

Each private case needs `id`, `stratum` (one of `text_overlay`,
`trending_audio_lipsync`, `reaction`, `pov_skit`, `visual_humor`, `dialogue_humor`,
`negative_talking_head`, `negative_ad`), `rightsHolder`, `license`, `provenance`
(original source/submission receipt and collection time), `withdrawalContact`,
`retentionUntil` (ISO date), `media`, original `sha256`, and `modalities` relative
paths for `audio`, `transcript`, `visual`. Include private creator/duplicate group,
language, acquisition date and human label receipts. Preserve originals unchanged.

`evaluationPermission` requires `approved:true`, a private approval `receipt`,
explicit `permittedUsage` and authorized `processors` (including any model provider).
Gawin verifies footage, embedded music, third-party participants and provider
processing scope before approval. `trainingPermission` is a **separate** record,
default `approved:false`; it is neither inferred nor consumed by this tool. A clip
with insufficient rights is excluded with a recorded reason. A receipt string is
an audit reference, not automated legal verification. Expired retention blocks the
planner; review withdrawal/permission immediately before each run, delete copies
and derivatives when due, and retain only an approved non-content exclusion receipt.

## Frozen experiment and scoring

Use the exact same eligible cases and fixed brand brief across eight conditions:
none, audio, transcript, visual, audio+transcript, audio+visual,
transcript+visual, audio+transcript+visual. Audio means actual sound; a transcript
alone cannot implement audio. Visual means a frozen frame pack with documented
sampling times and OCR policy. Freeze extraction/tool versions, provider resolved
model version, prompt family, per-condition prompt hashes, seed/temperature,
rubric, label snapshot and cost cap. The adapter must receive only enabled inputs;
never leak a hidden caption, full source URL, cached tag, filename meaning or label.
No raw-audio-capable adapter is established yet; record unsupported conditions as
missing, rather than substitute transcripts or claim a completed benchmark.

The small offline planner/scorer complements existing script grading; it does not
create another ingestion, inference or training service:

```
python3 pipeline/multimodal_ablation.py /private/corpus/corpus.json --output /private/corpus/plan-001.json
python3 pipeline/multimodal_ablation.py /private/corpus/corpus.json --predictions /private/corpus/predictions.json --ratings /private/corpus/ratings.json --output /private/corpus/scored-001.json
```

Outputs are exclusively created and originals/derived inputs are hashed. Prediction
rows require `case`, `condition`, binary `meme`, actual `modelVersion`, 64-hex
`promptSHA256`, common `protocolSHA256`, `requestSHA256`, `temperature`, `seed`
(null if provider cannot fix it). Request hash is SHA-256 of Python
`json.dumps(request, sort_keys=True).encode()`. Preserve raw output, outputSHA256,
script/format extraction, latency and cost separately. Do not label configured
model aliases as resolved provider versions. Mixed configurations fail scoring.

Labels use `labels:{caseId:{meme:true/false}}` with separate independent human
annotation receipts. Classification reports precision, recall, F1, TP/FP/FN and
per-stratum counts on identical fully predicted/labeled cases in every condition.
Missing conditions exclude a case from **all** compared arms; coverage and excluded
IDs remain explicit. Zero denominators are null, never fabricated perfect scores.

Blind human ratings require `case`, `condition`, pseudonymous `reviewer`,
`blind:true`, frozen `rubricSHA256`, retained `outputSHA256`. Score format understanding
0 (wrong), 1 (partial), 2 (correct mechanism, roles, timing/reveal and modality cues).
Reuse existing R1_creator_truth, R2_product_truth, R3_sayable,
R4_follows_beats, R5_hook_strong (0/1) and R6_would_post (0/1/2). Mark inapplicable
spoken delivery null for visual-only scripts. Preserve rationale, grounding errors
and measured edit minutes privately. Missing scores stay missing. Means include
only the same complete case/reviewer/dimension across conditions; `n` counts
ratings, not independent clips. Report inter-rater agreement before adjudication,
paired per-clip deltas and creator-cluster uncertainty separately; tiny/selected
samples cannot establish population performance. Do not equate F1 with script quality.

Kevin reviews coverage, failure examples and blind paired results; Junsa chooses
whether a validated improvement merits product rollout. Archive rejected variants
and all missing conditions. NASA/interview processing passes and synthetic unit
tests are never included in meme accuracy or adaptation-quality denominators.
