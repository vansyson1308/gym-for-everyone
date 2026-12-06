#!/usr/bin/env bash
# Firebase Test Lab game loop runs (MT-5, docs/adr/0005-device-lab.md).
#   scenario 1: camera smoke, 5 minutes of squat on the real camera
#   scenario 2: replay of the CC BY clips pushed with --other-files
#
#   PROJECT=<id> DEVICES="model=..,version=.. ..." \
#     bash tools/device/test-lab.sh <apk> <manifest.json> <videos-dir> <out-dir>
#
# DEVICES empty: picks two physical phones from `models list` (see
# docs/TESTING.md#test-lab for choosing MediaTek / Mali phones by hand).
set -uo pipefail
APK=$1
MANIFEST=$2
VIDEOS=$3
OUT=$4
PKG=com.gymforeveryone.app
LAB=/sdcard/Android/data/$PKG/files/device-lab
mkdir -p "$OUT"
gcloud config set project "$PROJECT" > /dev/null

gcloud firebase test android models list --format=json > "$OUT/models.json"
if [ -z "${DEVICES:-}" ]; then
  # Physical phones only, newest supported API >= 30; first two by id.
  DEVICES=$(jq -r '[.[] | select(.form == "PHYSICAL" and .formFactor == "PHONE")
      | {id, v: ([.supportedVersionIds[] | tonumber] | map(select(. >= 30)) | max)}
      | select(.v != null)] | sort_by(.id) | .[:2]
      | map("model=\(.id),version=\(.v)") | join(" ")' "$OUT/models.json")
fi
echo "devices: $DEVICES" | tee "$OUT/devices.txt"
DEVICE_ARGS=()
for d in $DEVICES; do DEVICE_ARGS+=(--device "$d"); done

OTHER="$LAB/manifest.json=$MANIFEST"
for f in "$VIDEOS"/*.mp4; do OTHER="$OTHER,$LAB/$(basename "$f")=$f"; done

status=0
run() {
  local name=$1; shift
  gcloud firebase test android run --type=game-loop --app="$APK" \
    "${DEVICE_ARGS[@]}" --results-dir="gfe-${GITHUB_RUN_ID:-local}-$name" \
    --directories-to-pull="$LAB" --format=json "$@" \
    > "$OUT/$name.json" 2> "$OUT/$name.log" || status=1
  tail -n 20 "$OUT/$name.log"
}
# QC pull-only run: results of run 47639604851 already sit in the bucket.
PULL_RUN_ID=47639604851
PULL_BUCKET=gs://test-lab-4jw7su4h6h216-k1rb771ii4z0w
for name in smoke replay; do echo "Raw results $PULL_BUCKET/" > "$OUT/$name.log"; done

# Pull per-device results (logcat, pulled device-lab folder) from the
# project's default results bucket.
for name in smoke replay; do
  bucket=$(grep -oE 'gs://[^/ ]+' "$OUT/$name.log" | head -n 1 || true)
  [ -n "$bucket" ] || bucket=$(grep -oE 'storage/browser/[^/ ]+' "$OUT/$name.log" | head -n 1 | sed 's#storage/browser/#gs://#' || true)
  [ -n "$bucket" ] || continue
  mkdir -p "$OUT/$name-results"
  gsutil -m -q cp -r "$bucket/gfe-${PULL_RUN_ID:-${GITHUB_RUN_ID:-local}}-$name/*" "$OUT/$name-results/" || status=1
done
# One folder per device with device-lab files for the replay table.
find "$OUT/replay-results" -type d -name device-lab 2>/dev/null | while read -r d; do
  # e.g. .../<results-dir>/<model-version-locale-orientation>/artifacts/sdcard/...
  dev=$(echo "${d%%/artifacts/*}" | sed "s#^$OUT/replay-results/*##; s#/#_#g")
  dev=${dev:-device}
  mkdir -p "$OUT/$dev"
  cp -r "$d" "$OUT/$dev/device-lab"
done
exit $status
