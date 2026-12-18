#!/usr/bin/env python3
"""Transcribe and extract locally reviewable frames from the licensed reference."""

from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
ARTIFACT = ROOT / "test_artifacts" / "real_media_acceptance"
SOURCE = ARTIFACT / "source_media" / "pov_tiktok_guy_by_brian_park.webm"
AUDIO = ARTIFACT / "source_media" / "pov_tiktok_guy_by_brian_park.mp3"
TRANSCRIPT = ARTIFACT / "reference_transcript.json"
FRAMES = ARTIFACT / "evidence" / "reference_frames"
CONTACT_SHEET = ARTIFACT / "evidence" / "reference_frames_contact_sheet.png"
MANIFEST = json.loads((ARTIFACT / "LICENSE_MANIFEST.json").read_text())
ASSET = next(asset for asset in MANIFEST["assets"] if asset["id"] == "pov_tiktok_guy_format_reference")
FRAME_TIMES = [0.5, 15.0, 30.0, 45.0, 60.0, 75.0]

sys.path.insert(0, str(ROOT / "pipeline"))
import analyze_visuals  # noqa: E402
import transcribe  # noqa: E402


def run(command: list[str]) -> None:
    subprocess.run(command, check=True, capture_output=True, text=True)


def make_contact_sheet(frames: list[tuple[float, Path]]) -> None:
    thumb_w, thumb_h = 216, 384
    margin, gap, label_h = 18, 14, 30
    cols = 3
    rows = (len(frames) + cols - 1) // cols
    footer_h = 92
    sheet = Image.new(
        "RGB",
        (margin * 2 + cols * thumb_w + (cols - 1) * gap,
         margin * 2 + rows * (thumb_h + label_h) + (rows - 1) * gap + footer_h),
        (235, 233, 226),
    )
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 17)
    small = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 13)

    for index, (timestamp, path) in enumerate(frames):
        image = Image.open(path).convert("RGB")
        image.thumbnail((thumb_w, thumb_h))
        x = margin + (index % cols) * (thumb_w + gap)
        y = margin + (index // cols) * (thumb_h + label_h + gap)
        sheet.paste(image, (x, y))
        draw.text((x, y + thumb_h + 5), f"{timestamp:.1f}s", font=font, fill=(20, 18, 43))

    footer_y = sheet.height - footer_h + 7
    draw.text((margin, footer_y), "Format reference only — not used in the acceptance edit",
              font=font, fill=(20, 18, 43))
    attribution = (
        "POV TikTok Guy by Brian Park for the Wikimedia Foundation · CC BY-SA 4.0\n"
        + ASSET["commons_source_page"]
    )
    for line_index, line in enumerate(textwrap.wrap(attribution, width=92)):
        draw.text((margin, footer_y + 26 + line_index * 17), line, font=small, fill=(20, 18, 43))
    sheet.save(CONTACT_SHEET)


def main() -> None:
    if not SOURCE.is_file():
        raise FileNotFoundError(f"download the licensed source to {SOURCE}")

    run([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(SOURCE),
        "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", str(AUDIO),
    ])
    result = transcribe.transcribe(AUDIO, transcribe.MODEL)
    if not result.get("has_speech") or not result.get("segments"):
        raise RuntimeError("local Lynxr transcription did not detect usable speech")

    duration = float(result["duration"])
    times = [timestamp for timestamp in FRAME_TIMES if timestamp < duration]
    FRAMES.mkdir(parents=True, exist_ok=True)
    frames = analyze_visuals.extract_frames(SOURCE, times, FRAMES)
    if len(frames) != len(times):
        raise RuntimeError(f"expected {len(times)} frames from pipeline extractor, got {len(frames)}")
    make_contact_sheet(frames)

    payload = {
        "source": {
            "title": ASSET["title"],
            "author_or_credit": ASSET["creator_or_credit"],
            "commons_source_page": ASSET["commons_source_page"],
            "license": ASSET["license_label"],
            "license_version": ASSET["license_version"],
            "attribution": ASSET["attribution"],
            "changes": "Audio was extracted and re-encoded to mono 16 kHz MP3 for transcription; video is unchanged.",
            "sha256": hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
        },
        "purpose": "Local transcript and visual structure reference only; source is not in the final acceptance MP4.",
        "transcription": {
            "method": "pipeline/transcribe.py transcribe() using local mlx-whisper on Apple Silicon",
            "model": transcribe.MODEL,
            "hosted_model_inference_calls": 0,
            "result": result,
        },
        "visual_frames": {
            "method": "pipeline/analyze_visuals.py extract_frames(); no vision-model analysis call",
            "timestamps_seconds": [timestamp for timestamp, _ in frames],
            "contact_sheet": str(CONTACT_SHEET.relative_to(ROOT)),
        },
        "trend_metrics": "None collected or inferred; this is not a claim about current trend status.",
    }
    TRANSCRIPT.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")
    print(f"wrote {TRANSCRIPT.relative_to(ROOT)}")
    print(f"wrote {CONTACT_SHEET.relative_to(ROOT)}")
    print(f"transcribed {duration:.1f}s with {transcribe.MODEL}; hosted inference calls=0")


if __name__ == "__main__":
    main()
