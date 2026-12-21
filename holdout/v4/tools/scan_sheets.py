"""Whole-video scan sheets for picking plank holds (PM only, holdout v4).

Usage (cwd tools/fixtures, after download.py + extract.py of the scan entries):
  python ../../holdout/v4/tools/scan_sheets.py <out-dir> <video-id> ...

For each id writes <out-dir>/<id>-NN.jpg: frames every STEP_S seconds of the whole
entry (30 per sheet, time in ms on each). Heads are pixelated with the fixture
landmarks (contact_sheet.head_box_any) and every face an OpenCV Haar cascade finds
is pixelated too, since a scan may show other people. Also writes <id>.diff.csv:
mean absolute grey-level difference between consecutive frames (shot cuts).
Images are for the PM only: encrypted on the runner, never committed.
"""
from __future__ import annotations

import pathlib
import sys

import cv2
import numpy as np

sys.path.insert(0, str(pathlib.Path.cwd()))
import contact_sheet as cs  # noqa: E402
from common import find_video, load_manifest, video_path  # noqa: E402

STEP_S = 1.0
PER_SHEET = 30
COLS = 6
TILE_W = 320


def faces(img: np.ndarray, cascade) -> list[tuple[int, int, int]]:
    if cascade is None:
        return []
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    out = []
    for (x, y, w, h) in cascade.detectMultiScale(g, 1.1, 3, minSize=(16, 16)):
        out.append((int(x + w / 2), int(y + h / 2), int(0.75 * max(w, h))))
    return out


def main(argv: list[str]) -> None:
    out_dir = pathlib.Path(argv[0])
    out_dir.mkdir(parents=True, exist_ok=True)
    try:
        cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
        prof = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_profileface.xml")
    except Exception:  # noqa: BLE001
        cascade = prof = None
    manifest = load_manifest()
    for vid in argv[1:]:
        entry = find_video(manifest, vid)
        frames, _ = cs.load_fixture(entry)
        trim0 = (entry.get("trim") or [0])[0] * 1000.0
        cap = cv2.VideoCapture(str(video_path(entry)))
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        trim1 = (entry.get("trim") or [0, None])[1]
        end_ms = None if trim1 is None else trim1 * 1000.0 - trim0
        if trim0 > 0:
            cap.set(cv2.CAP_PROP_POS_MSEC, trim0)
        prev = None
        diffs = []
        tiles = []
        next_t = 0.0
        while True:
            pos = cap.get(cv2.CAP_PROP_POS_MSEC) - trim0
            ok, img = cap.read()
            if not ok or (end_ms is not None and pos > end_ms):
                break
            if pos < 0:
                continue
            small = cv2.cvtColor(cv2.resize(img, (160, 90)), cv2.COLOR_BGR2GRAY).astype(np.float32)
            if prev is not None:
                diffs.append((pos, float(np.mean(np.abs(small - prev)))))
            prev = small
            if pos + 0.5 * 1000.0 / fps >= next_t:
                h, w = img.shape[:2]
                box = cs.head_box_any(cs.nearest(frames, pos), w, h) if frames else None
                if box:
                    cs.pixelate(img, *box)
                for c in (cascade, prof):
                    for fb in faces(img, c):
                        cs.pixelate(img, *fb)
                tile = cv2.resize(img, (TILE_W, int(TILE_W * h / w)))
                cv2.putText(tile, f"{int(pos)} ms", (5, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 255), 2)
                tiles.append(tile)
                next_t += STEP_S * 1000.0
        cap.release()
        th = tiles[0].shape[0]
        for k in range(0, len(tiles), PER_SHEET):
            chunk = tiles[k:k + PER_SHEET]
            while len(chunk) % COLS:
                chunk.append(np.zeros((th, TILE_W, 3), np.uint8))
            rows = [np.hstack(chunk[i:i + COLS]) for i in range(0, len(chunk), COLS)]
            cv2.imwrite(str(out_dir / f"{vid}-{k // PER_SHEET:02d}.jpg"), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 70])
        with (out_dir / f"{vid}.diff.csv").open("w") as f:
            f.write("t_ms,diff\n")
            for t, d in diffs:
                f.write(f"{t:.0f},{d:.2f}\n")
        print(f"scan {vid}: {len(tiles)} tiles, {len(diffs)} diffs, fps {fps:.2f}")


if __name__ == "__main__":
    main(sys.argv[1:])
