#!/usr/bin/env python3
"""Download each video's audio and transcribe it locally.

WHY THIS EXISTS
---------------
Every tag we have was inferred from caption text. A caption cannot tell you
whether someone is talking to camera or narrating over b-roll, and it usually
isn't the hook at all — the taxonomy defines the hook as "the exact words said
in the first ~2 seconds". That sentence is in the audio, nowhere else. So the
single biggest accuracy unlock is hearing the video.

HOW
---
yt-dlp pulls audio only (no video, so it's fast and small), and mlx-whisper
transcribes on the Apple-Silicon GPU. Both are local: no API key, no per-video
cost, no rate limit. The only budget is time.

The output records the first-3-seconds text separately, because that segment IS
the spoken hook and is what the retagger keys on.

Usage:
    python transcribe.py --limit 25            # try it on 25 videos
    python transcribe.py                       # everything untranscribed
    python transcribe.py --platform tiktok     # one platform

Resumable: every finished video is appended to output/transcripts.jsonl and
skipped on the next run. Ctrl-C any time; nothing is lost.
"""

import argparse
import csv
import json
import logging
import math
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from analyze_visuals import yt_dlp_bin  # noqa: E402 — CI has no ./venv; see fetch_audio() below
import envcfg  # noqa: E402 — the one place a secret or config value is read; see its docstring.

ROOT = Path(__file__).parent.parent
MASTER = ROOT / "output" / "master_video_database.csv"
OUT = ROOT / "output" / "transcripts.jsonl"

# Whisper size/quality trade-off. "small" is the sweet spot for short-form:
# near-large accuracy on clear speech, several times faster. Bump to
# "mlx-community/whisper-large-v3-mlx" if you want maximum fidelity.
# Overridable so CI can name a faster-whisper size ("small") while the Mac
# keeps the MLX repo id. _size_of() maps between them either way.
MODEL = envcfg.first(os.environ.get("WHISPER_MODEL"), default="mlx-community/whisper-small-mlx")
HOOK_SECONDS = 3.0

(ROOT / "output").mkdir(exist_ok=True)   # gitignored: absent in a fresh CI checkout

logging.basicConfig(
    level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
    handlers=[logging.StreamHandler(sys.stdout),
              logging.FileHandler(ROOT / "output" / "transcribe.log")],
)
log = logging.getLogger("transcribe")


def already_done(require_segments=False):
    if not OUT.exists():
        return set()
    done = set()
    for line in OUT.read_text().splitlines():
        try:
            d = json.loads(line)
        except Exception:
            continue
        # Only successes count as done — failures are usually transient
        # (rate limits, missing impersonation) and should be retried on a
        # later run rather than written off forever.
        if d.get("error"):
            continue
        # With require_segments, speech entries written before segment
        # timestamps existed count as NOT done so they get re-transcribed.
        if require_segments and d.get("has_speech") and "segments" not in d:
            continue
        done.add(d["video_id"])
    return done


# IMPERSONATION IS OPTIONAL, AND ASKING FOR IT WHEN IT IS MISSING KILLS THE DOWNLOAD.
# yt-dlp's --impersonate needs curl_cffi. When that import is absent yt-dlp does not
# fall back — it raises "Impersonate target chrome is not available" and exits before
# touching the network, so EVERY audio fetch fails in ~0.2s. That is what was happening
# on the Fly worker (image has no curl_cffi), which silently disabled both the match
# lane's only download path and process_adaptations' "video refused; audio still
# scripts it" fallback. Found 2026-10-07 by running the real command on the worker;
# plain TikTok downloads succeed there in about a second without impersonation.
# So: ask for it only when it can actually be served, and keep working when it cannot.
def _can_impersonate():
    try:
        import curl_cffi  # noqa: F401 -- presence is the whole test
        return True
    except Exception:      # noqa: BLE001 -- any import failure means the target is unavailable
        return False


