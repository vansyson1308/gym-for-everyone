"""Knee demo clips (R16, ADR-0025): DVIDS page -> mp4 -> MediaPipe landmarks.

Runs on a GitHub runner (.github/workflows/knee-demo.yml); the builder's
sandbox cannot reach dvidshub.net.

Usage:
  python tools/fixtures/knee_demo.py <out-dir> [--spacing 30] [clip-id ...]

For each clip: reads the DVIDS page, takes the CloudFront mp4 URL of the
clip's DOD file from the HTML, downloads it (network requests spaced by
--spacing seconds, CLAUDE.md rule 3), prints the URL and sha256 (checked
against tools/fixtures/manifest.yaml when the clip is registered there),
extracts landmarks with extract.py's conventions (VIDEO mode, one person,
detailed face points zeroed, 4 decimals, no image) into
<out-dir>/<exercise>/<id>.landmarks.json, prints that file as gzip + base64
between `BEGIN LANDMARKS <id>` and `END LANDMARKS <id>`, and deletes the
video. Videos and images are never written to the repository.
"""
from __future__ import annotations

import base64
import gzip
import json
import pathlib
import re
import sys
import time
import urllib.request

from common import ROOT, USER_AGENT, load_manifest, sha256_of
from download import ensure, fetch
from extract import extract_frames, fixture_doc

AUTHOR = "Capt. Matthew Holfinger, U.S. Marine Corps Training and Education Command"
LICENSE = "Public domain (U.S. Government work, PD-USGov)"

# Builder's table (R16 prompt). The manifest entry, once registered, wins.
CLIPS = [
    {
        "id": "single-leg-squat-dvids-548723",
        "license_page": "https://www.dvidshub.net/video/548723/dumbbell-single-leg-squat",
        "dod": "DOD_104811545",
        "exercise": "single-leg-squat",
        "view": "front",
    },
    {
        "id": "step-down-dvids-551038",
        "license_page": "https://www.dvidshub.net/video/551038/dumbbell-single-leg-step-down",
        "dod": "DOD_104836141",
        "exercise": "step-down",
        "view": "side",
    },
]

_last = 0.0


def wait(spacing: float) -> None:
    global _last
    left = spacing - (time.monotonic() - _last)
    if _last and left > 0:
        print(f"  waiting {left:.0f} s (spacing)", flush=True)
        time.sleep(left)
    _last = time.monotonic()


def get_text(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read().decode("utf-8", "replace")


def mp4_url(html: str, dod: str) -> str:
    """CloudFront URL of the clip's own mp4 in the page HTML.

    Prefers the plain `<dod>/<dod>.mp4` (the pattern of the DVIDS entries
    already in the manifest), else the variant with the most pixels.
    """
    found = sorted(set(re.findall(rf"https://[a-z0-9.]+\.cloudfront\.net/video/\d+/{dod}/{dod}[^\"'\s<>]*\.mp4", html)))
    if not found:
        raise SystemExit(f"BLOCKED: no mp4 of {dod} in the page")
    plain = [u for u in found if u.endswith(f"/{dod}.mp4")]
    if plain:
        return plain[0]

    def pixels(u: str) -> int:
        m = re.search(r"-(\d+)x(\d+)", u)
        return int(m.group(1)) * int(m.group(2)) if m else 0

    return max(found, key=pixels)


def print_b64(clip_id: str, data: bytes) -> None:
    b64 = base64.b64encode(gzip.compress(data, mtime=0)).decode("ascii")
    print(f"BEGIN LANDMARKS {clip_id} gzip+base64 ({len(data)} bytes json)", flush=True)
    for i in range(0, len(b64), 76):
        print(b64[i : i + 76])
    print(f"END LANDMARKS {clip_id}", flush=True)


def main(argv: list[str]) -> None:
    spacing = 30.0
    if "--spacing" in argv:
        i = argv.index("--spacing")
        spacing = max(30.0, float(argv[i + 1]))
        argv = argv[:i] + argv[i + 2 :]
    if not argv:
        raise SystemExit(__doc__)
    out_dir = pathlib.Path(argv[0])
    only = set(argv[1:])
    manifest = load_manifest()
    model = manifest["model"]
    model_path = ROOT / model["file"]
    ensure(model["url"], model_path, model["sha256"])
    registered = {v["id"]: v for v in manifest.get("videos") or []}
    work = ROOT / ".cache" / "knee-demo"
    work.mkdir(parents=True, exist_ok=True)
    for clip in CLIPS:
        if only and clip["id"] not in only:
            continue
        print(f"== {clip['id']}", flush=True)
        wait(spacing)
        html = get_text(clip["license_page"])
        if "public domain" not in html.lower():
            raise SystemExit(f"BLOCKED: {clip['license_page']} does not say PUBLIC DOMAIN")
        url = mp4_url(html, clip["dod"])
        print(f"page {clip['license_page']}\nmp4 {url}", flush=True)
        video = work / f"{clip['dod']}.mp4"
        wait(spacing)
        fetch(url, video)
        sha = sha256_of(video)
        print(f"sha256 {sha} size {video.stat().st_size}", flush=True)
        entry = registered.get(clip["id"]) or {
            "id": clip["id"],
            "url": url,
            "license_page": clip["license_page"],
            "license": LICENSE,
            "author": f"{AUTHOR} (DVIDS video {clip['license_page'].split('/')[4]})",
            "exercise": clip["exercise"],
            "view": clip["view"],
            "trim": None,
        }
        if entry.get("sha256") and entry["sha256"] != sha:
            raise SystemExit(f"sha256 mismatch for {clip['id']}: {sha} != {entry['sha256']}")
        frames, fps = extract_frames(video, model_path, entry.get("trim"))
        video.unlink()
        doc = fixture_doc(entry, frames, fps, sha, model)
        data = (json.dumps(doc, separators=(",", ":")) + "\n").encode("utf-8")
        out = out_dir / entry["exercise"] / f"{entry['id']}.landmarks.json"
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_bytes(data)
        seen = sum(1 for fr in frames if fr["lm"][11]["v"] > 0)
        print(f"wrote {out}: {len(frames)} frames at {fps:.3f} fps, person in {seen}, {len(data)} bytes", flush=True)
        print_b64(entry["id"], data)
    for leftover in work.glob("*.mp4*"):
        leftover.unlink()


if __name__ == "__main__":
    sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
    main(sys.argv[1:])
