"""Contact sheets for labelling by eye (R07: fault severity).

Usage:
  python tools/fixtures/contact_sheet.py <out-dir> [--plan plan.json --clips DIR] [--slit] <video-id> ...

For each id, samples up to 24 frames of the labelled window and writes
<out-dir>/<id>.jpg, a grid of
small frames with the fixture time (ms) on each. Frames come from the cached
source video (download.py first), or with --plan from the cut clips of the
device-replay cache (tools/device/replay.ts plan: the clip starts at the
label window, `offsetMs` maps clip time back to fixture time). The head is pixelated using
the clip's fixture landmarks (CLAUDE.md rule 4), so a sheet shows the body
line, not a face. Sheets are for the labeller only: never commit them.

--slit (R10, QC-R09 mục 8) writes a slit-scan instead, for counting cycles
by eye: one pixel column per frame through the hips (squat) or the shoulders
(push-up), at the median position of that joint over the window (the fixture
landmarks only place the column), SLIT_PX_PER_S px per second, a tick and
the fixture time every second, SLIT_ROW_S seconds per row. Heads are
pixelated in every frame before the column is taken.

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
# Slit-scan (R10): at least 60 px per second (QC-R09), rows of 10 s.
SLIT_PX_PER_S = 60
SLIT_ROW_S = 10
SLIT_H = 360
SLIT_JOINTS = {"squat": (23, 24), "pushup": (11, 12)}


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


def head_box_any(frame: dict, w: int, h: int) -> tuple[int, int, int] | None:
    """head_box, or without a visible nose a box past the shoulders on the
    hip-to-shoulder line (a slit-scan must never show an unblurred face)."""
    box = head_box(frame, w, h)
    if box:
        return box
    lm = frame["lm"]
    ls, rs, lh, rh = lm[11], lm[12], lm[23], lm[24]
    if min(ls["v"], rs["v"], lh["v"], rh["v"]) < 0.1:
        return None
    sx, sy = (ls["x"] + rs["x"]) / 2 * w, (ls["y"] + rs["y"]) / 2 * h
    hx, hy = (lh["x"] + rh["x"]) / 2 * w, (lh["y"] + rh["y"]) / 2 * h
    torso = math.hypot(sx - hx, sy - hy) or 0.25 * h
    cx, cy = sx + 0.45 * (sx - hx), sy + 0.45 * (sy - hy)
    return int(cx), int(cy), int(0.6 * torso)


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


def slit_column_x(frames: list[dict], joints: tuple[int, int], t0: float, t1: float) -> float:
    """Median normalised x of the joint pair over the window."""
    xs = []
    for f in frames:
        if t0 <= f["t"] <= t1:
            a, b = f["lm"][joints[0]], f["lm"][joints[1]]
            if min(a["v"], b["v"]) >= 0.5:
                xs.append((a["x"] + b["x"]) / 2)
    if not xs:
        raise SystemExit("no visible joint to place the slit")
    xs.sort()
    return xs[len(xs) // 2]


def slit_scan(entry: dict, out: pathlib.Path, cut: dict | None = None) -> None:
    joints = SLIT_JOINTS.get(entry["exercise"])
    if joints is None:
        raise SystemExit(f"{entry['id']}: slit-scan only for {sorted(SLIT_JOINTS)}")
    frames, labels = load_fixture(entry)
    window = (labels or {}).get("window") or {}
    t0 = float(window.get("fromMs", frames[0]["t"]))
    t1 = float(window.get("toMs", frames[-1]["t"]))
    if cut:
        trim_start = -float(cut["offsetMs"])
        cap = cv2.VideoCapture(str(cut["path"]))
    else:
        trim_start = (entry.get("trim") or [0])[0] * 1000.0
        cap = cv2.VideoCapture(str(video_path(entry)))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    px = max(1, math.ceil(SLIT_PX_PER_S / fps))
    xn = slit_column_x(frames, joints, t0, t1)
    cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, trim_start + t0))
    cols: list[np.ndarray] = []
    times: list[float] = []
    while True:
        pos = cap.get(cv2.CAP_PROP_POS_MSEC) - trim_start
        ok, img = cap.read()
        if not ok or pos > t1:
            break
        if pos < t0:
            continue
        h, w = img.shape[:2]
        box = head_box_any(nearest(frames, pos), w, h)
        if box:
            pixelate(img, *box)
        x = min(w - px, max(0, int(xn * w) - px // 2))
        col = img[:, x : x + px]
        cols.append(cv2.resize(col, (px, SLIT_H), interpolation=cv2.INTER_AREA))
        times.append(pos)
    cap.release()
    if not cols:
        raise SystemExit(f"{entry['id']}: no frames read")
    strip = np.hstack(cols)
    # Ticks: a white line and the fixture time (s) at every whole second.
    band = np.zeros((24, strip.shape[1], 3), np.uint8)
    sec = math.ceil(t0 / 1000.0)
    for i, t in enumerate(times):
        if t >= sec * 1000.0:
            x = i * px
            strip[:, x : x + 1] = (255, 255, 255)
            cv2.putText(band, f"{sec}", (x + 2, 17), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 255), 1)
            sec += 1
    strip = np.vstack([band, strip])
    row_w = int(SLIT_ROW_S * fps) * px
    rows = []
    for x in range(0, strip.shape[1], row_w):
        row = strip[:, x : x + row_w]
        if row.shape[1] < row_w:
            row = np.hstack([row, np.zeros((row.shape[0], row_w - row.shape[1], 3), np.uint8)])
        rows.append(row)
    out.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 85])
    print(f"wrote {out} ({len(cols)} frames, {px} px/frame, {px * fps:.0f} px/s, column x={xn:.3f})")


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
    slit = False
    if rest and rest[0] == "--slit":
        slit = True
        rest = rest[1:]
    manifest = load_manifest()
    for vid in rest:
        entry = find_video(manifest, vid)
        if entry.get("split") != "dev" or entry.get("excluded"):
            raise SystemExit(f"{vid}: only non-excluded dev clips (holdout stays sealed)")
        if cuts and vid not in cuts:
            raise SystemExit(f"{vid}: not in the replay plan")
        if slit:
            slit_scan(entry, out_dir / f"{vid}.slit.jpg", cuts.get(vid))
        else:
            sheet(entry, out_dir / f"{vid}.jpg", cuts.get(vid))


if __name__ == "__main__":
    main(sys.argv[1:])
