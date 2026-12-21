"""Holdout v4 discovery (PM only). Prints public source metadata; never renders frames.

Runs on a CI runner (the PM sandbox cannot reach the hosts). Steps:
  mendeley  - list the reserved subjects' side-view squat/push-up files (url, sha256) from the public folder API
  mmfit     - read the w13 label files from the authors' mm-fit.zip by HTTP range requests
  w13       - sha256 / duration of w13_rgb.mp4 (downloaded, hashed, deleted)
  dvids     - resolve the chosen DVIDS pages to their mp4 files, then hash them (downloaded, hashed, deleted)
Downloads from one host are spaced by at least 30 s (CLAUDE.md rule 3).
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request
import zlib

UA = "gfe-fixtures/0.1 (offline research tool)"
SPACING = 31.0
_last: dict[str, float] = {}

DATASET = "kgbb3yn47p"
SUBJECTS = ["006", "008", "012", "014", "018", "020", "022", "024", "026"]
MMFIT_ZIP = "https://s3.eu-west-2.amazonaws.com/vradu.uk/mm-fit.zip"
W13 = "https://zenodo.org/records/7672767/files/w13_rgb.mp4"
DVIDS_IDS = ["859787", "745041", "789259", "757662", "1025375"]


def wait_host(url: str) -> None:
    host = url.split("/")[2]
    gap = SPACING - (time.monotonic() - _last.get(host, -1e9))
    if gap > 0:
        time.sleep(gap)
    _last[host] = time.monotonic()


def get(url: str, headers: dict | None = None, timeout: int = 120) -> bytes:
    h = {"User-Agent": UA}
    h.update(headers or {})
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            print(f"  retry {url}: {e}", file=sys.stderr)
            time.sleep(15 * (i + 1))
    raise SystemExit(f"BLOCKED {url}")


def hash_download(url: str) -> dict:
    wait_host(url)
    h = hashlib.sha256()
    n = 0
    fd, tmp = tempfile.mkstemp(suffix=".mp4")
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=600) as r, os.fdopen(fd, "wb") as out:
        while True:
            b = r.read(1 << 20)
            if not b:
                break
            h.update(b)
            out.write(b)
            n += len(b)
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
         "stream=width,height,r_frame_rate,nb_frames:format=duration", "-of", "json", tmp],
        capture_output=True, text=True).stdout
    os.remove(tmp)
    return {"sha256": h.hexdigest(), "bytes": n, "probe": json.loads(probe or "{}")}


def mendeley() -> None:
    folders = json.loads(get(f"https://data.mendeley.com/public-api/datasets/{DATASET}/folders/2"))
    by_id = {f["id"]: f for f in folders}

    def path(fid: str) -> list[str]:
        out = []
        while fid in by_id:
            out.append(by_id[fid]["name"])
            fid = by_id[fid].get("parent_id")
        return out[::-1]

    targets = {}
    for f in folders:
        p = path(f["id"])
        if len(p) >= 4 and p[-1] == "side" and p[-2] in ("good", "bad") and p[-3] in ("squat", "push_up") \
                and "exercise" in p[-4].lower():
            targets[f["id"]] = p
    print("MENDELEY target folders:", len(targets))
    rows = []
    for fid, p in sorted(targets.items(), key=lambda kv: kv[1]):
        files = json.loads(get(f"https://data.mendeley.com/public-api/datasets/{DATASET}/files?folder_id={fid}&version=2"))
        time.sleep(2)
        print(f"MENDELEY folder {'/'.join(p)} files={len(files)}")
        for x in files:
            m = re.match(r"subject_(\d{3})_", x["filename"])
            cd = x.get("content_details") or {}
            rows.append({"path": "/".join(p), "file": x["filename"], "subject": m.group(1) if m else None,
                         "url": cd.get("download_url"), "sha256": cd.get("sha256_hash"), "size": x.get("size")})
    # Every file's hash (all subjects) so duplicates across subjects and splits can be checked.
    for r in rows:
        print("MENDELEY-ALL", json.dumps(r))
    for r in rows:
        if r["subject"] in SUBJECTS:
            print("MENDELEY-V4", json.dumps(r))


def range_get(url: str, start: int, end: int) -> bytes:
    return get(url, {"Range": f"bytes={start}-{end}"})


def mmfit() -> None:
    req = urllib.request.Request(MMFIT_ZIP, method="HEAD", headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        size = int(r.headers["Content-Length"])
    print("MMFIT zip bytes", size)
    tail_len = min(size, 1 << 16)
    tail = range_get(MMFIT_ZIP, size - tail_len, size - 1)
    i = tail.rfind(b"PK\x05\x06")
    (_, _, _, _, n_entries, cd_size, cd_off, _) = struct.unpack("<IHHHHIIH", tail[i:i + 22])
    j = tail.rfind(b"PK\x06\x07")
    if j >= 0:  # ZIP64
        (_, _, z64_off, _) = struct.unpack("<IIQI", tail[j:j + 20])
        rec = range_get(MMFIT_ZIP, z64_off, z64_off + 55)
        (_, _, _, _, _, _, _, n_entries, cd_size, cd_off) = struct.unpack("<IQHHIIQQQQ", rec[:56])
    cd = range_get(MMFIT_ZIP, cd_off, cd_off + cd_size - 1)
    entries = []
    p = 0
    while p < len(cd) and cd[p:p + 4] == b"PK\x01\x02":
        (method, csize, usize, nlen, xlen, clen, lho) = (
            struct.unpack("<H", cd[p + 10:p + 12])[0], struct.unpack("<I", cd[p + 20:p + 24])[0],
            struct.unpack("<I", cd[p + 24:p + 28])[0], struct.unpack("<H", cd[p + 28:p + 30])[0],
            struct.unpack("<H", cd[p + 30:p + 32])[0], struct.unpack("<H", cd[p + 32:p + 34])[0],
            struct.unpack("<I", cd[p + 42:p + 46])[0])
        name = cd[p + 46:p + 46 + nlen].decode("utf-8", "replace")
        extra = cd[p + 46 + nlen:p + 46 + nlen + xlen]
        q = 0
        while q + 4 <= len(extra):
            hid, hl = struct.unpack("<HH", extra[q:q + 4])
            if hid == 1:
                vals = extra[q + 4:q + 4 + hl]
                k = 0
                if usize == 0xFFFFFFFF:
                    usize = struct.unpack("<Q", vals[k:k + 8])[0]; k += 8
                if csize == 0xFFFFFFFF:
                    csize = struct.unpack("<Q", vals[k:k + 8])[0]; k += 8
                if lho == 0xFFFFFFFF:
                    lho = struct.unpack("<Q", vals[k:k + 8])[0]; k += 8
            q += 4 + hl
        entries.append((name, method, csize, usize, lho))
        p += 46 + nlen + xlen + clen
    print("MMFIT entries", len(entries))
    w13 = [e for e in entries if "w13" in e[0]]
    for e in w13:
        print("MMFIT-W13-ENTRY", e[0], "method", e[1], "csize", e[2], "usize", e[3])
    for name, method, csize, usize, lho in w13:
        if not re.search(r"label", name, re.I) or usize > 2_000_000:
            continue
        hdr = range_get(MMFIT_ZIP, lho, lho + 29)
        nlen, xlen = struct.unpack("<HH", hdr[26:30])
        start = lho + 30 + nlen + xlen
        raw = range_get(MMFIT_ZIP, start, start + csize - 1)
        data = zlib.decompress(raw, -15) if method == 8 else raw
        print(f"MMFIT-FILE-BEGIN {name}")
        print(data.decode("utf-8", "replace"))
        print(f"MMFIT-FILE-END {name}")


def w13() -> None:
    print("W13", json.dumps(hash_download(W13)))


def dvids() -> None:
    for vid in DVIDS_IDS:
        url = f"https://www.dvidshub.net/video/{vid}"
        wait_host(url)
        html = get(url).decode("utf-8", "replace")
        title = re.search(r"<title>(.*?)</title>", html, re.S)
        mp4s = sorted(set(re.findall(r"https://d34w7g4gy10iej\.cloudfront\.net/video/[^\"'\s<>]+?\.mp4", html)))
        info = {
            "id": vid,
            "title": title.group(1).strip() if title else None,
            "public_domain": "PUBLIC DOMAIN" in html.upper(),
            "length": (re.search(r"Length:</td>\s*<td[^>]*>([^<]+)<", html) or [None, None])[1],
            "author": (re.search(r"Video by\s*<a[^>]*>([^<]+)</a>", html) or [None, None])[1],
            "mp4": mp4s,
        }
        print("DVIDS-PAGE", json.dumps(info))
        # The original upload (no "-WxH-rate" suffix) when the page has it, else the first file.
        plain = [u for u in mp4s if not re.search(r"-\d+x\d+-\d+k\.mp4$", u)]
        pick = (plain or mp4s or [None])[0]
        if pick:
            print("DVIDS-FILE", vid, pick, json.dumps(hash_download(pick)))


def dvids_hash(urls: list[str]) -> None:
    for u in urls:
        print("DVIDS-FILE", u, json.dumps(hash_download(u)))


if __name__ == "__main__":
    step = sys.argv[1]
    if step == "mendeley":
        mendeley()
    elif step == "mmfit":
        mmfit()
    elif step == "w13":
        w13()
    elif step == "dvids":
        dvids()
    elif step == "dvids-hash":
        dvids_hash(sys.argv[2:])
    else:
        raise SystemExit(f"unknown step {step}")
