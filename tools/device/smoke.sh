#!/usr/bin/env bash
# device-smoke (MT-2, docs/adr/0005-device-lab.md). Runs inside
# reactivecircus/android-emulator-runner with one emulator attached.
#
#   tools/device/smoke.sh <apk> <out-dir> [run-seconds] [screens|measure]
#
# R07 (QC-R06 §6) splits the smoke in two parts, each on its own emulator:
#   screens  1080x2400 phone screen: screenshots of every main screen, a
#            screen recording, a short camera run. Its numbers are not used
#            (the big software-rendered screen and the recorder load the CPU).
#   measure  the 5-minute camera run whose GFE_PERF numbers are reported, on
#            the default AVD with the emulator's simple software camera
#            ("emulated", not the 3D "virtualscene"), no screen recording.
#
# Installs the APK, drives Home → Thử nghiệm → Camera demo → permission →
# Squat → Bắt đầu with Maestro, lets the camera run, then checks that the UI
# still responds (Dừng → results → back) and that Cài đặt → "Chia sẻ nhật
# ký" opens the system share sheet (MT-6). In the screens part the screen is
# 1080x2400 at 420 dpi (a common phone; QC-R05) so screenshots look like a
# phone's. Collects logcat, a screenshot per main screen and per minute, a
# screen recording (screens part), gfxinfo and meminfo at the
# start and end (device-report.md is written by report.ts). Fails on FATAL EXCEPTION, an
# ANR, the app process dying, or a Maestro step failing.
set -uo pipefail

APK=$1
OUT=$2
RUN_SECONDS=${3:-300}
PART=${4:-screens}
PKG=com.gymforeveryone.app
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$OUT/screens" "$OUT/video"
OUT=$(cd "$OUT" && pwd)

status=0
fail() { echo "FAIL: $*" | tee -a "$OUT/failures.txt"; status=1; }

adb wait-for-device
adb shell getprop ro.build.version.release > "$OUT/android-version.txt"
adb shell getprop ro.product.model > "$OUT/device-model.txt"
echo "$PART" > "$OUT/part.txt"
if [ "$PART" = "screens" ]; then
  # A phone-sized screen for the screenshots: the screens AVD runs with
  # -skin 1080x2400 (device.yml); the density is set here.
  adb shell wm density 420
fi
{ adb shell wm size; adb shell wm density; } | tr -d '\r' > "$OUT/screen-size.txt"
if [ "$PART" = "screens" ]; then
  grep -q '1080x2400' "$OUT/screen-size.txt" || fail "screen is not 1080x2400 (see screen-size.txt)"
fi

adb install -r -g "$APK" > "$OUT/install.txt" 2>&1 || fail "adb install"
# -g grants runtime permissions at install time; revoke the camera so the
# flow sees the real permission dialog like a first-time user.
adb shell pm revoke "$PKG" android.permission.CAMERA || true

# A cold-booted emulator's own apps (the launcher) can freeze for a while
# and Android then puts an "isn't responding" dialog over our app, which
# hides the text Maestro waits for (R07, run 47625465708). Hide such system
# dialogs: an ANR is still written to logcat, and an ANR of our own process
# still fails this job (check at the end); others are listed in the report.
adb shell settings put global hide_error_dialogs 1 || true

adb logcat -c
adb logcat -v threadtime > "$OUT/logcat.txt" 2>&1 &
LOGCAT_PID=$!

export MAESTRO_CLI_NO_ANALYTICS=1
# Maestro only writes screenshots inside its own output folder, so flows use
# bare names (takeScreenshot: 01-home) and the PNGs are copied to screens/.
maestro_flow() {
  local flow=$1 name=$2 rc=0
  local mout="$OUT/maestro-$name-out"
  mkdir -p "$mout"
  maestro test --format junit --output "$OUT/maestro-$name.xml" \
    --test-output-dir "$mout" "$HERE/maestro/$flow" > "$OUT/maestro-$name.log" 2>&1 || rc=$?
  find "$mout" "$HERE/maestro" -name '*.png' -exec mv -f {} "$OUT/screens/" \; 2>/dev/null || true
  return $rc
}

app_pid() { adb shell pidof "$PKG" 2>/dev/null | tr -d '\r'; }

T0=$(date +%s)
if ! maestro_flow open-camera-demo.yaml open; then
  fail "Maestro: open camera demo and start (see maestro-open.log)"
fi
T_STARTED=$(date +%s)
echo "$((T_STARTED - T0))" > "$OUT/time-to-active-s.txt"

PID_START=$(app_pid)
adb shell dumpsys meminfo "$PKG" > "$OUT/meminfo-start.txt" 2>&1
adb shell dumpsys gfxinfo "$PKG" reset > /dev/null 2>&1

