"""Download the pinned model and source videos into .cache/ and verify sha256.

Usage: python tools/fixtures/download.py [--spacing S] [video-id ...]   (no ids = all)
A video without a sha256 in the manifest prints its hash so it can be recorded.
Consecutive network downloads are spaced by --spacing seconds (default 30,
CLAUDE.md rule 3: no bulk downloading).
"""
from __future__ import annotations

import shutil
import sys
import time
import urllib.request

from common import ROOT, USER_AGENT, VIDEOS_DIR, find_video, load_manifest, sha256_of, video_path


def fetch(url: str, dest, attempts: int = 5) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    for i in range(attempts):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            part = dest.with_name(dest.name + ".part")
            # Stream to disk: MM-Fit session videos are 1-2 GB.
            with urllib.request.urlopen(req, timeout=120) as r, part.open("wb") as out:
                shutil.copyfileobj(r, out, 1 << 20)
            part.replace(dest)
            return
        except Exception as e:  # noqa: BLE001 - report and retry
            wait = 30 * 2**i
            print(f"  {url}: {e}; retry in {wait}s", file=sys.stderr)
            time.sleep(wait)
    raise SystemExit(f"BLOCKED: could not download {url}")


_last_download = 0.0


def ensure(url: str, dest, expected: str | None, spacing: float = 0.0) -> None:
    global _last_download
    if not dest.exists():
        wait = spacing - (time.monotonic() - _last_download)
        if _last_download and wait > 0:
            time.sleep(wait)
        print(f"download {url}", flush=True)
        fetch(url, dest)
        _last_download = time.monotonic()
    got = sha256_of(dest)
    if expected and got != expected:
        raise SystemExit(f"sha256 mismatch for {dest}: {got} != {expected}")
    print(f"ok {dest.relative_to(ROOT)} sha256={got}")


def main(argv: list[str]) -> None:
    spacing = 30.0
    if "--spacing" in argv:
        i = argv.index("--spacing")
        spacing = float(argv[i + 1])
        argv = argv[:i] + argv[i + 2 :]
    ids = argv
    manifest = load_manifest()
    model = manifest["model"]
    ensure(model["url"], ROOT / model["file"], model["sha256"])
    # Without ids, skip entries marked `excluded` (kept in the manifest only as a
    # record of what was looked at and why it is not used).
    entries = (
        [find_video(manifest, i) for i in ids]
        if ids
        else [find_video(manifest, v["id"]) for v in manifest["videos"] if not v.get("excluded")]
    )
    VIDEOS_DIR.mkdir(parents=True, exist_ok=True)
    for entry in entries:
        ensure(entry["url"], video_path(entry), entry.get("sha256"), spacing)


if __name__ == "__main__":
    main(sys.argv[1:])
