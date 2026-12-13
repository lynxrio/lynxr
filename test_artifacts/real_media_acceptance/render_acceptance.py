#!/usr/bin/env python3
"""Reproduce the local real-media acceptance render; never calls hosted models."""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
ARTIFACT = ROOT / "test_artifacts" / "real_media_acceptance"
SOURCE = ARTIFACT / "source_media"
EXCERPTS = SOURCE / "excerpts"
OUTPUT = ARTIFACT / "output"
PIPELINE_CLIPS = OUTPUT / "pipeline_clips"
CAPTION_FRAMES = OUTPUT / "caption_frames"
EVIDENCE = ARTIFACT / "evidence"

sys.path.insert(0, str(ROOT / "pipeline"))
import process_adaptations as lynxr_media  # noqa: E402
import transcribe as lynxr_transcribe  # noqa: E402

SPEECH_SOURCE = SOURCE / "astronaut_scott_kelly_bullying.webm"
TRIMMED = SOURCE / "scott_kelly_dialogue_trimmed.mp4"
AUDIO = SOURCE / "scott_kelly_dialogue_trimmed.mp3"
TRANSCRIPT = ARTIFACT / "transcript.json"
WORD_TIMESTAMPS = ARTIFACT / "word_timestamps.json"
CAPTIONS = ARTIFACT / "captions.srt"
FINAL = OUTPUT / "real_media_acceptance_vertical.mp4"
FINAL_WITH_SUBS = OUTPUT / "real_media_acceptance_vertical_with_subtitles.mp4"
HARDSUB_RENDER = OUTPUT / "real_media_acceptance_vertical_hardsub.mp4"

WIDTH, HEIGHT, FPS = 720, 1280, 30
SILENCE_DB = -48
SILENCE_MIN_S = 0.30
BROLL = [
    (EXCERPTS / "ocean_glint_7s.mp4", 31.0, 36.0),
    (EXCERPTS / "hurricane_erin_7s.mp4", 36.0, 41.0),
]
FONT_PATH = "/System/Library/Fonts/Supplemental/Arial.ttf"


