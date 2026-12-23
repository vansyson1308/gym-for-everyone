#!/usr/bin/env bash
# Saves the system's ANR traces (/data/anr/anr_*) into <out-dir>/anr, so an
# ANR in device-smoke can be read thread by thread later (QC-R22 4.4).
#
#   bash tools/device/anr-traces.sh <out-dir>
#
# The trace files belong to the system user and the adb shell user cannot
# read them, so a plain `adb pull /data/anr` is not enough. adbd has to run as
# root first (developer.android.com, "ANRs", "Pull a traces file"); the
# google_apis emulator image of device.yml allows that, a Google Play image
# or a phone does not. Run it last: `adb root` restarts adbd.
#
# Always prints one line for the job log, also when there was no ANR, so
# every run shows that the traces could have been read. Never fails: the ANR
# itself is what fails the job (smoke.sh).
set -uo pipefail

OUT=$1
START=/data/local/tmp/gfe-run-start

# The emulator may be gone; no adb call may hang the job.
adb_t() { timeout "${ADB_TIMEOUT:-15}" adb "$@"; }
adb_uid() { adb_t shell id -u 2> /dev/null | tr -d '\r'; }

adb_t root > /dev/null 2>&1
for _ in 1 2 3 4 5; do
  adb_t wait-for-device > /dev/null 2>&1
  uid=$(adb_uid)
  [ "$uid" = 0 ] && break
  sleep "${ADB_RETRY_S:-2}"
done

if [ "$uid" != 0 ]; then
  echo "ANR traces: NOT saved, adb is not root (uid ${uid:-unknown})"
  exit 0
fi
on_device=$(adb_t shell ls /data/anr 2> /dev/null | tr -d '\r' | grep -c .)
# Those from before the run belong to the emulator's own start (its launcher
# can freeze at boot, R07); smoke.sh touches $START when it begins (R23).
in_run=$(adb_t shell find /data/anr -type f -newer "$START" 2> /dev/null | tr -d '\r' | grep -c .)
[ "$on_device" -gt 0 ] && timeout 60 adb pull /data/anr "$OUT/anr" > /dev/null 2>&1
saved=$(find "$OUT/anr" -type f -size +0c 2> /dev/null | wc -l)
echo "ANR traces: $in_run from this run, $((on_device - in_run)) from before it, $saved saved (adb is root)"
