#!/usr/bin/env bash
# Downloads the device-replay clips listed in a plan (tools/device/replay.ts
# plan) and checks their sha256 (MT-3, docs/adr/0005-device-lab.md).
# Licences: CC BY 4.0 / CC0 only (checked by the planner). Downloads are
# spaced >= 30 s apart (CLAUDE.md rule 3); clips already present with the
# right hash are not downloaded again. Videos are never committed.
#
#   bash tools/device/fetch-clips.sh <plan.json> <videos-dir>
set -euo pipefail
PLAN=$1
DIR=$2
mkdir -p "$DIR"

n=$(jq length "$PLAN")
downloaded=0
for i in $(seq 0 $((n - 1))); do
  url=$(jq -r ".[$i].url" "$PLAN")
  sha=$(jq -r ".[$i].sha256" "$PLAN")
  file=$(jq -r ".[$i].file" "$PLAN")
  dest="$DIR/$file"
  if [ -f "$dest" ] && echo "$sha  $dest" | sha256sum -c --status; then
    echo "cached $file"
    continue
  fi
  if [ "$downloaded" -gt 0 ]; then sleep 30; fi
  echo "download $file"
  curl -fsSL --retry 4 --retry-delay 30 --retry-all-errors \
    -A "gym-for-everyone-device-lab (open source test runner)" \
    -o "$dest.part" "$url"
  mv "$dest.part" "$dest"
  downloaded=$((downloaded + 1))
  echo "$sha  $dest" | sha256sum -c
done
echo "clips ready: $n (downloaded $downloaded)"
