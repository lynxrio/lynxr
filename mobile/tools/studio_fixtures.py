"""Generate clearly artificial video/audio for native export tests, never real footage."""

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / ".build/studio-fixtures"
DEST.mkdir(parents=True, exist_ok=True)
for color, frequency in [("red", 440), ("green", 660), ("blue", 880)]:
    subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"color=c={color}:s=360x640:r=30:d=3",
            "-f",
            "lavfi",
            "-i",
            f"sine=frequency={frequency}:sample_rate=48000:duration=3",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-shortest",
            "-metadata",
            "comment=SYNTHETIC LOCAL TEST FIXTURE; NO CAMERA OR CREATOR FOOTAGE",
            str(DEST / f"{color}.mp4"),
        ],
        check=True,
    )
print(
    "Three synthetic portrait video/audio fixtures generated in ignored build output."
)
# Known signal/gap fixture: not speech, never used as a recognition-quality claim.
subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','lavfi','-i','color=c=gray:s=360x640:r=30:d=8','-f','lavfi','-i',r'aevalsrc=0.001*sin(2*PI*80*t)+if(between(t\,1\,2)+between(t\,4\,5)\,0.2*sin(2*PI*440*t)\,0):s=44100:d=8','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest','-metadata','comment=SYNTHETIC SIGNAL/GAP FIXTURE; NOT SPEECH',str(DEST/'pause.mp4')],check=True)
