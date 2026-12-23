#!/usr/bin/env bash
# device-replay (MT-3, docs/adr/0005-device-lab.md): runs labelled clips
# through the app on a running emulator/device. The test build decodes each
# MP4 on the device, sends the frames through the same ML Kit path as the
# camera and the same DemoSession, and writes replay-<id>.json and
# landmarks-<id>.json (joint coordinates, face detail zeroed; R07).
# The plan (one shard of tools/device/replay.ts plan) is replayed <runs>
# times; run n's reports go to <out-dir>/run-<n>/ (R06: ML Kit is not
# deterministic run to run, so the table reports min / median / max).
#
#   bash tools/device/replay.sh <apk> <plan.json> <clips-dir> <out-dir> [runs] [timeout-s per run]
#
# Clips are pushed to the app's own storage and deleted at the end.
set -uo pipefail
APK=$1
PLAN=$2
VIDEOS=$3
OUT=$4
RUNS=${5:-1}
TIMEOUT=${6:-1500}
PKG=com.gymforeveryone.app
LAB=/sdcard/Android/data/$PKG/files/device-lab
mkdir -p "$OUT"
cp "$PLAN" "$OUT/plan.json"
fail() { echo "$*" | tee -a "$OUT/failures.txt"; }

adb install -r -g "$APK" || { fail "install failed"; exit 1; }
adb shell getprop ro.product.model > "$OUT/device-model.txt"
adb shell getprop ro.build.version.release > "$OUT/android-version.txt"
adb logcat -c
adb logcat -v threadtime > "$OUT/logcat.txt" 2>&1 &
LOGCAT_PID=$!

wait_done() {
  local limit=$1 waited=0
  while [ "$waited" -lt "$limit" ]; do
    if adb shell "test -f $LAB/replay-done.json" 2>/dev/null; then return 0; fi
    if [ -z "$(adb shell pidof "$PKG" | tr -d '\r')" ]; then
      fail "app process gone after ${waited}s"
      return 1
    fi
    sleep 5
    waited=$((waited + 5))
  done
  fail "replay not done after ${limit}s"
  return 1
}

launch() {
  adb shell am force-stop "$PKG"
  adb shell am start -W -n "$PKG/.MainActivity" --es gfeReplay "$1" > /dev/null
}

status=0
# 1. Let the app create its own device-lab folder (correct owner), then
#    clear what that first run wrote.
launch "none.json"
wait_done 120 || status=1
adb shell am force-stop "$PKG"
adb shell "rm -f $LAB/replay-*.json $LAB/landmarks-*.json $LAB/*.mp4 $LAB/manifest.json"

# 2. Inputs: manifest (no URLs) + this plan's clips only.
yarn tsx tools/device/replay.ts manifest "$PLAN" "$OUT/manifest.json"
adb push "$OUT/manifest.json" "$LAB/manifest.json" > /dev/null
for f in $(jq -r '.[].file' "$PLAN" | sort -u); do
  adb push "$VIDEOS/$f" "$LAB/" > /dev/null || { fail "push $f failed"; status=1; }
done

# R13 part E b: per-frame image statistics (numbers only, FrameStats.kt) of
# the clips named in tools/device/frame-stats.json, on the first run only.
STATS_LIST="$(dirname "$0")/frame-stats.json"
if [ -f "$STATS_LIST" ]; then
  jq -r '.files[]' "$STATS_LIST" > "$OUT/frame-stats.txt"
  adb push "$OUT/frame-stats.txt" "$LAB/frame-stats.txt" > /dev/null || true
fi

# 3. Run <runs> times; collect each run's reports before the next.
for n in $(seq 1 "$RUNS"); do
  R="$OUT/run-$n"
  mkdir -p "$R"
  adb shell "rm -f $LAB/replay-*.json $LAB/landmarks-*.json"
  if [ "$n" -gt 1 ]; then adb shell "rm -f $LAB/frame-stats.txt"; fi
  START=$(date +%s)
  launch "manifest.json"
  wait_done "$TIMEOUT" || status=1
  echo $(( $(date +%s) - START )) > "$R/replay-wall-s.txt"
  adb exec-out screencap -p > "$R/replay-screen.png" || true
  for f in $(adb shell "ls $LAB" | tr -d '\r' | grep -E '^(replay|landmarks)-.*\.json$'); do
    adb pull "$LAB/$f" "$R/$f" > /dev/null
  done
  if [ -f "$R/replay-done.json" ] && grep -q '"errors":\[\]' "$R/replay-done.json"; then :; else
    fail "run $n: replay-done.json missing or has errors"; status=1
  fi
done

# 4. Delete the clips from the device.
adb shell "rm -f $LAB/*.mp4"
adb shell am force-stop "$PKG"
sleep 1
kill "$LOGCAT_PID" 2>/dev/null || true

adb shell "rm -f $LAB/frame-stats.txt"
grep -o 'GFE_FRAMESTATS: {.*}' "$OUT/logcat.txt" | sed 's/^GFE_FRAMESTATS: //' > "$OUT/framestats-android.jsonl" || true
echo "frame stats lines: $(wc -l < "$OUT/framestats-android.jsonl")"

# R23: the emulator's decoder service crashes now and then; ReplayDecoder then
# starts a new decoder and goes on with the frame it had reached.
echo "replay decoder restarts: $(grep -c 'replay decoder died, restart' "$OUT/logcat.txt")" |
  tee "$OUT/decoder-restarts.txt"

grep -n -A1 "FATAL EXCEPTION" "$OUT/logcat.txt" > "$OUT/fatal.txt" || true
if grep -q "Process: $PKG," "$OUT/fatal.txt"; then fail "app crashed (FATAL EXCEPTION)"; status=1; fi
if grep -q "ANR in $PKG" "$OUT/logcat.txt"; then fail "ANR"; status=1; fi
touch "$OUT/failures.txt"
exit $status
