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
  # Physical phones, newest supported API >= 30. Prefer budget phones like the
  # product owner's Oppo A6 Pro (MediaTek, Mali-G57): OPPO A79 5G, OPPO A38,
  # Galaxy A15, Galaxy A06 (QC-R06); else the first two by id.
  DEVICES=$(jq -r '
      def pref: ["A79 5G","A38","Galaxy A15","Galaxy A06"];
      [.[] | select(.form == "PHYSICAL" and .formFactor == "PHONE")
        | {id, name, v: ([.supportedVersionIds[] | tonumber] | map(select(. >= 30)) | max)}
        | select(.v != null)
        | .name as $n | . + {rank: ((pref | index($n)) // 99)}]
      | sort_by(.rank, .id) | unique_by(.name) | sort_by(.rank, .id) | .[:2]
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
run smoke --scenario-numbers=1 --timeout=10m
run replay --scenario-numbers=2 --timeout=30m --other-files="$OTHER"

# Pull per-device results (logcat, pulled device-lab folder) from the
# project's default results bucket.
for name in smoke replay; do
  bucket=$(grep -oE 'gs://[^/ ]+' "$OUT/$name.log" | head -n 1 || true)
  [ -n "$bucket" ] || continue
  gsutil -m -q cp -r "$bucket/gfe-${GITHUB_RUN_ID:-local}-$name" "$OUT/$name-results" || status=1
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
