"""Machine listening gate for the coach voice pack (R14-web, MS-18).

An open-source speech recogniser (faster-whisper, MIT; Whisper weights,
MIT) writes down what each take says; a take is kept only when that
transcript, normalised, equals the source sentence. The pure parts here
(Vietnamese normalisation, syllable error rate, the three ways of feeding a
short clip) are tested in Node-free Python (tools/voice/test_asr.py); the
recogniser itself is imported late and runs in .github/workflows/
voice-packs.yml.

Short clips are where recognisers guess ("Bảy" heard as "Mai"). Three
ways of feeding a clip are measured on the whole pack and the best one is
used for the gate (rule fixed before the run, see `pick_method`):

- ``pad``: the clip with 0.5 s of silence before and 1.0 s after;
- ``repeat``: the clip three times, 0.6 s apart; the transcript must be the
  sentence three times;
- ``carrier``: several clips in one recording, 1.2 s apart, transcribed
  together with word timestamps; each clip gets the words that fall in its
  own time span (the neighbours act as carrier speech).
"""

from __future__ import annotations

import re
import subprocess
import unicodedata
from dataclasses import dataclass
from pathlib import Path

METHODS = ("pad", "repeat", "carrier")
REPEAT = 3
REPEAT_GAP_S = 0.6
PAD_BEFORE_S = 0.5
PAD_AFTER_S = 1.0
CARRIER_GAP_S = 1.2
CARRIER_MAX_S = 26.0

_UNITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"]

# Spellings that mean the same number or word when spoken (Northern
# reading and recogniser habits): compared as one.
_SAME = {
    "lăm": "năm",
    "nhăm": "năm",
    "mốt": "một",
    "tư": "bốn",
    "linh": "lẻ",
    "ok": "ô kê",
}


def num_to_vi(n: int) -> str:
    """0..999 in words, Northern style (15 = mười lăm, 21 = hai mươi mốt)."""
    if n < 0 or n > 999:
        raise ValueError(n)
    if n < 10:
        return _UNITS[n]
    if n < 20:
        if n == 10:
            return "mười"
        u = n - 10
        return "mười " + ("lăm" if u == 5 else _UNITS[u])
    if n < 100:
        t, u = divmod(n, 10)
        head = _UNITS[t] + " mươi"
        if u == 0:
            return head
        word = {1: "mốt", 4: "tư", 5: "lăm"}.get(u, _UNITS[u])
        return f"{head} {word}"
    h, r = divmod(n, 100)
    head = _UNITS[h] + " trăm"
    if r == 0:
        return head
    if r < 10:
        return f"{head} lẻ {_UNITS[r]}"
    return f"{head} {num_to_vi(r)}"


def normalize(text: str) -> str:
    """Lower case, digits as words, no punctuation, one space between
    syllables, same-meaning spellings merged."""
    t = unicodedata.normalize("NFC", text).lower()
    t = re.sub(r"\d+", lambda m: f" {num_to_vi(int(m.group()))} " if int(m.group()) < 1000 else m.group(), t)
    t = re.sub(r"[^\w\s]|_", " ", t, flags=re.UNICODE)
    words = [_SAME.get(w, w) for w in t.split()]
    return " ".join(" ".join(words).split())


def syllable_error_rate(ref: str, hyp: str) -> float:
    """Levenshtein distance over syllables / reference length."""
    r, h = normalize(ref).split(), normalize(hyp).split()
    if not r:
        return 0.0 if not h else 1.0
    prev = list(range(len(h) + 1))
    for i, rw in enumerate(r, 1):
        cur = [i] + [0] * len(h)
        for j, hw in enumerate(h, 1):
            cur[j] = min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (rw != hw))
        prev = cur
    return prev[-1] / len(r)


def expected(text: str, method: str) -> str:
    """What the recogniser should write for this clip under `method`."""
    return " ".join([text] * REPEAT) if method == "repeat" else text


@dataclass
class Heard:
    text: str
    ser: float
    match: bool


def judge(ref: str, hyp: str, method: str) -> Heard:
    ser = syllable_error_rate(expected(ref, method), hyp)
    return Heard(text=hyp.strip(), ser=round(ser, 3), match=ser == 0.0)


def pick_method(rates: dict[str, float]) -> str:
    """The rule (written before the run): the method with the highest match
    rate on the committed pack; on a tie, the simplest (pad < repeat <
    carrier)."""
    return max(METHODS, key=lambda m: (rates.get(m, 0.0), -METHODS.index(m)))


def carrier_groups(durations: list[float]) -> list[list[int]]:
    """Clips (by index) packed into recordings of at most CARRIER_MAX_S,
    in order, at least two clips per group when there are two."""
    groups: list[list[int]] = []
    cur: list[int] = []
    length = 0.0
    for i, d in enumerate(durations):
        add = d + (CARRIER_GAP_S if cur else 0.0)
        if cur and length + add > CARRIER_MAX_S:
            groups.append(cur)
            cur, length = [], 0.0
            add = d
        cur.append(i)
        length += add
    if cur:
        groups.append(cur)
    return groups


