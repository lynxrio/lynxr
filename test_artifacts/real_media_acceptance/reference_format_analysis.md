# Licensed format-reference review

This is a separate analysis deliverable, not footage in the 42.5-second acceptance edit. The reference video was used only to inspect a real vertical short-form format, transcribe its speech locally, and review sampled frames. No live trend lookup or trend metrics were performed; this is not a claim that the format is currently trending.

## What the source contains

The visible overlay in the six sampled frames (0.5, 15, 30, 45, 60 and 75 seconds) reads: “POV: Your chronically online friend explains what's happening on TikTok.” The video uses a vertical, close talking-head/selfie composition outdoors. The speaker remains the focus while the background changes across the sampled frames; the examples do not show cutaway B-roll. Captions sit over the lower part of the frame, with selected words highlighted in yellow.

The local Whisper transcript begins: “Yeah, so all that being said, I guess you could say you met me at a really Chinese time of my life right now.” That is the model's unedited transcription, not a human-verified quotation. The speech then frames the phrase's origin and surrounding online context, moves to examples (hot water, skincare routines and fruit), broadens into an interpretation of the meme, and ends with the conversational aside “Oh, one second. This is it, right?” The narration's factual and popularity claims were not independently checked.

**Observed structure:** a POV premise in persistent on-screen text; an immediate first-person verbal hook; context/background; concrete examples; a broader takeaway; and an informal trailing beat. This is a description of this specific video, not a performance recipe or trend score.

## Local analysis and boundaries

- Transcription: `pipeline/transcribe.py` with local `mlx-community/whisper-small-mlx`; English detected, speech detected, no-speech probability 0.204.
- Frames: `pipeline/analyze_visuals.py`'s local `extract_frames()` at the six timestamps above. The hosted `analyze()` function was not called.
- Detailed transcript and provenance: `reference_transcript.json`; sampled visual evidence: `evidence/reference_frames_contact_sheet.png`.
- The original video is 77.7 seconds, 576x1024, VP9/Opus. It remains in ignored local source storage; the extracted mono 16 kHz audio is only a local transcription input.
- The source and its transcript, extracted frames and contact sheet are attributed and treated under CC BY-SA 4.0. The video itself was not edited. Attribution and license terms are in `LICENSE_MANIFEST.json` and on the contact sheet.
- No frame, audio, transcript, or other material from this reference is included in `output/real_media_acceptance_vertical.mp4`; the CC BY-SA reference is not combined with the NASA/Scott Kelly final edit.
- The contact sheet was visually inspected in this session, but not independently by a human reviewer. No human listener gave subjective audio approval; `afplay` completion and signal measurements are not listening sign-off.

## Attribution

“POV TikTok Guy” by Brian Park for the Wikimedia Foundation, via Wikimedia Commons, licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). [Exact Commons file page](https://commons.wikimedia.org/wiki/File:POV_TikTok_Guy_by_Brian_Park_for_the_Wikimedia_Foundation.webm). The Wikimedia Foundation credits itself as commissioner in collaboration with the content creator. No endorsement is implied.
