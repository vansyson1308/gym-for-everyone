#!/usr/bin/env bash
# Builds the pinned clip-cutting image from tools/device/cut-tools.env
# (R13 part E a) and prints the tool versions inside it.
#
#   bash tools/device/cut-image.sh [tag]      (default tag gfe-cut:pinned)
#
# CUT_IMAGE_TAR=<file.tar.gz>: load the image from that file when it exists
# (an Actions cache of an earlier build, keyed by this script and
# cut-tools.env), otherwise build it and save it there. snapshot.ubuntu.com
# answered 500/503 for whole runs on 17/12 (R14), so the archive is read
# once per pin, not once per run.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=/dev/null
source "$HERE/cut-tools.env"
TAG=${1:-gfe-cut:pinned}
TAR=${CUT_IMAGE_TAR:-}
# Retries of each archive request (apt backs off between them); the image
# content does not depend on them.
APT_NET='-o Acquire::Retries=10 -o Acquire::http::Timeout=60 -o Acquire::https::Timeout=60'

build() {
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
 && apt-get $APT_NET update -q \\
 && apt-get $APT_NET install -y -q --no-install-recommends ca-certificates \\
 && apt-get $APT_NET update -q --snapshot $CUT_APT_SNAPSHOT \\
 && apt-get $APT_NET install -y -q --no-install-recommends --snapshot $CUT_APT_SNAPSHOT \\
      ffmpeg=$CUT_FFMPEG_VERSION $CUT_X264_PACKAGE=$CUT_X264_VERSION \\
 && rm -rf /var/lib/apt/lists/*
DOCKERFILE
}

if [ -n "$TAR" ] && [ -s "$TAR" ]; then
  docker load -i "$TAR"
  docker image inspect "$TAG" > /dev/null
  echo "loaded $TAG from $TAR"
else
  # One more whole attempt when the archive still fails after apt's retries.
  build || { echo "build failed, retrying in 120 s" >&2; sleep 120; build; }
  if [ -n "$TAR" ]; then
    mkdir -p "$(dirname "$TAR")"
    docker save "$TAG" | gzip -1 > "$TAR"
    echo "saved $TAG to $TAR ($(du -h "$TAR" | cut -f1))"
  fi
fi
docker run --rm "$TAG" dpkg-query -W -f '${Package} ${Version} ${Architecture}\n' \
  ffmpeg 'libx264-*' 'libswscale[0-9]*' 'libavcodec[0-9]*' 'libdav1d[0-9]*' 'libvpx[0-9]*'
echo "image $TAG from $CUT_BASE_IMAGE, archive snapshot $CUT_APT_SNAPSHOT"
