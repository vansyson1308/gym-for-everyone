"""Shared helpers for the fixture pipeline (manifest, paths, hashing)."""
from __future__ import annotations

import hashlib
import pathlib
import sys

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[2]
MANIFEST = ROOT / "tools" / "fixtures" / "manifest.yaml"
VIDEOS_DIR = ROOT / ".cache" / "videos"
FIXTURES_DIR = ROOT / "fixtures"

# MediaPipe indices of detailed face points (eyes, ears, mouth). Must match
# DETAILED_FACE_LANDMARKS in packages/core/src/pose.ts (checked by a test).
DETAILED_FACE_LANDMARKS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

USER_AGENT = "gfe-fixtures/0.1 (offline research tool)"


def load_manifest() -> dict:
    with MANIFEST.open(encoding="utf-8") as f:
        return yaml.safe_load(f)


def find_video(manifest: dict, video_id: str) -> dict:
    for v in manifest.get("videos") or []:
        if v["id"] == video_id:
            return v
    sys.exit(f"unknown video id: {video_id}")


def video_path(entry: dict) -> pathlib.Path:
    """Cache path of an entry's source video.

    Pinned videos are cached by content hash, so several clips cut from one
    long session video (e.g. MM-Fit) share a single download.
    """
    ext = pathlib.PurePosixPath(entry["url"].split("?")[0]).suffix or ".mp4"
    name = entry["sha256"][:16] if entry.get("sha256") else entry["id"]
    return VIDEOS_DIR / f"{name}{ext}"


def sha256_of(path: pathlib.Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()
