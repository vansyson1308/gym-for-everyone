#!/usr/bin/env bash
# sdk-packages.sh <api level>: the emulator and the Android image (1.5 GB) for
# an emulator job, before android-emulator-runner asks for them. The action
# downloads them without a second try; what is installed it leaves alone.
set -euo pipefail
API=$1
HERE=$(cd "$(dirname "$0")" && pwd)
export ANDROID_HOME
IMAGE="system-images;android-$API;google_apis;x86_64"
export SDKMANAGER="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"

# `yes` dies of SIGPIPE when sdkmanager is done; that is no failure.
(set +o pipefail; yes | "$SDKMANAGER" --licenses > /dev/null)
# Half a download is thrown away first, so that a new try starts clean.
# shellcheck disable=SC2016
RETRY_NAME="$IMAGE" "$HERE/retry.sh" bash -c '
  rm -rf "$ANDROID_HOME/.temp" "$ANDROID_HOME/.downloadIntermediates"
  "$SDKMANAGER" --install "$@" --channel=0 > /dev/null' \
  sdkmanager emulator platform-tools "platforms;android-$API" "$IMAGE"
test -s "$ANDROID_HOME/${IMAGE//;//}/system.img"
echo "Android image ready: $IMAGE"
