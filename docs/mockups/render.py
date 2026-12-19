"""Renders every mockup to PNG at its real size with headless Chrome."""
import subprocess
from pathlib import Path

from PIL import Image

import sys

from build import SCREENS
from themes_cde import THEME_SCREENS
from themes_d import D_SCREENS
from themes_d45 import D45_SCREENS

HERE = Path(__file__).parent.resolve()
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
(HERE / "screens").mkdir(exist_ok=True)

only = sys.argv[1:]
for slug, _, _, _, kind in SCREENS + THEME_SCREENS + D_SCREENS + D45_SCREENS:
    if only and not any(o in slug for o in only):
        continue
    w, h = (1920, 1080) if kind == "tv" else (390, 844)
    out = HERE / "screens" / f"{slug}.png"
    url = (HERE / f"{slug}.html").as_uri() + "#shot"
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
                    f"--window-size={max(w, 800)},{h + 200}", "--force-device-scale-factor=1",
                    "--virtual-time-budget=5000", f"--screenshot={out}", url],
                   check=True, capture_output=True, timeout=90)
    Image.open(out).crop((0, 0, w, h)).save(out)
    print(out.name)
