#!/usr/bin/env bash
# Fails when a built APK still registers Google's datatransport upload
# backend (CLAUDE.md rule 5: no analytics/telemetry; ML Kit and MediaPipe
# Tasks log usage through it). The app manifest removes the registration;
# this checks the merged manifest inside the APK.
# Usage: tools/device/check-no-telemetry.sh <app.apk>
set -euo pipefail
apk="${1:?usage: check-no-telemetry.sh <app.apk>}"
aapt2="$(ls -d "${ANDROID_HOME:-$ANDROID_SDK_ROOT}"/build-tools/*/aapt2 | sort -V | tail -1)"
manifest="$("$aapt2" dump xmltree --file AndroidManifest.xml "$apk")"
if ! grep -q 'TransportBackendDiscovery' <<<"$manifest"; then
  echo "note: no datatransport service in $apk"
fi
if grep -q 'CctBackendFactory' <<<"$manifest"; then
  echo "error: $apk registers the datatransport 'cct' upload backend (telemetry)" >&2
  exit 1
fi
echo "ok: no telemetry backend registered in $apk"
