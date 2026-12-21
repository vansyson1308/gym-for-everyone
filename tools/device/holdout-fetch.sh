#!/usr/bin/env bash
# Holdout meter (R14 part C, QC-R13 contract; any sealed version since R17):
# takes exactly the two contract paths of sealed version <version> from
# <ref> into <dest> and merges them into this checkout
# (tools/device/holdout.ts merge); never committed. Prints the ref's commit.
#
#   bash tools/device/holdout-fetch.sh <ref> <dest> <version>
#
# <version>: v<number> (v3, v4, ...). The two paths are
#   tools/fixtures/manifest.holdout-<version>.yaml
#   holdout/<version>/labels
set -euo pipefail
REF=${1:-}
DEST=${2:-}
VERSION=${3:-}
# A branch, tag or commit name only (no options, no ranges).
if ! [[ "$REF" =~ ^[A-Za-z0-9][A-Za-z0-9._/-]*$ ]] || [[ "$REF" == *..* ]]; then
  echo "bad ref name"
  exit 1
fi
if [ -z "$DEST" ]; then
  echo "usage: holdout-fetch.sh <ref> <dest> <version>"
  exit 1
fi
# Checked before anything is fetched; the paths are built only from it.
if ! [[ "$VERSION" =~ ^v[0-9]+$ ]]; then
  echo "bad holdout version"
  exit 1
fi
git fetch --no-tags --depth 1 origin "$REF"
sha=$(git rev-parse FETCH_HEAD)
rm -rf "$DEST"
mkdir -p "$DEST"
git archive FETCH_HEAD -- "tools/fixtures/manifest.holdout-${VERSION}.yaml" "holdout/${VERSION}/labels" |
  tar -x -C "$DEST"
yarn tsx tools/device/holdout.ts merge "$DEST" "$VERSION"
echo "holdout_sha=$sha"
