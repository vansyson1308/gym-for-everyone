"""Flip-book strips for counting reps by eye (PM only, holdout v4).

Usage (cwd tools/fixtures, after download.py + extract.py):
  python ../../holdout/v4/tools/strip.py <out-dir> <video-id> ...

Writes <out-dir>/<id>.strip.jpg: the person's region (one fixed box for the whole
clip, from the fixture landmarks' 2nd-98th percentile extent; landmarks only place
the box and pixelate the head) sampled FPS times per second, TILE_H px tall, 10 s
per row, the clip time (s) above every whole second. Images are for the PM only.
"""
from __future__ import annotations

import pathlib
import sys

import cv2
import numpy as np

sys.path.insert(0, str(pathlib.Path.cwd()))
import contact_sheet as cs  # noqa: E402
from common import find_video, load_manifest, video_path  # noqa: E402

FPS = 4
TILE_H = 120
ROW_S = 10


def box(frames: list[dict]) -> tuple[float, float, float, float]:
    xs, ys = [], []
    for f in frames:
        for p in f["lm"]:
            if p["v"] >= 0.5:
                xs.append(p["x"]); ys.append(p["y"])
    x0, x1 = np.percentile(xs, [2, 98]); y0, y1 = np.percentile(ys, [2, 98])
    mx, my = 0.12 * (x1 - x0) + 0.03, 0.10 * (y1 - y0) + 0.03
    return max(0, x0 - mx), max(0, y0 - my), min(1, x1 + mx), min(1, y1 + my)


def main(argv: list[str]) -> None:
    out_dir = pathlib.Path(argv[0]); out_dir.mkdir(parents=True, exist_ok=True)
    manifest = load_manifest()
    for vid in argv[1:]:
        entry = find_video(manifest, vid)
        frames, _ = cs.load_fixture(entry)
        bx0, by0, bx1, by1 = box(frames)
        trim0 = (entry.get("trim") or [0])[0] * 1000.0
        cap = cv2.VideoCapture(str(video_path(entry)))
        tiles: list[tuple[float, np.ndarray]] = []
        t = 0.0
        end = frames[-1]["t"]
        tile_w = None
        while t <= end:
            cap.set(cv2.CAP_PROP_POS_MSEC, trim0 + t)
            ok, img = cap.read()
            if not ok:
                break
            h, w = img.shape[:2]
            hb = cs.head_box_any(cs.nearest(frames, t), w, h)
            if hb:
                cs.pixelate(img, *hb)
            crop = img[int(by0 * h):int(by1 * h), int(bx0 * w):int(bx1 * w)]
            if tile_w is None:
                tile_w = max(8, int(TILE_H * crop.shape[1] / max(1, crop.shape[0])))
            tiles.append((t, cv2.resize(crop, (tile_w, TILE_H))))
            t += 1000.0 / FPS
        cap.release()
        per_row = ROW_S * FPS
        rows = []
        for k in range(0, len(tiles), per_row):
            chunk = tiles[k:k + per_row]
            band = np.zeros((16, tile_w * per_row, 3), np.uint8)
            row = np.zeros((TILE_H, tile_w * per_row, 3), np.uint8)
            for i, (tt, im) in enumerate(chunk):
                row[:, i * tile_w:(i + 1) * tile_w] = im
                if i % FPS == 0:
                    row[:, i * tile_w:i * tile_w + 1] = (255, 255, 255)
                    cv2.putText(band, f"{tt / 1000:.0f}", (i * tile_w + 1, 13), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 255, 255), 1)
            rows.append(np.vstack([band, row]))
        cv2.imwrite(str(out_dir / f"{vid}.strip.jpg"), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 82])
        print(f"strip {vid}: {len(tiles)} tiles of {tile_w}x{TILE_H}")


if __name__ == "__main__":
    main(sys.argv[1:])
