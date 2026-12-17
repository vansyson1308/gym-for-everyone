#!/usr/bin/env bash
# Holdout meter (R14 part C, QC-R13 contract): takes exactly the two
# contract paths of <ref> into <dest> and merges them into this checkout
# (tools/device/holdout.ts merge); never committed. Prints the ref's commit.
#
#   bash tools/device/holdout-fetch.sh <ref> <dest>
set -euo pipefail
REF=$1
DEST=$2
# A branch, tag or commit name only (no options, no ranges).
if ! [[ "$REF" =~ ^[A-Za-z0-9][A-Za-z0-9._/-]*$ ]] || [[ "$REF" == *..* ]]; then
  echo "bad ref name"
  exit 1
fi
git fetch --no-tags --depth 1 origin "$REF"
sha=$(git rev-parse FETCH_HEAD)
rm -rf "$DEST"
mkdir -p "$DEST"
git archive FETCH_HEAD -- tools/fixtures/manifest.holdout-v3.yaml holdout/v3/labels |
  tar -x -C "$DEST"
yarn tsx tools/device/holdout.ts merge "$DEST"
echo "holdout_sha=$sha"