def carrier_spans(durations: list[float]) -> list[tuple[float, float]]:
    """Time span of each clip in its carrier recording (gap halves
    included), seconds, starting after PAD_BEFORE_S of silence."""
    spans = []
    t = PAD_BEFORE_S
    for d in durations:
        spans.append((t - CARRIER_GAP_S / 2, t + d + CARRIER_GAP_S / 2))
        t += d + CARRIER_GAP_S
    return spans


def split_words(words: list[tuple[float, float, str]], spans: list[tuple[float, float]]) -> list[str]:
    """Words (start, end, text) given to the clip whose span holds their
    middle."""
    out: list[list[str]] = [[] for _ in spans]
    for s, e, w in words:
        mid = (s + e) / 2
        for k, (a, b) in enumerate(spans):
            if a <= mid < b:
                out[k].append(w)
                break
    return [" ".join(x).strip() for x in out]


def _ff(args: list[str]) -> None:
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


def _silence(s: float) -> list[str]:
    return ["-f", "lavfi", "-t", f"{s:.3f}", "-i", "anullsrc=r=16000:cl=mono"]


def prepare(src: Path, method: str, dst: Path) -> Path:
    """16 kHz mono WAV of one clip, fed the `pad` or `repeat` way."""
    if method == "pad":
        _ff([*_silence(PAD_BEFORE_S), "-i", str(src), *_silence(PAD_AFTER_S),
             "-filter_complex", "[0][1][2]concat=n=3:v=0:a=1,aresample=16000[a]",
             "-map", "[a]", "-ac", "1", "-ar", "16000", str(dst)])
    elif method == "repeat":
        ins: list[str] = [*_silence(PAD_BEFORE_S)]
        n = 1
        for k in range(REPEAT):
            ins += ["-i", str(src)]
            n += 1
            ins += _silence(REPEAT_GAP_S if k < REPEAT - 1 else PAD_AFTER_S)
            n += 1
        chain = "".join(f"[{i}]" for i in range(n))
        _ff([*ins, "-filter_complex", f"{chain}concat=n={n}:v=0:a=1,aresample=16000[a]",
             "-map", "[a]", "-ac", "1", "-ar", "16000", str(dst)])
    else:
        raise ValueError(method)
    return dst


def prepare_carrier(srcs: list[Path], dst: Path) -> Path:
    ins: list[str] = [*_silence(PAD_BEFORE_S)]
    n = 1
    for k, s in enumerate(srcs):
        ins += ["-i", str(s)]
        n += 1
        ins += _silence(CARRIER_GAP_S if k < len(srcs) - 1 else PAD_AFTER_S)
        n += 1
    chain = "".join(f"[{i}]" for i in range(n))
    _ff([*ins, "-filter_complex", f"{chain}concat=n={n}:v=0:a=1,aresample=16000[a]",
         "-map", "[a]", "-ac", "1", "-ar", "16000", str(dst)])
    return dst


class Recogniser:
    """faster-whisper on CPU (int8), Vietnamese, greedy-stable settings:
    no previous-text conditioning, no prompt (a prompt with the expected
    sentence would make every take "match")."""

    def __init__(self, model: str = "large-v3", threads: int = 4):
        from faster_whisper import WhisperModel  # late: tests run without it

        self.name = model
        self.model = WhisperModel(model, device="cpu", compute_type="int8", cpu_threads=threads)

    @staticmethod
    def _pcm(wav: Path):
        """16 kHz mono float32 samples. The prepared files are already
        16 kHz mono (ffmpeg above); reading them here keeps faster-whisper
        away from its PyAV decoder, whose keyword arguments broke on PyAV
        16+ (TypeError: unexpected keyword 'metadata_errors')."""
        import numpy as np
        import soundfile as sf

        pcm, sr = sf.read(str(wav), dtype="float32", always_2d=True)
        if sr != 16000:
            raise ValueError(f"{wav}: {sr} Hz, expected 16000")
        return np.ascontiguousarray(pcm.mean(axis=1), dtype=np.float32)

    def text(self, wav: Path) -> str:
        segs, _ = self.model.transcribe(
            self._pcm(wav), language="vi", beam_size=5, temperature=0.0,
            condition_on_previous_text=False, vad_filter=False,
        )
        return " ".join(s.text for s in segs).strip()

    def words(self, wav: Path) -> list[tuple[float, float, str]]:
        segs, _ = self.model.transcribe(
            self._pcm(wav), language="vi", beam_size=5, temperature=0.0,
            condition_on_previous_text=False, vad_filter=False, word_timestamps=True,
        )
        out = []
        for s in segs:
            for w in s.words or []:
                out.append((w.start, w.end, w.word))
        return out
