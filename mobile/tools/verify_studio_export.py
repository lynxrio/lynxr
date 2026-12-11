"""Independently probe/decode the native three-color, three-tone synthetic export."""

import json
import math
import struct
import subprocess
import sys
from pathlib import Path

path = Path(sys.argv[1]).resolve()
meta = json.loads(
    subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_streams",
            "-show_format",
            "-of",
            "json",
            str(path),
        ]
    )
)
video = next(s for s in meta["streams"] if s["codec_type"] == "video")
audio = next(s for s in meta["streams"] if s["codec_type"] == "audio")
assert (video["width"], video["height"]) == (1080, 1920)
assert abs(float(meta["format"]["duration"]) - 6) < 0.2
assert video["codec_name"] == "h264" and audio["codec_name"] == "aac"
order = []
for second, color, frequency in [(1, "blue", 880), (3, "red", 440), (5, "green", 660)]:
    pixel = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-ss",
            str(second),
            "-i",
            str(path),
            "-vf",
            "crop=2:2:100:500,scale=1:1",
            "-frames:v",
            "1",
            "-pix_fmt",
            "rgb24",
            "-f",
            "rawvideo",
            "-",
        ]
    )
    observed = ["red", "green", "blue"][max(range(3), key=lambda i: pixel[i])]
    assert observed == color, (second, observed, color)
    raw = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-ss",
            str(second),
            "-t",
            "0.2",
            "-i",
            str(path),
            "-vn",
            "-ac",
            "1",
            "-ar",
            "48000",
            "-f",
            "f32le",
            "-",
        ]
    )
    samples = struct.unpack("<" + "f" * (len(raw) // 4), raw)

    def power(hz, values=samples):
        return (
            sum(
                v * math.sin(2 * math.pi * hz * i / 48000) for i, v in enumerate(values)
            )
            ** 2
            + sum(
                v * math.cos(2 * math.pi * hz * i / 48000) for i, v in enumerate(values)
            )
            ** 2
        )

    assert max([440, 660, 880], key=power) == frequency
    # Caption band includes both light glyphs and darker background; not a blank colored frame.
    caption = subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-ss",
            str(second),
            "-i",
            str(path),
            "-vf",
            "crop=900:340:90:1390",
            "-frames:v",
            "1",
            "-pix_fmt",
            "gray",
            "-f",
            "rawvideo",
            "-",
        ]
    )
    assert min(caption) < 80 and max(caption) > 210
    order.append(
        {
            "at_s": second,
            "color": observed,
            "tone_hz": frequency,
            "caption_pixels_verified": True,
        }
    )
subprocess.run(
    ["ffmpeg", "-v", "error", "-i", str(path), "-f", "null", "-"], check=True
)
print(
    json.dumps(
        {
            "evidence": "native export of explicitly synthetic media; not camera evidence",
            "duration_s": float(meta["format"]["duration"]),
            "width": video["width"],
            "height": video["height"],
            "video_codec": video["codec_name"],
            "audio_codec": audio["codec_name"],
            "fps": video["r_frame_rate"],
            "decode": "complete file passed",
            "ordered_segments": order,
        },
        indent=2,
    )
)