def fetch_audio(url, dest_dir):
    """Audio-only download. Returns the file path, or None if unavailable."""
    out_tmpl = str(dest_dir / "%(id)s.%(ext)s")
    impersonate = ["--impersonate", "chrome"] if _can_impersonate() else []
    cmd = [
        yt_dlp_bin(),
        # TikTok lists every format as carrying aac, but the h265 ("bytevc1")
        # variants it actually delivers frequently contain a video stream only —
        # ffprobe then reports "unable to obtain file audio codec" and the whole
        # download is wasted. The h264 variants are reliably muxed, so prefer
        # them explicitly. Verified: the same video fails on bytevc1_1080p and
        # succeeds on h264_540p.
        "-f", "bestaudio/best[vcodec^=avc]/best[vcodec^=h264]/best",
        # TikTok increasingly requires browser impersonation (curl-cffi). Only sent when
        # curl_cffi is importable — see _can_impersonate() above.
        *impersonate,
        "-x", "--audio-format", "mp3", "--audio-quality", "5",
        "--no-playlist", "--no-warnings", "--quiet",
        "--socket-timeout", "20", "--retries", "2",
        "-o", out_tmpl, url,
    ]
    try:
        subprocess.run(cmd, check=True, capture_output=True, timeout=180)
    except subprocess.CalledProcessError as e:
        return None, (e.stderr or b"").decode()[:160]
    except subprocess.TimeoutExpired:
        return None, "download timed out"
    files = list(dest_dir.glob("*.mp3"))
    return (files[0], None) if files else (None, "no audio produced")


# Whisper hallucinates on music-only audio — it loops a phrase ("I'm sorry"
# twenty times) or emits a fragment. Short-form is full of music-only clips, so
# detecting "no speech" is not an edge case: it is a real, useful answer. A
# video with no speech has no spoken hook, which itself tells the tagger
# something (the hook is visual or on-screen text, not said aloud).
NO_SPEECH_PROB = 0.6     # Whisper's own per-segment confidence
MIN_COMPRESSION = 2.4    # gzip ratio above this = looping text
MIN_WORDS = 3


def probe_audio(path):
    """Inspect actual streams; a failed probe is not evidence of silence."""
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "format=duration:stream=codec_type", "-of", "json", str(path)],
        capture_output=True, text=True, timeout=20)
    if result.returncode:
        raise RuntimeError("reference media probe failed")
    data = json.loads(result.stdout)
    duration = float((data.get("format") or {}).get("duration") or 0)
    if not math.isfinite(duration) or duration < 0:
        duration = 0
    return {"duration": duration,
            "has_audio": any(s.get("codec_type") == "audio" for s in data.get("streams", []))}


def audio_peak(path):
    """Bounded local signal check. None means unknown, never silence."""
    try:
        result = subprocess.run(
            ["ffmpeg", "-hide_banner", "-nostdin", "-i", str(path),
             "-map", "0:a:0", "-vn", "-af", "volumedetect", "-f", "null", "-"],
            capture_output=True, text=True, timeout=30)
        match = re.search(r"max_volume:\s*(-?inf|-?\d+(?:\.\d+)?)\s*dB", result.stderr)
        return float(match[1]) if result.returncode == 0 and match else None
    except (OSError, subprocess.TimeoutExpired):
        return None


def empty_transcription(info, status):
    return {"text": "", "hook_spoken": "", "has_speech": False,
            "no_speech_prob": None, "language": "", "segments": [],
            "duration": round(info["duration"], 3),
            "audio_status": status, "speech_model": None}


def looks_hallucinated(text, segs):
    words = text.split()
    if len(words) < MIN_WORDS:
        # "Stop!" / "Look here" can be the entire real dialogue. Keep short
        # utterances only with explicit strong ASR evidence, not missing defaults.
        if not words or not segs or not all(
            s.get("no_speech_prob") is not None and s["no_speech_prob"] < 0.35
            and s.get("avg_logprob") is not None and s["avg_logprob"] >= -0.7
            for s in segs
        ):
            return True
    # a handful of unique words stretched over many = a loop
    if len(set(w.lower() for w in words)) / len(words) < 0.35 and len(words) > 8:
        return True
    if segs:
        if any(s.get("avg_logprob") is not None and s["avg_logprob"] < -1.0 for s in segs):
            return True
        avg_ns = sum(s.get("no_speech_prob", 0) for s in segs) / len(segs)
        if avg_ns > NO_SPEECH_PROB:
            return True
        if max((s.get("compression_ratio", 0) for s in segs), default=0) > MIN_COMPRESSION:
            return True
    return False


