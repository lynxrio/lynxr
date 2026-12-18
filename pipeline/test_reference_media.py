"""Media/routing regressions, not a meme benchmark or model-quality score.

Real FFmpeg media and frame processing; provider/ASR responses explicitly stubbed
except the optional, hash-verified NASA recognition test. No hosted calls, writes,
customer media, credentials or inference spend. Run with the contract-test SDK.
"""
import hashlib
import json
import logging
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import analyze_visuals as V
import process_adaptations as P
import transcribe as T

ROOT = Path(__file__).resolve().parents[1]
GLYPHS = {"S": [31,16,16,31,1,1,31], "E": [31,16,16,30,16,16,31],
          "T": [31,4,4,4,4,4,4], "U": [17,17,17,17,17,17,31],
          "P": [30,17,17,30,16,16,16], "A": [14,17,17,31,17,17,17],
          "Y": [17,17,10,4,4,4,4], "O": [14,17,17,17,17,17,14],
          "F": [31,16,16,30,16,16,16]}


def run_media(args):
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *args],
                   capture_output=True, check=True, timeout=45)


def make_visual_fixture(path, overlay=False):
    """Original authored two-scene fixture; custom bitmap text needs no OCR dep."""
    for i, word in enumerate(("SETUP", "PAYOFF")):
        bg, fg = ((20, 20, 20), (245, 245, 245)) if i == 0 else ((240, 240, 240), (10, 10, 10))
        pixels = bytearray(bg * (320 * 568))
        if overlay:
            scale = 7
            left = (320 - len(word) * 6 * scale) // 2
            for n, letter in enumerate(word):
                for y, row in enumerate(GLYPHS[letter]):
                    for x in range(5):
                        if row & (1 << (4-x)):
                            for dy in range(scale):
                                for dx in range(scale):
                                    pos = ((100+y*scale+dy)*320+left+n*6*scale+x*scale+dx)*3
                                    pixels[pos:pos+3] = bytes(fg)
        # A real visible prop changes position between frames; no human subject.
        for y in range(260, 360):
            for x in range(30+i*140, 130+i*140):
                pos = (y*320+x)*3
                pixels[pos:pos+3] = bytes((200, 50, 40))
        (path.parent/f"{path.stem}-{i}.ppm").write_bytes(b"P6\n320 568\n255\n"+pixels)
    run_media(["-loop", "1", "-framerate", "12", "-t", "2", "-i", str(path.parent/f"{path.stem}-0.ppm"),
               "-loop", "1", "-framerate", "12", "-t", "2", "-i", str(path.parent/f"{path.stem}-1.ppm"),
               "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]",
               "-c:v", "libx264", "-pix_fmt", "yuv420p", str(path)])


class FixtureProvider:
    """Deterministic fabricated provider response; never model-quality evidence."""
    def __init__(self, ocr=False, bad_time=False):
        self.messages = self
        self.calls = []
        self.ocr = ocr
        self.bad_time = bad_time

    def create(self, **kw):
        self.calls.append(kw)
        schema = kw["output_config"]["format"]["schema"]
        result = {}
        if "shots" in schema["properties"]:
            times = [float(b["text"].split("t=")[1].split("s:")[0])
                     for b in kw["messages"][0]["content"]
                     if b["type"] == "text" and b["text"].startswith("Frame at t=")]
            result = {"shots": [{"t": 999 if self.bad_time else t,
                        "visual": "Stubbed observation of the authored test scene",
                        "onscreen_text": ("SETUP" if t < 2 else "PAYOFF") if self.ocr else ""}
                       for t in times]}
        return SimpleNamespace(content=[SimpleNamespace(type="text", text=json.dumps(result))], usage=None)


def asr_result(text="", no_speech=0.9, logprob=-2):
    return {"text": text, "language": "en", "segments": [] if not text else [
        {"start": 0.2, "end": 1.2, "text": text, "no_speech_prob": no_speech,
         "avg_logprob": logprob, "compression_ratio": 1.0}]}


