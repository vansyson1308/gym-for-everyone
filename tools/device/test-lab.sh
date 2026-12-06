#!/usr/bin/env bash
# Firebase Test Lab game loop run on real phones (MT-5, MT-7, ADR-0006 C3;
# docs/adr/0005-device-lab.md, docs/TESTING.md#test-lab).
#
# One test execution per phone runs both scenarios (R08, QC-R07):
#   scenario 1: camera, one squat segment per detector of loop.json
#   scenario 2: replay of the clips pushed with --other-files
# so a run costs one Spark quota unit per phone (5 physical runs a day).
#
#   PROJECT=<id> [DEVICES="model=..,version=.. ..."] \
#     bash tools/device/test-lab.sh <apk> <manifest.json> <loop.json> <videos-dir> <out-dir>
#
# DEVICES empty: replay-clips.json testLab.devices (OPPO A79 5G, OPPO A38).
# No video ever reaches <out-dir>: screen recording is off and *.mp4 files
# (the pushed dataset clips) are excluded when results are pulled.
set -uo pipefail
APK=$1
MANIFEST=$2
LOOP=$3
VIDEOS=$4
OUT=$5
PKG=com.gymforeveryone.app
LAB=/sdcard/Android/data/$PKG/files/device-lab
HERE=$(cd "$(dirname "$0")" && pwd)
tsx() { (cd "$HERE/../.." && yarn tsx "$@"); }
mkdir -p "$OUT"
gcloud config set project "$PROJECT" > /dev/null

gcloud firebase test android models list --format=json > "$OUT/models.json" || true
if [ -z "${DEVICES:-}" ]; then
  DEVICES=$(tsx tools/device/replay.ts test-lab-devices | tail -n 1)
fi
echo "devices: $DEVICES" | tee "$OUT/devices.txt"
DEVICE_ARGS=()
for d in $DEVICES; do DEVICE_ARGS+=(--device "$d"); done

OTHER="$LAB/manifest.json=$MANIFEST,$LAB/loop.json=$LOOP"
for f in "$VIDEOS"/*.mp4; do OTHER="$OTHER,$LAB/$(basename "$f")=$f"; done

RESULTS_DIR="gfe-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}"
status=0
gcloud firebase test android run --type=game-loop --app="$APK" \
  "${DEVICE_ARGS[@]}" --results-dir="$RESULTS_DIR" \
  --scenario-numbers=1,2 --timeout=45m --no-record-video \
  --other-files="$OTHER" --directories-to-pull="$LAB" --format=json \
  > "$OUT/run.json" 2> "$OUT/run.log" || status=1
tail -n 30 "$OUT/run.log"

# gcloud prints the results bucket only as a console link (QC-R07).
bucket=$(tsx tools/device/replay.ts bucket "$OUT/run.log" | tail -n 1) || bucket=""
if [ -z "$bucket" ]; then
  echo "no results bucket in the gcloud log"
  exit 1
fi
echo "results: gs://$bucket/$RESULTS_DIR" | tee -a "$OUT/devices.txt"
# The destination must exist before copying into it (QC-R07). rsync -x skips
# every *.mp4 (pushed dataset clips; screen recording is off anyway).
mkdir -p "$OUT/results"
gsutil -m -q rsync -r -x '.*\.[mM][pP]4$' "gs://$bucket/$RESULTS_DIR" "$OUT/results" || status=1

# One folder per phone: its device-lab files and its logcat.
find "$OUT/results" -type d -name device-lab | while read -r d; do
  # e.g. results/<model-version-locale-orientation>/artifacts/sdcard/...
  rel=${d#"$OUT/results/"}
  dev=${rel%%/*}
  mkdir -p "$OUT/$dev"
  cp -r "$d" "$OUT/$dev/device-lab"
  find "$OUT/results/$dev" -maxdepth 1 -name 'logcat*' -exec cp {} "$OUT/$dev/" \;
done
# Belt and braces: no video may leave this runner (CLAUDE.md rules 3, 4).
find "$OUT" -iname '*.mp4' -print -delete
exit $status
