#!/usr/bin/env bash
# Checks every clip of a plan against the committed digest table
# tools/device/clips.sha256 (R13 part E a): a clip whose bytes differ from
# the table, or that the table does not list, fails the job. The table
# holds digests only; no video is stored anywhere.
#
#   bash tools/device/check-clip-digests.sh <plan.json> <clips-dir>
# A changed or new clip: take its line from the job log (printed below) or
# from the clips.sha256 in the device-replay artifact, and update the table
# in the same change as the plan.
# R14: a clip may have more than one line, one per runner CPU model whose
# cut gave other bytes (the degraded `dark` and `blur` clips; see the
# comment in the table). Any listed digest is accepted; lines starting with
# `#` are comments.
# R15 (ADR-0023): CLIP_DIGESTS_CANDIDATE=1 (Device workflow_dispatch input
# `candidate_digests` only) reports instead of failing and prints every
# clip as a candidate table line ("candidate: <sha256>  <clip>"). Used once
# when the cut changes, so device-replay can check the new clips' landmarks
# and gates before their digests go into the table. A pull request or push
# never sets it.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
# GFE_CLIP_DIGESTS: another table, for the tests only.
TABLE=${GFE_CLIP_DIGESTS:-$HERE/clips.sha256}
PLAN=$1
DIR=$2
bad=0
n=0
for f in $(jq -r '.[].file' "$PLAN" | sort -u); do
  n=$((n + 1))
  want=$(awk -v f="$f" '$1 !~ /^#/ && $2 == f { print $1 }' "$TABLE")
  if [ ! -s "$DIR/$f" ]; then
    echo "missing clip $f"
    bad=$((bad + 1))
    continue
  fi
  got=$(sha256sum -- "$DIR/$f" | cut -d' ' -f1)
  if [ -z "$want" ]; then
    echo "not in the table: $got  $f"
    bad=$((bad + 1))
  elif ! grep -qxF "$got" <<< "$want"; then
    echo "digest differs: $f table $(echo $want), cut $got"
    bad=$((bad + 1))
  fi
done
if [ "${CLIP_DIGESTS_CANDIDATE:-}" = "1" ]; then
  echo "candidate run (not a pass): $bad of $n differ from or are missing in tools/device/clips.sha256"
  for f in $(jq -r '.[].file' "$PLAN" | sort -u); do
    [ -s "$DIR/$f" ] && echo "candidate: $(sha256sum -- "$DIR/$f" | cut -d' ' -f1)  $f"
  done
  exit 0
fi
if [ "$bad" -gt 0 ]; then
  echo "clip digests: $bad of $n differ from tools/device/clips.sha256"
  exit 1
fi
echo "clip digests: $n of $n match tools/device/clips.sha256"