# Screen recording: screenrecord stops at 180 s, so record in segments.
record_segment() {
  local n=$1 secs=$2
  adb shell screenrecord --time-limit "$secs" --bit-rate 2000000 \
    "/sdcard/gfe-smoke-$n.mp4" > /dev/null 2>&1
}
REC_PID=""
if [ "$PART" = "screens" ]; then
  ( record_segment 1 170; record_segment 2 $((RUN_SECONDS > 170 ? RUN_SECONDS - 170 : 1)) ) &
  REC_PID=$!
fi

elapsed=0
minute=0
while [ "$elapsed" -lt "$RUN_SECONDS" ]; do
  step=$(( RUN_SECONDS - elapsed < 60 ? RUN_SECONDS - elapsed : 60 ))
  sleep "$step"
  elapsed=$((elapsed + step))
  minute=$((minute + 1))
  adb exec-out screencap -p > "$OUT/screens/minute-$(printf %02d "$minute").png" 2>/dev/null
  pid=$(app_pid)
  echo "t=${elapsed}s pid=${pid:-none}" >> "$OUT/heartbeat.txt"
  if [ -z "$pid" ]; then
    fail "app process gone at ${elapsed}s"
    break
  fi
done

if [ -n "$REC_PID" ]; then
  wait "$REC_PID" 2>/dev/null || true
  adb pull /sdcard/gfe-smoke-1.mp4 "$OUT/video/" > /dev/null 2>&1 || true
  adb pull /sdcard/gfe-smoke-2.mp4 "$OUT/video/" > /dev/null 2>&1 || true
fi

adb shell dumpsys gfxinfo "$PKG" > "$OUT/gfxinfo.txt" 2>&1
adb shell dumpsys meminfo "$PKG" > "$OUT/meminfo-end.txt" 2>&1
PID_END=$(app_pid)
[ -n "$PID_START" ] && [ "$PID_START" != "$PID_END" ] && \
  fail "app restarted during the run (pid $PID_START → ${PID_END:-none})"

if ! maestro_flow stop-and-back.yaml stop; then
  fail "Maestro: UI did not respond after the run (see maestro-stop.log)"
fi

# MT-6: share the diagnostics log; the focused window must be the system
# chooser (com.android.intentresolver on Android 14, android before).
if ! maestro_flow share-log.yaml share; then
  fail "Maestro: share log flow (see maestro-share.log)"
fi
adb shell dumpsys window | tr -d '\r' | grep -E 'mCurrentFocus|mFocusedApp' > "$OUT/share-sheet.txt"
if grep -q 'mCurrentFocus=.*Chooser' "$OUT/share-sheet.txt"; then
  echo "share sheet open" >> "$OUT/share-sheet.txt"
else
  fail "share sheet did not open after 'Chia sẻ nhật ký' (see share-sheet.txt)"
fi
adb shell input keyevent KEYCODE_BACK

# R08: the GPU candidate on an emulator without a GPU delegate must fall
# back to CPU and keep running (screens part only; the measure part keeps
# the app's own detector).
if [ "$PART" = "screens" ]; then
  adb shell input keyevent KEYCODE_BACK
  if ! maestro_flow gpu-fallback.yaml gpu; then
    fail "Maestro: GPU candidate camera run (see maestro-gpu.log)"
  fi
  sleep 20
  adb exec-out screencap -p > "$OUT/screens/32-camera-gpu-20s.png" 2>/dev/null
  [ -z "$(app_pid)" ] && fail "app process gone during the GPU candidate run"
  grep -E 'GFE_(DIAG|PERF)' "$OUT/logcat.txt" | grep -E 'gpu-fallback|"delegate":"(gpu|cpu)"' \
    | grep -E 'gpu-fallback|mp-full-gpu' | head -n 5 > "$OUT/gpu-fallback.txt" || true
fi

sleep 2
kill "$LOGCAT_PID" 2>/dev/null || true
adb shell dumpsys activity anr > "$OUT/dumpsys-anr.txt" 2>&1 || true
adb pull /data/anr "$OUT/anr" > /dev/null 2>&1 || true

# Only crashes of our process count (other emulator apps may crash too).
grep -n -A1 "FATAL EXCEPTION" "$OUT/logcat.txt" > "$OUT/fatal.txt"
grep -q "Process: $PKG," "$OUT/fatal.txt" && fail "FATAL EXCEPTION in $PKG"
grep -nE "ANR in $PKG( |\$)" "$OUT/logcat.txt" > "$OUT/anr.txt" && fail "ANR in logcat"

# device-report.md is written by tools/device/report.ts in the next CI step.
exit $status