def run(command: list[str], *, capture: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(command, text=True, capture_output=capture)
    if result.returncode:
        detail = result.stderr if capture else ""
        raise RuntimeError(f"command failed ({result.returncode}): {command!r}\n{detail}")
    return result


def media_duration(path: Path) -> float:
    value = run([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "csv=p=0", str(path),
    ]).stdout.strip()
    return float(value)


def remove_edge_silence(source: Path) -> tuple[float, float]:
    result = run([
        "ffmpeg", "-hide_banner", "-i", str(source),
        "-af", f"silencedetect=noise={SILENCE_DB}dB:d={SILENCE_MIN_S}",
        "-f", "null", "-",
    ])
    markers = result.stderr
    silence_ends = [float(x) for x in re.findall(r"silence_end: ([0-9.]+)", markers)]
    silence_starts = [float(x) for x in re.findall(r"silence_start: ([0-9.]+)", markers)]
    source_duration = media_duration(source)
    if not silence_ends or not silence_starts:
        raise RuntimeError("expected measurable opening and ending silence in the speech source")
    start, end = silence_ends[0], silence_starts[-1]
    if start <= 0 or end >= source_duration or end - start < 30:
        raise RuntimeError(f"unexpected silence bounds: {start:.3f}s..{end:.3f}s")
    return start, end


def prepare_speech() -> tuple[float, float]:
    start, end = remove_edge_silence(SPEECH_SOURCE)
    run([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-ss", f"{start:.3f}", "-i", str(SPEECH_SOURCE), "-t", f"{end - start:.3f}",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
        "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(TRIMMED),
    ])
    run([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(TRIMMED),
        "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", str(AUDIO),
    ])

    transcript = lynxr_transcribe.transcribe(AUDIO, lynxr_transcribe.MODEL)
    if not transcript.get("has_speech") or not transcript.get("segments"):
        raise RuntimeError("Lynxr transcription did not detect usable speech")
    TRANSCRIPT.write_text(json.dumps(transcript, indent=2, ensure_ascii=False) + "\n")

    import mlx_whisper

    words = mlx_whisper.transcribe(
        str(AUDIO), path_or_hf_repo=lynxr_transcribe.MODEL,
        word_timestamps=True, verbose=False,
    )
    WORD_TIMESTAMPS.write_text(json.dumps(words, indent=2, ensure_ascii=False) + "\n")
    return start, end


def prepare_excerpts() -> None:
    EXCERPTS.mkdir(parents=True, exist_ok=True)
    excerpts = [
        ("iss_2024_highlights.webm", 3, 6, "iss_reference_6s.mp4"),
        ("ocean_moon_glint_iss.webm", 10, 7, "ocean_glint_7s.mp4"),
        ("hurricane_erin_iss.webm", 15, 7, "hurricane_erin_7s.mp4"),
    ]
    for source_name, offset, duration, output_name in excerpts:
        run([
            "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
            "-ss", str(offset), "-i", str(SOURCE / source_name), "-t", str(duration),
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
            "-c:a", "aac", "-b:a", "128k", str(EXCERPTS / output_name),
        ])


def encode_pipeline_clips() -> None:
    PIPELINE_CLIPS.mkdir(parents=True, exist_ok=True)
    inputs = [
        (TRIMMED, "scott_kelly_dialogue.mp4"),
        (EXCERPTS / "iss_reference_6s.mp4", "iss_reference_6s.mp4"),
        (EXCERPTS / "ocean_glint_7s.mp4", "ocean_glint_7s.mp4"),
        (EXCERPTS / "hurricane_erin_7s.mp4", "hurricane_erin_7s.mp4"),
    ]
    for source, output_name in inputs:
        blob = lynxr_media.make_clip(source, PIPELINE_CLIPS)
        if not blob:
            raise RuntimeError(f"pipeline make_clip failed: {source}")
        (PIPELINE_CLIPS / output_name).write_bytes(blob)
    (PIPELINE_CLIPS / "clip.mp4").unlink(missing_ok=True)


def caption_cues() -> tuple[list[dict[str, object]], float]:
    raw = json.loads(WORD_TIMESTAMPS.read_text())
    words = [word for segment in raw["segments"] for word in segment.get("words", [])]
    if not words:
        raise RuntimeError("word-level local Whisper timestamps were empty")

    cues: list[dict[str, object]] = []
    current: list[dict[str, object]] = []

    def flush() -> None:
        if not current:
            return
        text = "".join(str(word["word"]) for word in current).strip()
        if text:
            cues.append({
                "start": float(current[0]["start"]),
                "end": float(current[-1]["end"]),
                "text": text,
            })
        current.clear()

    for word in words:
        fragment = str(word["word"])
        if current:
            prior = current[-1]
            prior_text = "".join(str(item["word"]) for item in current).strip()
            gap = float(word["start"]) - float(prior["end"])
            sentence_end = str(prior["word"]).rstrip().endswith((".", "?", "!"))
            too_long = len(prior_text) + len(fragment) > 48
            too_wide = float(word["end"]) - float(current[0]["start"]) > 3.4
            if gap > 0.90 or sentence_end or too_long or too_wide:
                flush()
        current.append(word)
    flush()

    duration = min(media_duration(TRIMMED), max(float(cue["end"]) for cue in cues) + 0.60)
    cues = [cue for cue in cues if float(cue["start"]) < duration]
    return cues, duration


def timestamp(seconds: float, separator: str = ",") -> str:
    milliseconds = max(0, round(seconds * 1000))
    hours, remainder = divmod(milliseconds, 3_600_000)
    minutes, remainder = divmod(remainder, 60_000)
    seconds_ms, millis = divmod(remainder, 1000)
    return f"{hours:02}:{minutes:02}:{seconds_ms:02}{separator}{millis:03}"


def make_caption_images(cues: list[dict[str, object]]) -> list[Path]:
    CAPTION_FRAMES.mkdir(parents=True, exist_ok=True)
    font = ImageFont.truetype(FONT_PATH, 38)
    paths = []
    for index, cue in enumerate(cues):
        image = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        lines = textwrap.wrap(
            str(cue["text"]), width=29, break_long_words=False, break_on_hyphens=False,
        ) or [str(cue["text"])]
        if len(lines) > 2:
            raise RuntimeError(f"caption exceeds two lines: {cue['text']}")
        boxes = [draw.textbbox((0, 0), line, font=font, stroke_width=0) for line in lines]
        line_height = 48
        text_width = max(box[2] - box[0] for box in boxes)
        box_width = min(WIDTH - 48, text_width + 48)
        box_height = line_height * len(lines) + 28
        left, top = (WIDTH - box_width) // 2, HEIGHT - 132 - box_height
        draw.rounded_rectangle(
            (left, top, left + box_width, top + box_height),
            radius=16, fill=(20, 18, 43, 224),
            outline=(242, 238, 230, 100), width=2,
        )
        y = top + 12
        for line, box in zip(lines, boxes):
            line_width = box[2] - box[0]
            x = (WIDTH - line_width) // 2
            draw.text((x, y), line, font=font, fill=(246, 243, 235, 255))
            y += line_height
        path = CAPTION_FRAMES / f"cue_{index:03}.png"
        image.save(path)
        paths.append(path)
    return paths


def make_srt(cues: list[dict[str, object]]) -> None:
    entries = []
    for index, cue in enumerate(cues, 1):
        lines = textwrap.wrap(
            str(cue["text"]), width=29, break_long_words=False, break_on_hyphens=False,
        )
        entries.append(
            f"{index}\n{timestamp(float(cue['start']))} --> {timestamp(float(cue['end']))}\n"
            + "\n".join(lines)
        )
    CAPTIONS.write_text("\n\n".join(entries) + "\n")


def render(
    destination: Path,
    *,
    source_offset: float,
    duration: float,
    transition: str,
    captions: list[tuple[dict[str, object], Path]] | None = None,
) -> None:
    if transition not in {"hard", "fade"}:
        raise ValueError(f"unsupported transition: {transition}")
    command = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(TRIMMED)]
    for path, _, _ in BROLL:
        command.extend(["-i", str(path)])
    if captions:
        for _, image in captions:
            command.extend(["-loop", "1", "-framerate", "1", "-i", str(image)])

    graph = [
        f"[0:v]trim=start={source_offset:.3f}:duration={duration:.3f},"
        f"setpts=PTS-STARTPTS,scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,"
        f"crop={WIDTH}:{HEIGHT},setsar=1,fps={FPS}[base]"
    ]
    previous = "base"
    for index, (_, start, end) in enumerate(BROLL):
        input_index = index + 1
        label = f"broll{index}"
        overlay = f"scene{index}"
        local_start = start - source_offset
        local_end = end - source_offset
        if local_end <= 0 or local_start >= duration:
            continue
        graph.append(
            f"[{input_index}:v]trim=duration={end - start:.3f},"
            f"setpts=PTS-STARTPTS+{local_start:.3f}/TB,"
            f"scale={WIDTH}:{HEIGHT}:force_original_aspect_ratio=increase,"
            f"crop={WIDTH}:{HEIGHT},setsar=1,format=rgba"
            + (
                f",fade=t=in:st={local_start:.3f}:d=0.35:alpha=1"
                f",fade=t=out:st={local_end - 0.35:.3f}:d=0.35:alpha=1"
                if transition == "fade" else ""
            )
            + f"[{label}]"
        )
        graph.append(
            f"[{previous}][{label}]overlay=eof_action=pass:"
            f"enable='between(t,{local_start:.3f},{local_end:.3f})'[{overlay}]"
        )
        previous = overlay

    first_caption_input = 3
    for index, (cue, _) in enumerate(captions or []):
        input_index = first_caption_input + index
        label = f"caption{index}"
        output = f"captioned{index}"
        start = float(cue["start"]) - source_offset
        end = float(cue["end"]) - source_offset
        if end <= 0 or start >= duration:
            continue
        graph.append(f"[{input_index}:v]format=rgba[{label}]")
        graph.append(
            f"[{previous}][{label}]overlay=eof_action=repeat:"
            f"enable='between(t,{max(0, start):.3f},{min(duration, end):.3f})'[{output}]"
        )
        previous = output

    graph.append(
        f"[{previous}]fade=t=in:st=0:d=0.25,"
        f"fade=t=out:st={duration - 0.30:.3f}:d=0.30[vout]"
    )
    graph.append(
        f"[0:a]atrim=start={source_offset:.3f}:duration={duration:.3f},"
        f"asetpts=PTS-STARTPTS,loudnorm=I=-16:TP=-1.5:LRA=11,"
        f"afade=t=in:st=0:d=0.15,afade=t=out:st={duration - 0.25:.3f}:d=0.25[aout]"
    )
    command.extend([
        "-filter_complex", ";".join(graph),
        "-map", "[vout]", "-map", "[aout]", "-t", f"{duration:.3f}",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
        "-pix_fmt", "yuv420p", "-r", str(FPS),
        "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
        "-movflags", "+faststart", str(destination),
    ])
    run(command)