def _size_of(model):
    """'mlx-community/whisper-small-mlx' -> 'small'. The MLX repo names and the
    faster-whisper size names describe the same weights; only the packaging
    differs, so one setting drives both backends."""
    tail = str(model).rsplit("/", 1)[-1]
    return tail.replace("whisper-", "").replace("-mlx", "") or "small"


def _mlx(path, model):
    import mlx_whisper
    # Serialised like _faster: two threads transcribing at once through MLX
    # segfaulted the process (exit 139) on 2026-09-14, in a two-format agency pass.
    with TRANSCRIBE_SEM:
        return mlx_whisper.transcribe(str(path), path_or_hf_repo=model, verbose=False)


_MODELS = {}
_MODELS_LOCK = threading.Lock()

# Fly gives this app 2 shared vCPUs, and Whisper is the only genuinely
# CPU-bound stage — three concurrent scripts (pipeline/process_adaptations.py
# Step 7) transcribing at once would thrash rather than finish any of them
# faster. Serialise the actual transcribe() call; downloading and the model
# calls stay concurrent around it.
TRANSCRIBE_SEM = threading.BoundedSemaphore(int(envcfg.first(os.environ.get("WHISPER_CONCURRENCY"), default="1")))


def load_faster(model):
    """One WhisperModel per size, per process. ~1GB resident and ~1.7s to load
    off a warm page cache — paying that once per script inside a batch is pure
    waste, and paying it three times concurrently is 3GB on a 4GB machine."""
    size = _size_of(model)
    with _MODELS_LOCK:
        if size not in _MODELS:
            from faster_whisper import WhisperModel
            _MODELS[size] = WhisperModel(size, device="cpu", compute_type="int8")
        return _MODELS[size]


def _faster(path, model):
    """CPU backend for anywhere that is not an Apple GPU — CI runners, Linux
    boxes. Same fields the MLX path returns, so `transcribe` cannot tell them
    apart."""
    m = load_faster(model)
    with TRANSCRIBE_SEM:
        segs, info = m.transcribe(str(path), vad_filter=True)
        segs = list(segs)
    out = [{"start": sg.start, "end": sg.end, "text": sg.text,
            "no_speech_prob": getattr(sg, "no_speech_prob", 0.0),
            "avg_logprob": getattr(sg, "avg_logprob", None),
            "compression_ratio": getattr(sg, "compression_ratio", 0.0)} for sg in segs]
    return {"segments": out,
            "text": " ".join(sg["text"].strip() for sg in out),
            "language": getattr(info, "language", "") or ""}


