"""Download the pinned model and source videos into .cache/ and verify sha256.

Usage: python tools/fixtures/download.py [video-id ...]   (no ids = all)
A video without a sha256 in the manifest prints its hash so it can be recorded.
"""
from __future__ import annotations

import sys
import time
import urllib.request

from common import ROOT, USER_AGENT, VIDEOS_DIR, find_video, load_manifest, sha256_of, video_path


def fetch(url: str, dest, attempts: int = 5) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    for i in range(attempts):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=120) as r, dest.open("wb") as out:
                out.write(r.read())
            return
        except Exception as e:  # noqa: BLE001 - report and retry
            wait = 30 * 2**i
            print(f"  {url}: {e}; retry in {wait}s", file=sys.stderr)
            time.sleep(wait)
    raise SystemExit(f"BLOCKED: could not download {url}")


def ensure(url: str, dest, expected: str | None) -> None:
    if not dest.exists():
        print(f"download {url}")
        fetch(url, dest)
    got = sha256_of(dest)
    if expected and got != expected:
        raise SystemExit(f"sha256 mismatch for {dest}: {got} != {expected}")
    print(f"ok {dest.relative_to(ROOT)} sha256={got}")


def main(ids: list[str]) -> None:
    manifest = load_manifest()
    model = manifest["model"]
    ensure(model["url"], ROOT / model["file"], model["sha256"])
    entries = [find_video(manifest, i) for i in ids] if ids else manifest["videos"]
    VIDEOS_DIR.mkdir(parents=True, exist_ok=True)
    for entry in entries:
        ensure(entry["url"], video_path(entry), entry.get("sha256"))


if __name__ == "__main__":
    main(sys.argv[1:])
