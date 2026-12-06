#!/usr/bin/env bash
# Prepares the device-replay clips of a plan (tools/device/replay.ts plan;
# MT-3, docs/adr/0005-device-lab.md):
#   1. downloads each source video once (several clips share a 1-2 GB MM-Fit
#      session video), >= 30 s after the previous download (CLAUDE.md rule 3),
#      and checks its sha256;
#   2. cuts every clip of that source to its scored window with ffmpeg,
#      scaled to fit 640x640 like the camera's VGA analysis frames, H.264
#      CRF 18, no audio (replayLib CUT_SPEC; change both together);
#   3. deletes the source and writes clips.sha256 for later verification.
# Licences are checked by the planner (CC0, CC BY, public domain only).
# Videos are never committed nor uploaded as artifacts.
#
#   bash tools/device/prepare-clips.sh <plan.json> <clips-dir> <work-dir>
#   ALLOW_MISSING_SOURCES=1 bash tools/device/prepare-clips.sh ...
#     (Test Lab only) a source that still fails after the retries is
#     listed in <clips-dir>/missing-sources.txt and skipped; the workflow
#     then prunes the plan (replay.ts prune) and does not cache the set.
#   bash tools/device/prepare-clips.sh --verify <plan.json> <clips-dir>
set -euo pipefail

if [ "${1:-}" = "--verify" ]; then
  PLAN=$2
  DIR=$3
  (cd "$DIR" && sha256sum -c --quiet clips.sha256)
  for f in $(jq -r '.[].file' "$PLAN" | sort -u); do
    [ -s "$DIR/$f" ] || { echo "missing clip $f"; exit 1; }
  done
  echo "clips verified: $(jq -r '.[].file' "$PLAN" | sort -u | wc -l)"
  exit 0
fi

PLAN=$1
DIR=$2
WORK=$3
mkdir -p "$DIR" "$WORK"
command -v ffmpeg > /dev/null || { sudo apt-get update -q && sudo apt-get install -y -q ffmpeg; }

downloaded=0
for url in $(jq -r '.[].url' "$PLAN" | sort -u); do
  sha=$(jq -r --arg u "$url" '[.[] | select(.url == $u)][0].sha256' "$PLAN")
  src="$WORK/source"
  if [ "$downloaded" -gt 0 ]; then sleep 30; fi
  echo "download $url"
  # A host can be down for minutes (Zenodo 504, R07): 6 retries 60 s apart.
  if ! curl -fsSL --retry 6 --retry-delay 60 --retry-all-errors \
    -A "gym-for-everyone-device-lab (open source test runner)" \
    -o "$src" "$url"; then
    downloaded=$((downloaded + 1))
    rm -f "$src"
    if [ "${ALLOW_MISSING_SOURCES:-}" = "1" ]; then
      echo "skip source (download failed): $url" | tee -a "$DIR/missing-sources.txt"
      continue
    fi
    echo "download failed: $url"
    exit 1
  fi
  downloaded=$((downloaded + 1))
  echo "$sha  $src" | sha256sum -c --quiet
  # One line per clip file of this source: file start end ("null" = whole).
  jq -r --arg u "$url" \
    '[.[] | select(.url == $u)] | unique_by(.file)[]
     | "\(.file) \(.cut.startS // "null") \(.cut.endS // "null")"' "$PLAN" |
    while read -r file start end; do
      args=()
      if [ "$start" != "null" ]; then
        args=(-ss "$start" -t "$(echo "$end - $start" | bc -l)")
      fi
      ffmpeg -nostdin -loglevel error -y "${args[@]}" -i "$src" -an \
        -vf "scale=w='min(640,iw)':h='min(640,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2" \
        -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p -movflags +faststart \
        "$DIR/$file"
      echo "cut $file ${start}-${end}"
    done
  rm -f "$src"
done
ls "$DIR"/*.mp4 > /dev/null 2>&1 || { echo "no clip was prepared"; exit 1; }
(cd "$DIR" && sha256sum -- *.mp4 > clips.sha256)
echo "clips ready: $(ls "$DIR"/*.mp4 | wc -l) from $downloaded sources"
