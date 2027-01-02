"""Build the coach voice pack with VieNeu-TTS (R13 MS-12, ADR-0015).

Reads the clip list from `yarn voice:clips` (tools/voice/clips.ts), speaks
each clip with VieNeu-TTS v3 Turbo, keeps the best of up to three takes,
trims silence, normalises loudness, encodes MP3 and writes `manifest.json`
with a sha256 per file. Clips whose text hash and file are unchanged are
kept as they are (incremental).

    python tools/voice/build.py --clips .cache/voice/clips.json \
        --out apps/web-demo/public/voice

Needs: `pip install -r tools/voice/requirements.txt`, ffmpeg with libmp3lame.

With `--asr` (R14-web, MS-18) a recogniser listens first to the committed
pack (three ways of feeding a clip, match rate per way; tools/voice/asr.py),
then every line to (re)make gets up to `--max-takes` takes and keeps the
first whose transcript matches the sentence; a line with no matching take
keeps its closest take and is listed as still suspect.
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

sys.path.insert(0, str(Path(__file__).resolve().parent))
import asr as gate  # noqa: E402
from packvoice import pack_voice, voice_label  # noqa: E402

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
    # Minh Quân: the default of the 23 preset voices that the model card lists
    # under its commercial-use statement (R34). vieneu 3.8.7 renamed it: the
    # name is an alias of its preset "Hải Đăng", the same speaker embedding.
    ap.add_argument("--voice", default="Minh Quân")
    ap.add_argument("--takes", type=int, default=3)
    ap.add_argument("--version", default="1")
    ap.add_argument("--seed", type=int, default=13)
    ap.add_argument("--asr", action="store_true", help="listening gate (MS-18)")
    ap.add_argument("--asr-model", default="large-v3")
    ap.add_argument("--max-takes", type=int, default=6)
    ap.add_argument("--redo", default="", help="comma-separated clip ids to make again, or all")
    ap.add_argument("--rev", default="", help="label stored on clips made in this run")
    args = ap.parse_args()
    if args.asr:
        return main_asr(args)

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
        "voice": voice_label(args.voice),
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


def encode(src: Path, dst: Path) -> None:
    ffmpeg([
        "-i", str(src), "-af", f"{TRIM},{LOUDNESS},aresample={RATE},{FADE}",
        "-ac", "1", "-ar", str(RATE), "-c:a", "libmp3lame", "-b:a", BITRATE, str(dst),
    ])


class Listener:
    """The recogniser with the three ways of feeding a clip."""

    def __init__(self, model: str, work: Path):
        self.r = gate.Recogniser(model)
        self.work = work
        self.n = 0

    def _tmp(self, tag: str) -> Path:
        self.n += 1
        return self.work / f"asr.{self.n}.{tag}.wav"

    def hear(self, clip: Path, method: str, carriers: list[Path] | None = None) -> str:
        if method in ("pad", "repeat"):
            return self.r.text(gate.prepare(clip, method, self._tmp(method)))
        # carrier: the clip between known-good clips, words split by time.
        group = [*(carriers or [])[:1], clip, *(carriers or [])[1:2]]
        durs = [probe_ms(p) / 1000 for p in group]
        wav = gate.prepare_carrier(group, self._tmp("carrier"))
        parts = gate.split_words(self.r.words(wav), gate.carrier_spans(durs))
        return parts[group.index(clip)]

    def hear_carrier_all(self, clips: list[Path]) -> list[str]:
        durs = [probe_ms(p) / 1000 for p in clips]
        out: list[str] = [""] * len(clips)
        for g in gate.carrier_groups(durs):
            wav = gate.prepare_carrier([clips[i] for i in g], self._tmp("carrier"))
            parts = gate.split_words(self.r.words(wav), gate.carrier_spans([durs[i] for i in g]))
            for k, i in enumerate(g):
                out[i] = parts[k]
        return out


def main_asr(args) -> int:
    clips = json.loads(Path(args.clips).read_text(encoding="utf-8"))
    out = Path(args.out)
    work = Path(args.work)
    out.mkdir(parents=True, exist_ok=True)
    work.mkdir(parents=True, exist_ok=True)
    man_path = out / "manifest.json"
    old = json.loads(man_path.read_text(encoding="utf-8")) if man_path.exists() else {"clips": {}}
    ear = Listener(args.asr_model, work)

    # 1. The committed pack, heard three ways.
    have = [c for c in clips if c["id"] in old["clips"] and (out / old["clips"][c["id"]]["file"]).exists()
            and old["clips"][c["id"]].get("hash") == c["hash"]]
    files = [out / old["clips"][c["id"]]["file"] for c in have]
    audit: dict[str, dict[str, dict]] = {c["id"]: {} for c in have}
    t0 = time.time()
    for c, f in zip(have, files):
        for m in ("pad", "repeat"):
            audit[c["id"]][m] = vars(gate.judge(c["tts"], ear.hear(f, m), m))
    for c, heard in zip(have, ear.hear_carrier_all(files)):
        audit[c["id"]]["carrier"] = vars(gate.judge(c["tts"], heard, "carrier"))
    audit_s = round(time.time() - t0, 1)

    def rates(ids: list[str]) -> dict[str, float]:
        return {m: (sum(audit[i][m]["match"] for i in ids) / len(ids) if ids else 0.0) for m in gate.METHODS}

    ms_of = {c["id"]: old["clips"][c["id"]]["ms"] for c in have}
    short = [i for i in audit if ms_of[i] < 1000]
    longer = [i for i in audit if ms_of[i] >= 1000]
    table = {"all": rates(list(audit)), "short": rates(short), "long": rates(longer),
             "n": {"all": len(audit), "short": len(short), "long": len(longer)}}
    method = gate.pick_method(table["all"])
    print(json.dumps({"audit": table, "method": method, "seconds": audit_s}), flush=True)
    good = [out / old["clips"][i]["file"] for i in audit if audit[i][method]["match"]]
    good.sort(key=lambda p: -probe_ms(p))
    carriers = good[:2]

    # 2. Lines to make: new or changed text, misheard in the audit, asked for.
    redo = {x.strip() for x in args.redo.split(",") if x.strip()}
    if "all" in redo:
        redo = {c["id"] for c in clips}
    make = [c for c in clips if c["id"] not in audit or not audit[c["id"]][method]["match"] or c["id"] in redo]
    try:
        voice = pack_voice(old.get("voice"), args.voice, len(make) == len(clips))
    except ValueError as e:
        print(str(e), file=sys.stderr)
        return 2

    from vieneu import Vieneu  # imported late: --help works without it

    tts = Vieneu() if make else None
    manifest = {
        "version": args.version,
        "voice": voice,
        "format": FORMAT,
        "clips": {},
    }
    made = []
    for c in clips:
        cid = c["id"]
        if c not in make:
            e = dict(old["clips"][cid])
            a = audit[cid][method]
            e["asr"] = {"heard": a["text"], "match": a["match"], "method": method}
            manifest["clips"][cid] = e
            continue
        want = expected_s(c["tts"])
        tried = []
        chosen = None
        for k in range(args.max_takes):
            np.random.seed(args.seed + 100 + k)
            wav = tts.infer(c["tts"], voice=args.voice)
            raw = work / f"{cid}.take{k}.wav"
            sf.write(raw, wav, tts.sample_rate)
            dur = len(wav) / tts.sample_rate
            enc = work / f"{cid}.take{k}.{FORMAT}"
            encode(raw, enc)
            heard = gate.judge(c["tts"], ear.hear(enc, method, carriers), method)
            sane = dur <= 2.5 * want + 0.6
            tried.append({"take": k, "s": round(dur, 2), "heard": heard.text, "ser": heard.ser,
                          "match": heard.match and sane, "file": enc})
            if heard.match and sane:
                chosen = tried[-1]
                break
        if chosen is None:
            ok = [t for t in tried if t["s"] <= 2.5 * want + 0.6] or tried
            chosen = min(ok, key=lambda t: (t["ser"], abs(t["s"] - want)))
        dst = out / f"{cid}.{FORMAT}"
        dst.write_bytes(Path(chosen["file"]).read_bytes())
        manifest["clips"][cid] = {
            "file": dst.name,
            "sha256": sha256(dst),
            "ms": probe_ms(dst),
            "text": c["text"],
            "hash": c["hash"],
            "rev": args.rev or args.version,
            "asr": {"heard": chosen["heard"], "match": chosen["match"], "method": method},
        }
        made.append({
            "id": cid,
            "text": c["text"],
            "before": audit.get(cid, {}).get(method, {}).get("text"),
            "takes": len(tried),
            "match": chosen["match"],
            "heard": chosen["heard"],
            "tried": [{k: v for k, v in t.items() if k != "file"} for t in tried],
        })
        print(json.dumps(made[-1], ensure_ascii=False), flush=True)
    wanted = {f"{c['id']}.{FORMAT}" for c in clips}
    for f in out.glob(f"*.{FORMAT}"):
        if f.name not in wanted:
            f.unlink()
    man_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    final = [i for i, e in manifest["clips"].items() if not e["asr"]["match"]]
    report = {
        "model": f"faster-whisper {args.asr_model} (int8, CPU)",
        "method": method,
        "audit": table,
        "auditPerClip": audit,
        "made": made,
        "suspect": final,
        "matchAfter": round(1 - len(final) / len(manifest["clips"]), 3),
        "bytes": sum((out / v["file"]).stat().st_size for v in manifest["clips"].values()),
    }
    (work / "asr.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    (work / "asr.md").write_text(asr_markdown(report, manifest), encoding="utf-8")
    print(json.dumps({k: report[k] for k in ("method", "audit", "suspect", "matchAfter", "bytes")}, ensure_ascii=False))
    return 0


def asr_markdown(r: dict, manifest: dict) -> str:
    pct = lambda x: f"{100 * x:.0f}%"  # noqa: E731
    a = r["audit"]
    lines = [
        "# Cổng nghe máy của gói giọng (MS-18)",
        "",
        f"Máy nghe: {r['model']}. Khớp = lời chép, sau chuẩn hoá, trùng câu gốc từng âm tiết.",
        "",
        "## Tỉ lệ khớp trên gói đã commit, theo cách đưa clip vào",
        "",
        "| Cách | Mọi clip | Clip < 1 s | Clip ≥ 1 s |",
        "|---|---|---|---|",
    ]
    for m in gate.METHODS:
        lines.append(f"| `{m}` | {pct(a['all'][m])} ({a['n']['all']}) | {pct(a['short'][m])} ({a['n']['short']}) | {pct(a['long'][m])} ({a['n']['long']}) |")
    lines += ["", f"Cách dùng cho cổng (luật: tỉ lệ cao nhất, hoà thì cách đơn giản hơn): `{r['method']}`.", "",
              "## Câu làm lại", "", "| Clip | Câu | Máy nghe trước | Số lần đọc | Máy nghe sau | Khớp |", "|---|---|---|---|---|---|"]
    for m in r["made"]:
        lines.append(f"| `{m['id']}` | {m['text']} | {m['before'] or '—'} | {m['takes']} | {m['heard'] or '—'} | {'có' if m['match'] else '**không**'} |")
    lines += ["", f"Tỉ lệ khớp sau cổng: {pct(r['matchAfter'])} ({len(manifest['clips'])} clip).", "",
              "## Còn nghi (anh Sơn nghe)", ""]
    lines += [f"- `{i}`: {manifest['clips'][i]['text']} — máy nghe: {manifest['clips'][i]['asr']['heard'] or '(không ra chữ)'}"
              for i in r["suspect"]] or ["- (không có)"]
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    sys.exit(main())