class ReferenceMedia(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
            raise RuntimeError("reference-media tests require FFmpeg/ffprobe")
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.temp.name)
        cls.video = cls.root/"silent.mp4"
        cls.overlay = cls.root/"overlay.mp4"
        cls.quiet = cls.root/"quiet.mp4"
        cls.music = cls.root/"instrumental.mp4"
        make_visual_fixture(cls.video)
        make_visual_fixture(cls.overlay, True)
        run_media(["-i", str(cls.video), "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono",
                   "-t", "4", "-c:v", "copy", "-c:a", "aac", str(cls.quiet)])
        run_media(["-i", str(cls.video), "-f", "lavfi", "-i",
                   "aevalsrc=0.07*sin(2*PI*261.63*t)+0.07*sin(2*PI*329.63*t)+0.07*sin(2*PI*392*t):s=16000:d=4",
                   "-t", "4", "-c:v", "copy", "-c:a", "aac", str(cls.music)])

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_no_audio_and_digital_silence_skip_decoder(self):
        with patch.object(T, "_mlx", side_effect=AssertionError("ASR must not run")):
            for file, status in [(self.video, "no_audio"), (self.quiet, "silent_or_near_silent")]:
                with self.subTest(file=file.name):
                    r = T.transcribe(file, "small")
                    self.assertFalse(r["has_speech"])
                    self.assertEqual((r["text"], r["segments"]), ("", []))
                    self.assertEqual(r["audio_status"], status)
                    self.assertAlmostEqual(r["duration"], 4, places=1)

    def test_non_speech_audio_does_not_promote_a_low_confidence_phrase(self):
        with patch.object(T, "_mlx", return_value=asr_result("thank you")):
            r = T.transcribe(self.music, "small")
        self.assertEqual(r["audio_status"], "no_meaningful_speech_detected")
        self.assertEqual((r["text"], r["segments"]), ("", []))

    def test_short_confident_speech_and_visual_tail_are_retained(self):
        with patch.object(T, "_mlx", return_value=asr_result("Look here", 0.01, -0.2)):
            r = T.transcribe(self.music, "small")
        self.assertEqual(r["text"], "Look here")
        self.assertTrue(r["has_speech"])
        self.assertGreater(r["duration"], r["segments"][-1][1]+2)

    def test_decoder_errors_are_not_converted_to_no_speech(self):
        with patch.object(T, "_mlx", side_effect=RuntimeError("fixture decode failure")):
            with self.assertRaisesRegex(RuntimeError, "decode failure"):
                T.transcribe(self.music, "small")

    def test_suspect_segment_does_not_erase_independent_valid_speech(self):
        result = asr_result("Look here", 0.01, -0.2)
        result["segments"].append({"start": 2, "end": 3, "text": "invented fixture words",
                                   "no_speech_prob": 0.99, "avg_logprob": -2})
        with patch.object(T, "_mlx", return_value=result):
            r = T.transcribe(self.music, "small")
        self.assertEqual(r["text"], "Look here")
        self.assertEqual(r["discarded_asr_segments"], 1)

    def test_bad_media_is_not_silence(self):
        file = self.root/"bad.mp4"
        file.write_text("broken media")
        with self.assertRaisesRegex(RuntimeError, "probe failed"):
            T.transcribe(file, "small")

    def test_real_frames_cover_scene_change_and_tail_with_fixed_budget(self):
        report = {}
        times = V.reference_frame_times(self.overlay, {"segments": [[0, 0.4, "word"]]}, 4, report)
        frames = V.extract_frames(self.overlay, times, self.root)
        self.assertEqual(report["scene_probe"], "complete")
        self.assertLessEqual(len(times), 12)
        self.assertEqual(times, sorted(set(times)))
        self.assertTrue(any(2 <= t <= 2.5 for t in times))
        self.assertGreater(max(times), 3.8)
        self.assertEqual([t for t, _ in frames], times)

    def test_long_dialogue_still_samples_late_visuals(self):
        with patch.object(V, "scene_times", return_value=list(range(1, 299))):
            times = V.reference_frame_times(self.video, {"segments": [[n, n+1, "speech"] for n in range(20)]}, 300)
        self.assertLessEqual(len(times), 12)
        self.assertEqual(times[0], 0)
        self.assertGreater(times[-1], 290)

    def test_vision_ocr_stays_distinct_from_ai_descriptions(self):
        times = [0.1, 2.2, 3.8]
        frames = V.extract_frames(self.overlay, times, self.root)
        r = V.analyze_reference(FixtureProvider(ocr=True), frames)
        self.assertEqual([s["onscreen_text"] for s in r["shots"]], ["SETUP", "PAYOFF", "PAYOFF"])
        self.assertTrue(all("AI visual description" in s["visual"] for s in r["shots"]))
        self.assertTrue(all(s["evidence"]["onscreen_text"] == "vision_ocr" for s in r["shots"]))
        with self.assertRaisesRegex(ValueError, "invented reference timestamp"):
            V.analyze_reference(FixtureProvider(bad_time=True), frames)

    def test_visual_reference_reaches_format_and_script_without_fabricated_dialogue(self):
        for clip, ocr in [(self.video, False), (self.overlay, True), (self.music, False)]:
            with self.subTest(clip=clip.name):
                a = {"id": "fixture", "sourceUrl": "https://www.tiktok.com/@fixture/video/7600000000000000001",
                     "brandId": "fixture-brand"}
                client = FixtureProvider(ocr=ocr)
                with patch.multiple(P, REUSE_SOURCES=False, download_video=lambda *args: (clip, None),
                                    make_cover=lambda *args: None, make_clip=lambda *args: None), \
                     patch.object(T, "_mlx", return_value=asr_result()):
                    self.assertTrue(P.fill_source(a, client, "unused", [], {}))
                self.assertEqual(a["source"]["script"]["text"], "")
                self.assertTrue(a["source"]["shots"])
                self.assertEqual(a["source"]["script"]["reference_analysis"]["version"], 1)
                self.assertEqual(a["source"]["script"]["reference_analysis"]["visual_status"], "completed")
                prompts = []
                def generated_fixture(client, system, schema, prompt):
                    prompts.append(prompt)
                    return {"name": "Authored contract fixture", "beats": [{}, {}]} if schema is P.FORMAT_SCHEMA else {
                        "delivery": "silent", "hook": "", "beats": [
                            {"say": "", "do": "Original authored action", "show": ""},
                            {"say": "", "do": "Original authored payoff", "show": ""}], "cta": ""}
                with patch.object(P, "structured", side_effect=generated_fixture):
                    self.assertTrue(P.extract_format(client, a, [], {}))
                    P.fill_adaptation(a, {"brands": [{"id": "fixture-brand", "name": "Fictional fixture"}]}, client, [], {})
                self.assertTrue(all("AI visual description" in p for p in prompts))
                self.assertTrue(all(not b["say"] for b in a["adaptation"]["beats"]))
                if ocr:
                    self.assertTrue(all("OCR-extracted on-screen text" in p for p in prompts))

    def test_unavailable_vision_never_becomes_empty_success(self):
        with patch.multiple(P, REUSE_SOURCES=False, download_video=lambda *args: (self.video, None),
                            make_cover=lambda *args: None, make_clip=lambda *args: None), \
             patch.object(P, "analyze_frames", side_effect=RuntimeError("fixture provider unavailable")):
            with self.assertRaisesRegex(RuntimeError, "no usable spoken or visual evidence"):
                P.fill_source({"sourceUrl": "https://www.tiktok.com/@fixture/video/7600000000000000001",
                               "source": {"shots": [{"visual_description": "Old stale fixture observation"}]}},
                              FixtureProvider(), "unused", [], {})

    def test_existing_delivery_rule_rejects_model_dialogue_for_visual_reference(self):
        bad_script = {"delivery": "spoken", "beats": [{"say": "Invented fixture dialogue"}]}
        for previous in [None, bad_script]:
            with self.subTest(previous_script=bool(previous)):
                a = {"brandId": "fixture-brand", "source": {"script": {"has_speech": False,
                     "reference_analysis": {"version": 1}}}, "format": {"name": "Fixture", "beats": [{}]}}
                if previous:
                    a["adaptation"] = previous
                with patch.object(P, "structured", return_value=bad_script):
                    with self.assertRaises(RuntimeError):
                        P.fill_adaptation(a, {"brands": [{"id": "fixture-brand", "name": "Fixture"}]}, FixtureProvider(), [], {})
                self.assertEqual(a.get("adaptation"), previous, "Retain old data without declaring the bad output successful")
                self.assertIn("aiFail", a)

    def test_legacy_non_speech_cache_is_reprocessed_without_backfill(self):
        row = {"script": {"has_speech": False}, "format": {"name": "legacy"}, "shots": []}
        with patch.object(P, "sb", return_value=[row]):
            self.assertIsNone(P.cached_source("unused", "https://example.invalid/fixture"))
            row["script"]["reference_analysis"] = {"version": 1}
            row["shots"] = [{"visual_description": "AI fixture observation"}]
            self.assertIsNotNone(P.cached_source("unused", "https://example.invalid/fixture"))
            row["shots"] = [None]
            self.assertIsNone(P.cached_source("unused", "https://example.invalid/fixture"))

    @unittest.skipUnless(os.environ.get("LYNXR_REFERENCE_NASA_FIXTURE"), "optional rights-verified NASA ASR harness")
    def test_real_nasa_dialogue_silent_music_overlay_and_mixed_media(self):
        source = Path(os.environ["LYNXR_REFERENCE_NASA_FIXTURE"])
        asset = json.loads((ROOT/"test_artifacts/real_media_acceptance/LICENSE_MANIFEST.json").read_text())["assets"][0]
        self.assertEqual(hashlib.sha256(source.read_bytes()).hexdigest(), asset["original_media"]["sha256"])
        dialogue, mixed = self.root/"dialogue.mp4", self.root/"mixed.mp4"
        run_media(["-ss", "5.5", "-i", str(source), "-t", "4", "-vf", "scale=320:-2",
                   "-c:v", "libx264", "-c:a", "aac", str(dialogue)])
        run_media(["-i", str(self.overlay), "-ss", "5.5", "-i", str(source), "-i", str(self.music),
                   "-filter_complex", "[1:a]volume=1[s];[2:a]volume=0.15[m];[s][m]amix=inputs=2:normalize=0[a]",
                   "-map", "0:v", "-map", "[a]", "-t", "4", "-c:v", "copy", "-c:a", "aac", str(mixed)])
        logging.getLogger("httpx").setLevel(logging.WARNING)
        for name, path, spoken in [("dialogue", dialogue, True), ("silent", self.video, False),
                                   ("music", self.music, False), ("overlay", self.overlay, False), ("mixed", mixed, True)]:
            with self.subTest(case=name):
                r = T.transcribe(path, "small")
                self.assertEqual(r["has_speech"], spoken, name)
                self.assertGreater(r["duration"], 3.8)
                self.assertTrue(V.extract_frames(path, V.reference_frame_times(path, r, r["duration"]), self.root))
                print(json.dumps({"fixture_case": name, "speech_detected": r["has_speech"],
                                  "audio_status": r["audio_status"], "duration": r["duration"],
                                  "evidence": "real local ASR/media only; no hosted vision or meme-quality evaluation"}))


if __name__ == "__main__":
    unittest.main()
