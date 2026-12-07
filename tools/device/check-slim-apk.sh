#!/usr/bin/env bash
# The store APK carries MediaPipe Pose Landmarker full only
# (docs/adr/0007-slim-apk.md, R10; ADR-0006 round 4 chain mp-full GPU → CPU):
# the MediaPipe Tasks library and the full .task model, no lite model, no ML
# Kit. Prints the APK size for the round log and fails when the full model or
# the MediaPipe library is missing, or when a left-out detector is inside.
#
#   bash tools/device/check-slim-apk.sh <apk>
set -euo pipefail
APK=$1
bytes=$(stat -c %s "$APK")
echo "APK: $APK, $bytes bytes ($(awk -v b="$bytes" 'BEGIN { printf "%.1f", b / 1048576 }') MiB)"
files=$(unzip -l "$APK" | awk '{ print $4 }')
# Required: the full model (gfe_models/pose_landmarker_full.task) and the
# MediaPipe Tasks JNI library.
missing=""
echo "$files" | grep -qx 'assets/gfe_models/pose_landmarker_full.task' || missing="$missing assets/gfe_models/pose_landmarker_full.task"
echo "$files" | grep -Eq '^lib/[^/]+/libmediapipe_tasks_vision_jni\.so$' || missing="$missing lib/*/libmediapipe_tasks_vision_jni.so"
if [ -n "$missing" ]; then
  echo "not the store APK (ADR-0007), missing:$missing"
  exit 1
fi
# Left out: the lite model and every ML Kit pose model (mlkit_pose/, both
# the fast pose_landmark_detector_lite and the accurate ..._full).
found=$(echo "$files" | grep -Ei 'pose_landmarker_lite|mlkit_pose/|pose_landmark_detector_' || true)
if [ -n "$found" ]; then
  echo "not the store APK (ADR-0007), found:"
  echo "$found" | head -n 20
  exit 1
fi
# Classes: dex files name them as Lcom/google/mlkit/vision/pose/...
for dex in $(echo "$files" | grep -E '^classes[0-9]*\.dex$'); do
  if unzip -p "$APK" "$dex" | grep -aq 'Lcom/google/mlkit/vision/pose/'; then
    echo "not the store APK (ADR-0007): $dex has ML Kit pose classes"
    exit 1
  fi
done
echo "store APK: MediaPipe full only"
