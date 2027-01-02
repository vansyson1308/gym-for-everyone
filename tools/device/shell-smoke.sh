#!/usr/bin/env bash
# Android app smoke test (R33, docs/adr/0037-android-package.md). Runs inside
# reactivecircus/android-emulator-runner with one emulator attached
# (.github/workflows/android-shell.yml):
#
#   tools/device/shell-smoke.sh <debug.apk> <release.apk> <out-dir>
#
# The debug APK first (page driven through the WebView's DevTools socket,
# the camera dialog through uiautomator), then the release APK (R8, signed
# with a throwaway key): two signatures, so the first is uninstalled. Both
# parts always run; the job fails when either does.
set -uo pipefail
DEBUG_APK=$1
RELEASE_APK=$2
OUT=$3
PKG=com.gymforeveryone.web
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$OUT"

status=0
adb wait-for-device
adb uninstall "$PKG" > /dev/null 2>&1 || true
yarn tsx "$HERE/shell-smoke.ts" debug "$DEBUG_APK" "$OUT/debug" || status=1
adb uninstall "$PKG" > /dev/null 2>&1 || true
yarn tsx "$HERE/shell-smoke.ts" release "$RELEASE_APK" "$OUT/release" || status=1
exit $status
