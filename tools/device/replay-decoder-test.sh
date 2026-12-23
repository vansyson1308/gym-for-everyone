#!/usr/bin/env bash
# Runs the on-device tests of the replay decoder (R23,
# android/src/androidTest) on a running emulator: ReplayDecoder opened, read
# and closed 300 times, closed 300 times while next() runs, and its decoder
# process killed in the middle of a clip.
#
#   bash tools/device/replay-decoder-test.sh <androidTest.apk> <out-dir>
set -uo pipefail
APK=$1
OUT=$2
PKG=com.margelo.nitro.nitroposeexercises.test
mkdir -p "$OUT"

adb install -r -t "$APK" || exit 1
adb logcat -c
adb logcat -v threadtime > "$OUT/logcat.txt" 2>&1 &
LOGCAT_PID=$!
timeout 900 adb shell am instrument -w -r "$PKG/androidx.test.runner.AndroidJUnitRunner" |
  tr -d '\r' > "$OUT/instrument.txt"
sleep 1
kill "$LOGCAT_PID" 2> /dev/null

# `am instrument` always exits 0; the result is in its text.
grep -v '^INSTRUMENTATION_STATUS_CODE\|^INSTRUMENTATION_STATUS: \(id\|class\|current\|numtests\)=' "$OUT/instrument.txt" |
  cut -c1-400 | head -n 120
echo "decoder restarts in the log: $(grep -c 'replay decoder died, restart' "$OUT/logcat.txt")"
grep -o 'closed while reading: .*' "$OUT/logcat.txt"
if ! grep -q '^OK (3 tests)' "$OUT/instrument.txt"; then
  echo "replay decoder tests FAILED"
  grep -n -E 'FATAL|Fatal signal|TestRunner|died' "$OUT/logcat.txt" | cut -c1-240 | tail -n 40
  exit 1
fi