def transcribe(path, model):
    info = probe_audio(path)
    if not info["has_audio"]:
        return empty_transcription(info, "no_audio")
    peak = audio_peak(path)
    if peak is not None and peak <= -75:
        return empty_transcription(info, "silent_or_near_silent")
    # MLX is the fast path and only exists on Apple Silicon. Falling back rather
    # than branching on platform keeps one code path everywhere.
    try:
        r = _mlx(path, model)
    except ImportError:
        r = _faster(path, model)
    raw_segs = r.get("segments") or []
    segs = [s for s in raw_segs if s.get("end", 0) > s.get("start", 0) >= 0
            and not looks_hallucinated((s.get("text") or "").strip(), [s])]
    text = " ".join(s["text"].strip() for s in segs) if raw_segs else (r.get("text") or "").strip()
    hook = " ".join(s["text"].strip() for s in segs
                    if s.get("start", 0) < HOOK_SECONDS).strip()
    speech = not looks_hallucinated(text, segs)
    avg_ns = round(sum(s.get("no_speech_prob", 0) for s in segs) / len(segs), 3) if segs else None
    return {
        "text": text if speech else "",
        "hook_spoken": hook if speech else "",
        "has_speech": speech,
        "no_speech_prob": avg_ns,
        "language": r.get("language", ""),
        # ASR's final word is not the end of a visual video. Preserve its tail.
        "duration": round(info["duration"] or (segs[-1]["end"] if segs else 0), 3),
        "audio_status": "speech_detected" if speech else "no_meaningful_speech_detected",
        "speech_model": model,
        "discarded_asr_segments": len(raw_segs) - len(segs),
        # Whisper's real segment timings — [start, end, text] — so beats in
        # tailored scripts follow the video's actual pacing, not an estimate.
        "segments": [[round(s.get("start", 0), 1), round(s.get("end", 0), 1), s["text"].strip()]
                     for s in segs] if speech else [],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--platform", default="")
    ap.add_argument("--model", default=MODEL)
    ap.add_argument("--redo-nosegments", action="store_true",
                    help="re-transcribe speech entries recorded before segment timestamps")
    ap.add_argument("--only-suspect", action="store_true",
                    help="re-transcribe only entries with quality red flags (looping, "
                         "sparse output, low confidence) — pair with a bigger --model")
    args = ap.parse_args()

    rows = list(csv.DictReader(open(MASTER, newline="", encoding="utf-8")))
    done = already_done(require_segments=args.redo_nosegments)
    if args.only_suspect:
        # Quality triage: the current transcript exists but looks wrong —
        # whisper looping one phrase, far too few words for the duration, or
        # low model confidence. A bigger model usually fixes all three.
        from collections import Counter as C
        suspect = set()
        for line in OUT.read_text().splitlines():
            try:
                d = json.loads(line)
            except Exception:
                continue
            if d.get("error") or not d.get("has_speech"):
                suspect.discard(str(d["video_id"]))
                continue
            words = (d.get("text") or "").split()
            dur = d.get("duration") or 0
            grams = C(tuple(words[i:i + 3]) for i in range(len(words) - 2))
            bad = (grams and grams.most_common(1)[0][1] >= 4) \
                or (dur > 15 and len(words) / dur < 0.8) \
                or d.get("no_speech_prob", 0) > 0.45
            # last entry per id wins, matching every other consumer
            (suspect.add if bad else suspect.discard)(str(d["video_id"]))
        done = {v for v in done if v not in suspect}
        log.info("suspect re-transcription: %d flagged", len(suspect))
    todo = [r for r in rows
            if r.get("url") and r["video_id"] not in done
            and (not args.platform or r["platform"] == args.platform)]
    # Highest-view videos first: they carry the most weight in every scoreboard,
    # so a partial run still improves the numbers that matter most.
    todo.sort(key=lambda r: -int(float(r.get("views") or 0)))
    if args.limit:
        todo = todo[: args.limit]

    log.info("%d already transcribed; %d queued (model: %s)", len(done), len(todo), args.model)
    ok = failed = 0
    t0 = time.time()

    with open(OUT, "a", encoding="utf-8") as sink:
        for i, r in enumerate(todo, 1):
            with tempfile.TemporaryDirectory() as td:
                audio, err = fetch_audio(r["url"], Path(td))
                if not audio:
                    failed += 1
                    log.warning("[%d/%d] %s — no audio (%s)", i, len(todo), r["video_id"], err)
                    sink.write(json.dumps({"video_id": r["video_id"], "error": err or "unavailable"}) + "\n")
                    sink.flush()
                    continue
                try:
                    t = transcribe(audio, args.model)
                except Exception as e:
                    failed += 1
                    log.warning("[%d/%d] %s — transcribe failed: %s", i, len(todo), r["video_id"], e)
                    continue
            rec = {"video_id": r["video_id"], "platform": r["platform"], "url": r["url"], **t}
            sink.write(json.dumps(rec, ensure_ascii=False) + "\n")
            sink.flush()
            ok += 1
            rate = (time.time() - t0) / max(ok + failed, 1)
            log.info("[%d/%d] %s (%.0fs) %s", i, len(todo), r["video_id"], t["duration"],
                     ("hook: " + t["hook_spoken"][:70]) if t["has_speech"] else "no speech (music/visual only)")
            if i % 25 == 0:
                log.info("--- %d ok, %d failed, %.1fs/video, ~%.0f min left ---",
                         ok, failed, rate, rate * (len(todo) - i) / 60)

    speech = sum(1 for l in OUT.read_text().splitlines()
                 if json.loads(l).get("has_speech")) if OUT.exists() else 0
    log.info("DONE: %d processed, %d failed. %d have speech -> %s", ok, failed, speech, OUT)


if __name__ == "__main__":
    main()