def embed_subtitles(rendered: Path) -> None:
    run([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-i", str(rendered), "-i", str(CAPTIONS),
        "-map", "0:v:0", "-map", "0:a:0", "-map", "1:s:0",
        "-c", "copy", "-c:s", "mov_text", "-metadata:s:s:0", "language=eng",
        "-movflags", "+faststart", str(FINAL_WITH_SUBS),
    ])
    FINAL_WITH_SUBS.replace(FINAL)


def write_report(trim_start: float, trim_end: float, duration: float, cues: list[dict[str, object]]) -> None:
    pipeline_clips = {}
    for clip in sorted(PIPELINE_CLIPS.glob("*.mp4")):
        if clip.name == "clip.mp4":
            continue
        pipeline_clips[clip.name] = {
            "path": str(clip.relative_to(ROOT)),
            "bytes": clip.stat().st_size,
            "sha256": hashlib.sha256(clip.read_bytes()).hexdigest(),
        }
    transcript = json.loads(TRANSCRIPT.read_text())
    report = {
        "final": str(FINAL.relative_to(ROOT)),
        "bytes": FINAL.stat().st_size,
        "sha256": hashlib.sha256(FINAL.read_bytes()).hexdigest(),
        "duration_seconds": round(duration, 3),
        "video": {"width": WIDTH, "height": HEIGHT, "fps": FPS, "codec": "h264", "pixel_format": "yuv420p"},
        "audio": {"codec": "aac", "sample_rate_hz": 48000, "source": "Scott Kelly speech only; B-roll audio excluded", "normalization": "EBU loudnorm I=-16 LUFS, TP=-1.5 dB"},
        "trim": {
            "source": str(SPEECH_SOURCE.relative_to(ROOT)),
            "start_seconds": round(trim_start, 3),
            "end_seconds": round(trim_end, 3),
            "source_duration_seconds": round(media_duration(SPEECH_SOURCE), 3),
            "removed_edge_silence_seconds": round(trim_start + media_duration(SPEECH_SOURCE) - trim_end, 3),
            "silence_detection": f"ffmpeg silencedetect noise={SILENCE_DB}dB duration={SILENCE_MIN_S}s",
        },
        "transcription": {
            "method": "pipeline/transcribe.py transcribe() -> mlx_whisper on local Apple Silicon",
            "model": lynxr_transcribe.MODEL,
            "language": transcript.get("language"),
            "has_speech": transcript.get("has_speech"),
            "no_speech_probability": transcript.get("no_speech_prob"),
            "transcript": transcript.get("text"),
            "caption_timestamps": "local MLX Whisper word_timestamps=True; SRT and visible image overlays generated from word timings",
            "caption_cues": len(cues),
        },
        "b_roll": [
            {"source": str(path.relative_to(ROOT)), "start_seconds": start, "end_seconds": end,
             "transition": "0.35s alpha dissolve"}
            for path, start, end in BROLL
        ],
        "iss_reference_excerpt": str((EXCERPTS / "iss_reference_6s.mp4").relative_to(ROOT)),
        "format_reference": {
            "source": "test_artifacts/real_media_acceptance/source_media/pov_tiktok_guy_by_brian_park.webm",
            "transcript": "test_artifacts/real_media_acceptance/reference_transcript.json",
            "analysis": "test_artifacts/real_media_acceptance/reference_format_analysis.md",
            "visual_evidence": "test_artifacts/real_media_acceptance/evidence/reference_frames_contact_sheet.png",
            "license": "CC BY-SA 4.0; see LICENSE_MANIFEST.json",
            "included_in_final": False,
            "current_trend_claim_or_metrics": False,
        },
        "production_make_clip_outputs": pipeline_clips,
        "hosted_model_inference_calls": 0,
        "paid_services": 0,
        "physical_camera_input": False,
        "source_kind": "public-domain NASA footage in final edit; separate CC BY-SA format reference excluded from final",
        "human_listening_inspection": False,
        "visual_evidence": [
            "evidence/final_frame_contact_sheet_labeled.png",
            "evidence/ab_transition_comparison.png",
            "evidence/reference_frames_contact_sheet.png (separate format-reference review)",
        ],
        "audio_playback_review": "See evidence/validation.txt; local playback command is not a human listening attestation.",
    }
    (ARTIFACT / "render_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")


def main() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    trim_start, trim_end = prepare_speech()
    prepare_excerpts()
    encode_pipeline_clips()
    cues, duration = caption_cues()
    make_srt(cues)
    images = make_caption_images(cues)
    render(
        OUTPUT / "transition_A_hard_cut.mp4",
        source_offset=29.0, duration=12.0, transition="hard",
    )
    render(
        OUTPUT / "transition_B_fade.mp4",
        source_offset=29.0, duration=12.0, transition="fade",
    )
    render(
        HARDSUB_RENDER,
        source_offset=0.0, duration=duration, transition="fade",
        captions=list(zip(cues, images)),
    )
    embed_subtitles(HARDSUB_RENDER)
    write_report(trim_start, trim_end, duration, cues)
    print(f"rendered {FINAL}")
    print(f"duration={duration:.3f}s cues={len(cues)} model={lynxr_transcribe.MODEL}")


if __name__ == "__main__":
    main()
