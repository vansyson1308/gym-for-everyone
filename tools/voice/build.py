"""Build the coach voice pack with VieNeu-TTS (R13 MS-12, ADR-0015).

Reads the clip list from `yarn voice:clips` (tools/voice/clips.ts), speaks
each clip with VieNeu-TTS v3 Turbo, keeps the best of up to three takes,
trims silence, normalises loudness, encodes MP3 and writes `manifest.json`
with a sha256 per file. Clips whose text hash and file are unchanged are
kept as they are (incremental).

    python tools/voice/build.py --clips .cache/voice/clips.json \
        --out apps/web-demo/public/voice

Needs: `pip install -r tools/voice/requirements.txt`, ffmpeg with libmp3lame.
The choice of take (closest length to an expected one from the syllable
count) follows the idea of scripts/tts.py in vansyson1308/srt-whiteboard-
animation (MIT); the code here is written for this project.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf

FORMAT = "mp3"
BITRATE = "48k"
RATE = 24000
LOUDNESS = "loudnorm=I=-16:TP=-1.5:LRA=11"
# Leading/trailing silence below -45 dBFS is cut (keeps 20 ms / 60 ms).
TRIM = (
    "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,"
    "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse"
)
FADE = "afade=t=in:d=0.005,areverse,afade=t=in:d=0.005,areverse"


def syllables(text: str) -> int:
    return max(1, len(re.findall(r"[^\W\d_]+", text, flags=re.UNICODE)))


def expected_s(text: str) -> float:
    """A calm coach: about 4.5 syllables a second, plus a short pause per
    sentence mark."""
    pauses = len(re.findall(r"[.,!?]", text))
    return syllables(text) / 4.5 + 0.15 * pauses


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def ffmpeg(args: list[str]) -> None:
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


def probe_ms(path: Path) -> int:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        check=True, capture_output=True, text=True,
    ).stdout.strip()
    return round(float(out) * 1000)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--clips", default=".cache/voice/clips.json")
    ap.add_argument("--out", default="apps/web-demo/public/voice")
    ap.add_argument("--work", default=".cache/voice/work")
    ap.add_argument("--voice", default="Hải Đăng")
    ap.add_argument("--takes", type=int, default=3)
    ap.add_argument("--version", default="1")
    ap.add_argument("--seed", type=int, default=13)
    args = ap.parse_args()

    clips = json.loads(Path(args.clips).read_text(encoding="utf-8"))
    out = Path(args.out)
    work = Path(args.work)
    out.mkdir(parents=True, exist_ok=True)
    work.mkdir(parents=True, exist_ok=True)
    man_path = out / "manifest.json"
    old = json.loads(man_path.read_text(encoding="utf-8")) if man_path.exists() else {"clips": {}}

    from vieneu import Vieneu  # imported late: --help works without it

    tts = None
    report = []
    manifest = {
        "version": args.version,
        "voice": f"VieNeu-TTS v3 Turbo · {args.voice}",
        "format": FORMAT,
        "clips": {},
    }
    wanted = {f"{c['id']}.{FORMAT}" for c in clips}
    for c in clips:
        cid, tts_text, h = c["id"], c["tts"], c["hash"]
        name = f"{cid}.{FORMAT}"
        dst = out / name
        prev = old["clips"].get(cid)
        if prev and prev.get("hash") == h and dst.exists() and sha256(dst) == prev["sha256"]:
            manifest["clips"][cid] = prev
            report.append({"id": cid, "kept": True})
            continue
        if tts is None:
            tts = Vieneu()
            names = [v for _, v in tts.list_preset_voices()]
            if args.voice not in names:
                print(f"voice {args.voice!r} not found; presets: {names}", file=sys.stderr)
                return 2
        want = expected_s(tts_text)
        takes = []
        for k in range(args.takes):
            np.random.seed(args.seed + k)
            t0 = time.time()
            wav = tts.infer(tts_text, voice=args.voice)
            raw = work / f"{cid}.take{k}.wav"
            sf.write(raw, wav, tts.sample_rate)
            dur = len(wav) / tts.sample_rate
            takes.append((abs(dur - want), dur, raw, time.time() - t0))
        # Best take: closest to the expected length; a take over 2.5× it is
        # a failed read (repetition, trailing noise) and is never kept.
        ok = [t for t in takes if t[1] <= 2.5 * want + 0.6] or takes
        best = min(ok, key=lambda t: t[0])
        ffmpeg([
            "-i", str(best[2]), "-af", f"{TRIM},{LOUDNESS},aresample={RATE},{FADE}",
            "-ac", "1", "-ar", str(RATE), "-c:a", "libmp3lame", "-b:a", BITRATE, str(dst),
        ])
        manifest["clips"][cid] = {
            "file": name,
            "sha256": sha256(dst),
            "ms": probe_ms(dst),
            "text": c["text"],
            "hash": h,
        }
        report.append({
            "id": cid,
            "kept": False,
            "takes": [round(t[1], 2) for t in takes],
            "rejected": len(takes) - len(ok),
            "expectedS": round(want, 2),
            "chosenS": round(best[1], 2),
            "ms": manifest["clips"][cid]["ms"],
            "genS": round(sum(t[3] for t in takes), 1),
        })
        print(json.dumps(report[-1], ensure_ascii=False), flush=True)
    for f in out.glob(f"*.{FORMAT}"):
        if f.name not in wanted:
            f.unlink()  # orphan clip: its line is gone
    man_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    total = sum((out / v["file"]).stat().st_size for v in manifest["clips"].values())
    summary = {
        "clips": len(manifest["clips"]),
        "bytes": total,
        "seconds": round(sum(v["ms"] for v in manifest["clips"].values()) / 1000, 1),
        "rejectedTakes": sum(r.get("rejected", 0) for r in report),
    }
    (work / "report.json").write_text(json.dumps({"summary": summary, "clips": report}, ensure_ascii=False, indent=1))
    print(json.dumps(summary))
    return 0


if __name__ == "__main__":
    sys.exit(main())
