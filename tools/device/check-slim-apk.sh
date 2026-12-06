#!/usr/bin/env bash
# The store APK carries ML Kit fast only (docs/adr/0007-slim-apk.md): no
# MediaPipe library, no .task model, no ML Kit accurate model. Prints the
# APK size for the round log and fails when one of them is inside.
#
#   bash tools/device/check-slim-apk.sh <apk>
set -euo pipefail
APK=$1
bytes=$(stat -c %s "$APK")
echo "APK: $APK, $bytes bytes ($(awk -v b="$bytes" 'BEGIN { printf "%.1f", b / 1048576 }') MiB)"
# MediaPipe Tasks JNI library (libmediapipe_tasks_vision_jni.so), MediaPipe
# .task models (gfe_models/pose_landmarker_*.task), ML Kit accurate pose
# model (mlkit_pose/pose_landmark_detector_full_f16_inf.tflite; the fast one
# is pose_landmark_detector_lite_f16_inf.tflite). ML Kit fast itself ships
# mediapipe-internal.properties (a version file, no code): allowed.
found=$(unzip -l "$APK" | awk '{ print $4 }' \
  | grep -Ei 'mediapipe_tasks|com/google/mediapipe/tasks|\.task$|gfe_models/|pose_landmarker_|pose_landmark_detector_full' || true)
if [ -n "$found" ]; then
  echo "not a slim APK (ADR-0007), found:"
  echo "$found" | head -n 20
  exit 1
fi
# Classes: dex files name them as Lcom/google/mediapipe/...
for dex in $(unzip -l "$APK" | awk '{ print $4 }' | grep -E '^classes[0-9]*\.dex$'); do
  if unzip -p "$APK" "$dex" | grep -aq 'Lcom/google/mediapipe/'; then
    echo "not a slim APK (ADR-0007): $dex has MediaPipe classes"
    exit 1
  fi
done
echo "slim APK: ML Kit fast only"
