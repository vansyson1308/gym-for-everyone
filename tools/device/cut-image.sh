#!/usr/bin/env bash
# Builds the pinned clip-cutting image from tools/device/cut-tools.env
# (R13 part E a) and prints the tool versions inside it.
#
#   bash tools/device/cut-image.sh [tag]      (default tag gfe-cut:pinned)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=/dev/null
source "$HERE/cut-tools.env"
TAG=${1:-gfe-cut:pinned}
docker build --progress=plain -t "$TAG" - << DOCKERFILE
FROM $CUT_BASE_IMAGE
ENV DEBIAN_FRONTEND=noninteractive
# The snapshot archive is HTTPS only and the base image has no CA
# certificates: ca-certificates comes from the current archive first (it
# does not touch the cut bytes).
# Every binary package of the ffmpeg and x264 sources at the recorded
# version (libavcodec, libswscale, … must match ffmpeg, not only ffmpeg).
RUN printf 'Package: src:ffmpeg\\nPin: version %s\\nPin-Priority: 1001\\n\\nPackage: src:x264\\nPin: version %s\\nPin-Priority: 1001\\n' \\
      '$CUT_FFMPEG_VERSION' '$CUT_X264_VERSION' > /etc/apt/preferences.d/gfe-cut \\
 && apt-get update -q \\
 && apt-get install -y -q --no-install-recommends ca-certificates \\
 && apt-get update -q --snapshot $CUT_APT_SNAPSHOT \\
 && apt-get install -y -q --no-install-recommends --snapshot $CUT_APT_SNAPSHOT \\
      ffmpeg=$CUT_FFMPEG_VERSION $CUT_X264_PACKAGE=$CUT_X264_VERSION \\
 && rm -rf /var/lib/apt/lists/*
DOCKERFILE
docker run --rm "$TAG" dpkg-query -W -f '${Package} ${Version} ${Architecture}\n' \
  ffmpeg 'libx264-*' 'libswscale[0-9]*' 'libavcodec[0-9]*' 'libdav1d[0-9]*' 'libvpx[0-9]*'
echo "image $TAG from $CUT_BASE_IMAGE, archive snapshot $CUT_APT_SNAPSHOT"
