"""Contact sheets for labelling by eye (R07: fault severity).

Usage:
  python tools/fixtures/contact_sheet.py <out-dir> [--plan plan.json --clips DIR] <video-id> ...

For each id, samples up to 24 frames of the labelled window and writes
<out-dir>/<id>.jpg, a grid of
small frames with the fixture time (ms) on each. Frames come from the cached
source video (download.py first), or with --plan from the cut clips of the
device-replay cache (tools/device/replay.ts plan: the clip starts at the
label window, `offsetMs` maps clip time back to fixture time). The head is pixelated using
the clip's fixture landmarks (CLAUDE.md rule 4), so a sheet shows the body
line, not a face. Sheets are for the labeller only: never commit them.

Only dev clips are accepted (the holdout stays sealed, QC-R05).
"""
from __future__ import annotations

import json
import math
import pathlib
import sys

import cv2
import numpy as np

from common import FIXTURES_DIR, find_video, load_manifest, video_path

MAX_FRAMES = 24
COLS = 4
TILE_W = 360


def load_fixture(entry: dict) -> tuple[list[dict], dict | None]:
    base = FIXTURES_DIR / entry["exercise"] / entry["id"]
    doc = json.loads(base.with_suffix(".landmarks.json").read_text())
    labels_path = pathlib.Path(str(base) + ".labels.json")
    labels = json.loads(labels_path.read_text()) if labels_path.exists() else None
    return doc["frames"], labels


def nearest(frames: list[dict], t: float) -> dict:
    return min(frames, key=lambda f: abs(f["t"] - t))


def head_box(frame: dict, w: int, h: int) -> tuple[int, int, int] | None:
    """Centre and radius (px) of the head, from the nose and the torso length."""
    lm = frame["lm"]
    nose, ls, rs, lh, rh = lm[0], lm[11], lm[12], lm[23], lm[24]
    if nose["v"] < 0.2:
        return None
    sx, sy = (ls["x"] + rs["x"]) / 2 * w, (ls["y"] + rs["y"]) / 2 * h
    hx, hy = (lh["x"] + rh["x"]) / 2 * w, (lh["y"] + rh["y"]) / 2 * h
    torso = math.hypot(sx - hx, sy - hy) or 0.25 * h
    return int(nose["x"] * w), int(nose["y"] * h), int(0.45 * torso)


def pixelate(img: np.ndarray, cx: int, cy: int, r: int) -> None:
    h, w = img.shape[:2]
    x0, x1 = max(0, cx - r), min(w, cx + r)
    y0, y1 = max(0, cy - r), min(h, cy + r)
    if x1 <= x0 or y1 <= y0:
        return
    roi = img[y0:y1, x0:x1]
    small = cv2.resize(roi, (4, 4), interpolation=cv2.INTER_AREA)
    img[y0:y1, x0:x1] = cv2.resize(small, (x1 - x0, y1 - y0), interpolation=cv2.INTER_NEAREST)


def sheet(entry: dict, out: pathlib.Path, cut: dict | None = None) -> None:
    frames, labels = load_fixture(entry)
    window = (labels or {}).get("window") or {}
    t0 = window.get("fromMs", frames[0]["t"])
    t1 = window.get("toMs", frames[-1]["t"])
    step = max(1000.0, (t1 - t0) / MAX_FRAMES)
    if cut:
        # Cut clip: clip time 0 = fixture time offsetMs.
        trim_start = -float(cut["offsetMs"])
        cap = cv2.VideoCapture(str(cut["path"]))
    else:
        trim_start = (entry.get("trim") or [0])[0] * 1000.0
        cap = cv2.VideoCapture(str(video_path(entry)))
    tiles = []
    t = float(t0)
    while t <= t1 and len(tiles) < MAX_FRAMES:
        cap.set(cv2.CAP_PROP_POS_MSEC, trim_start + t)
        ok, img = cap.read()
        if not ok:
            break
        h, w = img.shape[:2]
        box = head_box(nearest(frames, t), w, h)
        if box:
            pixelate(img, *box)
        tile = cv2.resize(img, (TILE_W, int(TILE_W * h / w)))
        cv2.putText(tile, f"{int(t)} ms", (6, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 255), 2)
        tiles.append(tile)
        t += step
    cap.release()
    if not tiles:
        raise SystemExit(f"{entry['id']}: no frames read")
    th = tiles[0].shape[0]
    while len(tiles) % COLS:
        tiles.append(np.zeros((th, TILE_W, 3), np.uint8))
    rows = [np.hstack(tiles[i : i + COLS]) for i in range(0, len(tiles), COLS)]
    out.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 80])
    print(f"wrote {out} ({len(tiles)} tiles)")


def main(argv: list[str]) -> None:
    if len(argv) < 2:
        raise SystemExit(__doc__)
    out_dir = pathlib.Path(argv[0])
    rest = argv[1:]
    cuts: dict[str, dict] = {}
    if rest and rest[0] == "--plan":
        plan = json.loads(pathlib.Path(rest[1]).read_text())
        assert rest[2] == "--clips", "--plan needs --clips DIR"
        clips_dir = pathlib.Path(rest[3])
        for p in plan:
            cuts.setdefault(p["clipId"], {"path": clips_dir / p["file"], "offsetMs": p["offsetMs"]})
        rest = rest[4:]
    manifest = load_manifest()
    for vid in rest:
        entry = find_video(manifest, vid)
        if entry.get("split") != "dev" or entry.get("excluded"):
            raise SystemExit(f"{vid}: only non-excluded dev clips (holdout stays sealed)")
        if cuts and vid not in cuts:
            raise SystemExit(f"{vid}: not in the replay plan")
        sheet(entry, out_dir / f"{vid}.jpg", cuts.get(vid))


if __name__ == "__main__":
    main(sys.argv[1:])
