"""Extract MediaPipe pose landmarks from a downloaded source video.

Usage:
  python tools/fixtures/extract.py <video-id> [--preview SECONDS]

Writes fixtures/<exercise>/<id>.landmarks.json:
  { "meta": {...source, extractor...}, "frames": [PoseFrame, ...] }
Frames follow the PoseFrame contract of @gfe/core (33 landmarks, src
"mediapipe"). Detailed face points (eyes, ears, mouth) are zeroed; no image
is stored. Frames without a detected person get 33 unseen landmarks (v = 0).

--preview writes JPEG frames every SECONDS into .cache/preview/<id>/ for
manual labelling (gitignored; delete after labelling, never commit).
"""
from __future__ import annotations

import argparse
import json
import math

import cv2
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision

from common import (
    DETAILED_FACE_LANDMARKS,
    FIXTURES_DIR,
    ROOT,
    find_video,
    load_manifest,
    sha256_of,
    video_path,
)

LANDMARK_COUNT = 33
UNSEEN = {"x": 0, "y": 0, "v": 0}


def r4(x: float) -> float:
    return round(float(x), 4)


def to_landmarks(pose) -> list[dict]:
    out = []
    for i in range(LANDMARK_COUNT):
        if i in DETAILED_FACE_LANDMARKS:
            out.append(dict(UNSEEN))
            continue
        p = pose[i]
        v = p.visibility if p.visibility is not None else 0.0
        if not all(math.isfinite(c) for c in (p.x, p.y, p.z, v)):
            out.append(dict(UNSEEN))
            continue
        out.append({"x": r4(p.x), "y": r4(p.y), "z": r4(p.z), "v": r4(min(1.0, max(0.0, v)))})
    return out


def extract_frames(
    src, model_path, trim=None, preview: float = 0.0, preview_dir=None, crop=None
) -> tuple[list[dict], float]:
    """MediaPipe Pose Landmarker (VIDEO mode, one person) over the trimmed video.

    `crop` = [width, height, x, y] in pixels of the source: the part of the
    picture that shows the person meant, when others are in it. It is doubled
    in size, because such a part is small.

    Returns PoseFrames (time relative to the trim start, detailed face points
    zeroed, values rounded to 4 decimals, no image) and the video's fps.
    """
    cap = cv2.VideoCapture(str(src))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    trim = trim or [0, None]
    start_ms = int(trim[0] * 1000)
    end_ms = None if trim[1] is None else int(trim[1] * 1000)

    options = vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model_path)),
        running_mode=vision.RunningMode.VIDEO,
        num_poses=1,
    )
    next_preview = 0.0
    frames = []
    with vision.PoseLandmarker.create_from_options(options) as landmarker:
        # Seek straight to the trim start (long session videos); timestamps stay
        # relative to the source so trims in the manifest keep their meaning.
        index = int(start_ms * fps / 1000.0)
        if index > 0:
            cap.set(cv2.CAP_PROP_POS_FRAMES, index)
        while True:
            ok, bgr = cap.read()
            if not ok:
                break
            ts = int(round(index * 1000.0 / fps))
            index += 1
            if end_ms is not None and ts > end_ms:
                break
            if ts < start_ms:
                continue
            if crop:
                w, h, x, y = crop
                bgr = cv2.resize(bgr[y : y + h, x : x + w], (2 * w, 2 * h), interpolation=cv2.INTER_LANCZOS4)
            height, width = bgr.shape[:2]
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            result = landmarker.detect_for_video(image, ts)
            lm = to_landmarks(result.pose_landmarks[0]) if result.pose_landmarks else [
                dict(UNSEEN) for _ in range(LANDMARK_COUNT)
            ]
            t = ts - start_ms
            frames.append(
                {"t": t, "lm": lm, "src": "mediapipe", "width": width, "height": height, "mirrored": False}
            )
            if preview > 0 and preview_dir is not None and t / 1000.0 >= next_preview:
                preview_dir.mkdir(parents=True, exist_ok=True)
                small = cv2.resize(bgr, (320, int(320 * height / width)))
                cv2.putText(small, f"{t} ms", (6, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 255, 255), 2)
                cv2.imwrite(str(preview_dir / f"{t:07d}.jpg"), small)
                next_preview += preview
    cap.release()
    return frames, fps


def fixture_doc(entry: dict, frames: list[dict], fps: float, video_sha: str, model: dict) -> dict:
    """The landmarks document of fixtures/<exercise>/<id>.landmarks.json."""
    return {
        "meta": {
            "id": entry["id"],
            "exercise": entry["exercise"],
            "view": entry.get("view"),
            "synthetic": False,
            "source": {
                "url": entry["url"],
                "licensePage": entry.get("license_page"),
                "license": entry["license"],
                "author": entry["author"],
                "sha256": video_sha,
                "trim": entry.get("trim"),
                **({"crop": entry["crop"]} if entry.get("crop") else {}),
            },
            "extractor": {
                "tool": "mediapipe",
                "version": mp.__version__,
                "model": model["url"].rsplit("/", 1)[-1],
                "modelSha256": model["sha256"],
            },
            "fps": round(fps, 3),
        },
        "frames": frames,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("video_id")
    ap.add_argument("--preview", type=float, default=0.0)
    args = ap.parse_args()

    manifest = load_manifest()
    entry = find_video(manifest, args.video_id)
    model = manifest["model"]
    model_path = ROOT / model["file"]
    if sha256_of(model_path) != model["sha256"]:
        raise SystemExit("model sha256 mismatch: run download.py")
    src = video_path(entry)
    if not src.exists():
        raise SystemExit(f"missing {src}: run download.py {entry['id']}")
    video_sha = sha256_of(src)
    if entry.get("sha256") and entry["sha256"] != video_sha:
        raise SystemExit("video sha256 mismatch")

    frames, fps = extract_frames(
        src, model_path, entry.get("trim"), args.preview, ROOT / ".cache" / "preview" / entry["id"], entry.get("crop")
    )
    doc = fixture_doc(entry, frames, fps, video_sha, model)
    out = FIXTURES_DIR / entry["exercise"] / f"{entry['id']}.landmarks.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", encoding="utf-8") as f:
        json.dump(doc, f, separators=(",", ":"))
        f.write("\n")
    seen = sum(1 for fr in frames if fr["lm"][11]["v"] > 0)
    print(f"wrote {out.relative_to(ROOT)}: {len(frames)} frames, person in {seen}, {out.stat().st_size} bytes")


if __name__ == "__main__":
    main()
