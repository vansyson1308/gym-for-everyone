#!/usr/bin/env bash
# camera-pipeline (R10 Part C, docs/adr/0006-pose-detector.md round 4): runs
# the camera loop of the test build (game loop scenario 1, App.tsx
# LoopSmoke) with tools/device/pipeline-loop.json on a running emulator and
# pulls one GFE_PERF file per segment (camera-<n>-<detector>.json) plus
# logcat. The table is written by `yarn tsx tools/device/pipeline.ts`.
#
#   bash tools/device/pipeline.sh <apk> <loop.json> <out-dir> [timeout-s]
set -uo pipefail
APK=$1
LOOP=$2
OUT=$3
TIMEOUT=${4:-900}
PKG=com.gymforeveryone.app
LAB=/sdcard/Android/data/$PKG/files/device-lab
mkdir -p "$OUT"
cp "$LOOP" "$OUT/loop.json"
fail() { echo "$*" | tee -a "$OUT/failures.txt"; }

adb install -r -g "$APK" || { fail "install failed"; exit 1; }
adb shell getprop ro.product.model > "$OUT/device-model.txt"
adb logcat -c
adb logcat -v threadtime > "$OUT/logcat.txt" 2>&1 &
LOGCAT_PID=$!

wait_file() {
  local file=$1 limit=$2 waited=0
  while [ "$waited" -lt "$limit" ]; do
    if adb shell "test -f $LAB/$file" 2>/dev/null; then return 0; fi
    if [ "$waited" -ge 20 ] && [ -z "$(adb shell pidof "$PKG" | tr -d '\r')" ]; then
      fail "app process gone after ${waited}s (waiting for $file)"
      return 1
    fi
    sleep 5
    waited=$((waited + 5))
  done
  fail "$file not written after ${limit}s"
  return 1
}

status=0
# 1. Let the app create its own device-lab folder (correct owner), as
#    replay.sh does, then clear it.
adb shell am start -W -n "$PKG/.MainActivity" --es gfeReplay none.json > /dev/null
wait_file replay-done.json 120 || status=1
adb shell am force-stop "$PKG"
adb shell "rm -f $LAB/*.json"
# 2. The plan, then the camera loop (the same intent Test Lab sends).
adb push "$LOOP" "$LAB/loop.json" > /dev/null || { fail "push loop.json"; status=1; }
adb shell am start -W -n "$PKG/.MainActivity" -a com.google.intent.action.TEST_LOOP --ei scenario 1 > /dev/null
wait_file smoke-done.json "$TIMEOUT" || status=1
sleep 3
for f in $(adb shell "ls $LAB" | tr -d '\r' | grep -E '^(camera-.*|smoke-done)\.json$'); do
  adb pull "$LAB/$f" "$OUT/$f" > /dev/null || fail "pull $f"
done
adb shell am force-stop "$PKG"
kill "$LOGCAT_PID" 2>/dev/null || true
# R15: the logcat sits only in the artifact, so when the app dies print the
# lines that say why (crash, ANR, low-memory kill, process death) into the
# job log as well.
if [ "$status" -ne 0 ]; then
  {
    adb logcat -d -b crash 2>/dev/null | tail -n 80
    grep -n -E "FATAL EXCEPTION|ANR in $PKG|lowmemorykiller|Process $PKG .*(has died|died)|Killing .*$PKG|signal 1[1-5]|Abort message|backtrace:" \
      "$OUT/logcat.txt" | tail -n 80
  } > "$OUT/death.txt" 2>&1 || true
  echo "--- why the app stopped (logcat) ---"
  cat "$OUT/death.txt"
fi
exit $status
