# Reference-media processing recovery — December 17

Unmerged backend/source changes. Production approval is still required. Build 21
is preserved, processed and Ready to Test; it has not been replaced or installed
over the development app. No new native archive is required for this change.

## Behavior and compatibility

- Valid video-only downloads have a video-only format fallback. A missing audio
  stream and measured near-silence skip ASR; corrupt media/probe/decoder failures
  remain processing errors, not evidence of silence.
- ASR retains its confidence fields, filters suspect segments and can preserve
  short high-confidence utterances. Full media duration, rather than the last
  spoken word, drives reference sampling. No model/weights were upgraded.
- Reuse the existing multi-frame vision service for visible scenes/actions,
  differences between samples and vision-based OCR of captions/subtitles/UI.
  The creator path has at most 12 frames, combining distributed opening/tail
  coverage with available cut/speech boundaries. Failed cut detection is recorded.
- `source.script.text`/`segments` remain speech-only. `source.shots.onscreen_text`
  stays separate, with no invented unreadable text. `visual` explicitly identifies
  AI descriptions and sampled timestamps. Model-invented/duplicate/missing frame
  timestamps are rejected. Raw descriptions and evidence/model metadata remain
  available alongside the existing display field.
- Optional metadata inside the existing script JSON records audio detection,
  model, discarded ASR segments, sampling times and coverage limitations. No new
  SQL columns, tables, RPCs, providers or native permissions are needed.
- New requests bypass unusable legacy non-speech caches. No automatic backfill
  or reprocessing of historical/customer media occurs. An unusable reference never
  completes from an empty transcript alone; processing can retry explicitly.
- Format/script prompts consume visual descriptions and OCR independently of
  speech. Purely visual adaptations can leave `say` and `show` empty and retain
  action/storytelling beats. The existing script-evaluation delivery check now rejects
  incompatible generated dialogue before completion. OCR and descriptions must never
  become source dialogue.

Build 21 already displays source speech separately from `visual`/`onscreen_text`
and supports recording from visual-only original scripts. Consumer tests exercise
these unchanged readers and native Studio adapter; no camera/editor/export source
was changed. Only backend deployment and normal TestFlight distribution are needed.

## Evidence and limits

The existing licensed NASA fixture was restored and verified against its existing
SHA-256 manifest. The full speech fixture was processed locally using
faster-whisper 1.2.1 / small / CPU int8 / PyAV 18.1.1: speech detected, 130 words,
9 accepted segments, 53.827-second full duration. This is processing evidence,
not transcription-accuracy or meme-detection evidence.

The local real-ASR/media matrix passed dialogue, no-audio, synthetic instrumental,
authored text-overlay and mixed speech/instrumental/text cases. Derivatives use
the existing NASA speech only for media-processing harness validation. No customer
media, dedicated meme corpus, benchmark, training or model comparison was used.
No NASA endorsement is implied. See the existing
`test_artifacts/real_media_acceptance/LICENSE_MANIFEST.json` for provenance/usage.

The new 14-test suite also exercises real FFmpeg scene/frame processing, damaged
media, short-utterance confidence, OCR/description separation, timestamp rejection,
empty-result failure and visual-to-script routing. Hosted vision/OCR and format/
adaptation responses are explicitly stubbed in these contract tests. Live model
OCR, visual interpretation and script quality are **not yet validated**: this
checkout has no configured Anthropic credential. Use the approved worker rollout
and a permitted source for the live check; never replace that with a fixture claim.

Non-speech audio may be music, effects or ambience. This release handles all of
them through visual analysis; it does not claim a validated music-versus-ambience
classifier. Sampled OCR/visual analysis can miss brief overlays or actions and
must not imply continuous observation or exact transition timing. ASR/vision are
machine interpretations that require creator review.

## Remaining release gate

Verify passing CI at the exact new head, obtain approval for the coordinated
production writer/privacy/deletion-function rollout plus this backend fix, verify
deployment and live processing, then distribute build 21 to Crash. On Crash use
the confirmed disposable account and a rights-authorized reference; verify
generation → teleprompter → camera → edit → MP4 playback → disposable deletion.
Capture and inspect an authentic recording before attaching it or sending final
Apple answers/Notes. Keep automatic release selected. Reviewer credentials and
development build 15/data remain preserved. Commerce/compliance gates remain open.
