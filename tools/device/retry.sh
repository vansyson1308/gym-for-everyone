#!/usr/bin/env bash
# retry.sh <command> [args]: runs a DOWNLOAD again when it fails, 4 times at
# most. Never for a test, a build or a measurement: a red one is a finding.
#
# R23: one broken connection ("Premature EOF" from Google's server while one
# of the 16 replay shards fetched the Android image, run 51419761477) made the
# whole Device run red. Every try that failed is named in the job log.
#
#   RETRY_NAME   what the log calls it (default: the command)
set -u
name=${RETRY_NAME:-$*}
n=0
for wait in ${RETRY_WAITS:-10 30 60} end; do
  n=$((n + 1))
  "$@" && exit 0
  rc=$?
  if [ "$wait" = end ]; then break; fi
  echo "::warning title=Tải lại::$name: hỏng (mã $rc, lần $n), thử lại sau $wait giây"
  sleep "$wait"
done
echo "::error title=Không tải được::$name: hỏng $n lần liền (mã $rc)"
exit "$rc"
