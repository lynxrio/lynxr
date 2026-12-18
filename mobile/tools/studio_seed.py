"""Seed one explicitly synthetic script and copy artificial media to a local simulator."""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend/tests"))
from bootstrap_local import sql

uid = sql("select id from auth.users where email='ios-local@example.invalid'")
if not uid:
    raise SystemExit("Run seed_local.py on the isolated local stack first.")
result = {
    "title": "Synthetic Studio Demo — not AI generation",
    "adaptation": {
        "hook": "This is an artificial studio test.",
        "delivery": "spoken",
        "beats": [
            {
                "t": "0-3s",
                "say": "This is an artificial studio test.",
                "do": "Hold the camera upright.",
                "show": "LOCAL TEST",
            },
            {
                "t": "3-6s",
                "say": "Record or retake this demonstration.",
                "do": "Show a simple movement.",
                "show": "",
            },
            {
                "t": "6-9s",
                "say": "Review your finished edit.",
                "do": "Pause, then finish.",
                "show": "Review",
            },
        ],
        "cta": "Review your finished edit.",
        "caption": "SYNTHETIC SCRIPT; NOT A REAL GENERATION RESULT",
    },
}
payload = json.dumps(result).replace("'", "''")
sql(
    f"insert into public.lynxr_mobile_jobs(id,creator_id,source_url,status,result) values('11000000-0000-4000-8000-000000000011','{uid}','https://www.instagram.com/reel/StudioSynthetic/','done','{payload}') on conflict(id) do update set result=excluded.result"
)
if len(sys.argv) > 1:
    env = {**os.environ, "DEVELOPER_DIR": "/Applications/Xcode.app/Contents/Developer"}
    container = subprocess.check_output(
        [
            "xcrun",
            "simctl",
            "get_app_container",
            sys.argv[1],
            "io.lynxr.mobile",
            "data",
        ],
        env=env,
        text=True,
    ).strip()
    dest = Path(container) / "Library/Caches/StudioSynthetic"
    dest.mkdir(parents=True, exist_ok=True)
    for color in ["red", "green", "blue"]:
        shutil.copyfile(
            ROOT / f".build/studio-fixtures/{color}.mp4", dest / f"{color}.mp4"
        )
print(
    "Explicit synthetic studio script and optional simulator media ready. No inference or allowance charge."
)
