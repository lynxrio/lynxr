#!/usr/bin/env python3
"""Render the link preview (the picture apps show when someone shares a lynxr.io link) from card.html, 1200x630.

Needs Google Chrome or Chromium; set CHROME to its path if it is not found.
Apps cache a preview by its URL, so when the picture changes, give it a new file name and update the pages.

    python3 tools/link_preview/render.py
"""
import os
import shutil
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT = ROOT / "og-v7.png"
MAC = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def main():
    chrome = os.environ.get("CHROME") or next(
        (c for c in (MAC, shutil.which("google-chrome"), shutil.which("chromium")) if c and Path(c).exists()), None)
    if not chrome:
        raise SystemExit("Chrome not found: set CHROME to its path")
    subprocess.run([chrome, "--headless", "--no-sandbox", "--hide-scrollbars", "--force-device-scale-factor=1",
                    "--window-size=1200,630", "--virtual-time-budget=3000", f"--screenshot={OUT}",
                    (HERE / "card.html").as_uri()], check=True, capture_output=True)
    print("wrote", OUT)


if __name__ == "__main__":
    main()
