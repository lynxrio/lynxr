#!/usr/bin/env python3
"""Verify the locally rendered real-media acceptance deliverables."""

import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ARTIFACT = ROOT / "test_artifacts" / "real_media_acceptance"
FINAL = ARTIFACT / "output" / "real_media_acceptance_vertical.mp4"


def check(condition: bool, message: str) -> None:
    if not condition:
        raise SystemExit(f"FAIL: {message}")
    print(f"PASS: {message}")


def main() -> None:
    report = json.loads((ARTIFACT / "render_report.json").read_text())
    manifest = json.loads((ARTIFACT / "LICENSE_MANIFEST.json").read_text())
    probe = json.loads(subprocess.run(
        ["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(FINAL)],
        check=True, capture_output=True, text=True,
    ).stdout)
    duration = float(probe["format"]["duration"])
    streams = probe["streams"]
    video = next(s for s in streams if s["codec_type"] == "video")
    audio = next(s for s in streams if s["codec_type"] == "audio")
    subtitles = [s for s in streams if s["codec_type"] == "subtitle"]
    check(30 <= duration <= 60, f"duration is {duration:.3f}s (30–60s)")
    check(video["codec_name"] == "h264" and video["width"] == 720 and video["height"] == 1280,
          "video is H.264 720x1280")
    check(video["display_aspect_ratio"] == "9:16", "display aspect ratio is 9:16")
    check(audio["codec_name"] == "aac" and audio["sample_rate"] == "48000",
          "audio is AAC at 48 kHz")
    check(any(s["codec_name"] == "mov_text" for s in subtitles), "embedded mov_text subtitle stream exists")

    srt = (ARTIFACT / "captions.srt").read_text()
    cue_count = srt.count(" --> ")
    timestamps = re.findall(r"(\d\d:\d\d:\d\d,\d{3}) --> (\d\d:\d\d:\d\d,\d{3})", srt)
    check(cue_count == 19 and len(timestamps) == cue_count, "19 timed SRT caption cues exist")
    check(all(start < end for start, end in timestamps), "caption cue intervals are positive")

    broll = report["b_roll"]
    check(len(broll) >= 2 and len({entry["source"] for entry in broll}) >= 2,
          "final edit uses at least two distinct B-roll sources")
    check(report["physical_camera_input"] is False and report["hosted_model_inference_calls"] == 0,
          "report records imported media and zero hosted inference calls")
    check((ARTIFACT / "evidence" / "ab_audio_comparison.txt").exists(),
          "A/B audio continuity evidence is present")
    reference = next(asset for asset in manifest["assets"] if asset["id"] == "pov_tiktok_guy_format_reference")
    check(reference["license_version"] == "CC BY-SA 4.0" and "Brian Park" in reference["attribution"],
          "format reference has a documented CC BY-SA 4.0 license and attribution")
    check(report["format_reference"]["included_in_final"] is False
          and report["format_reference"]["current_trend_claim_or_metrics"] is False,
          "format reference is separate and makes no live-trend claim")
    check((ARTIFACT / "reference_transcript.json").exists()
          and (ARTIFACT / "reference_format_analysis.md").exists()
          and (ARTIFACT / "evidence" / "reference_frames_contact_sheet.png").exists(),
          "separate reference transcript, analysis and visual evidence exist")

    subprocess.run(
        ["ffmpeg", "-hide_banner", "-v", "error", "-i", str(FINAL), "-f", "null", "-"],
        check=True, capture_output=True,
    )
    print("PASS: complete FFmpeg decode")


if __name__ == "__main__":
    main()
