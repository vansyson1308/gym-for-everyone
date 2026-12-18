#!/usr/bin/env bash
# R14 diagnosis (temporary, cut-tools.yml job `diagnose`): which step of a
# degraded cut depends on the runner's CPU. For the s001 push-up clip and
# the `dark` and `blur` profiles, prints the CPU, x264's detected
# capabilities, the md5 of the decoded clip and of the filter output alone
# (no encoder), and the sha256 of the encoded clip for several encoder
# settings, next to the committed table digest. Numbers only.
#
#   bash tools/device/cut-diagnose.sh <clips-dir> <image>   (image "-": local ffmpeg)
set -euo pipefail
DIR=$1
IMG=$2
HERE=$(cd "$(dirname "$0")" && pwd)
TABLE=$HERE/clips.sha256
CLIP=pushup-mendeley-s001-bad-side
IN="$DIR/$CLIP.mp4"
OUT="$DIR/diag.mp4"
ff() {
  if [ "$IMG" = "-" ]; then
    ffmpeg -nostdin "$@"
  else
    docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:$PWD" -w "$PWD" "$IMG" ffmpeg -nostdin "$@"
  fi
}
enc() {
  ff -loglevel error -y "$@" "$OUT" > /dev/null
  sha256sum "$OUT" | cut -c1-16
}
md5() { ff -loglevel error "$@" -f md5 - | sed 's/^MD5=//' | cut -c1-16; }
X264='-c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p -movflags +faststart'

echo "### $(lscpu | sed -n 's/^Model name:[[:space:]]*//p' | head -1), nproc $(nproc)"
echo
echo "- avx512f: $(grep -m1 -o -w avx512f /proc/cpuinfo || echo no); avx2: $(grep -m1 -o -w avx2 /proc/cpuinfo || echo no)"
caps=$(ff -loglevel info -y -i "$IN" -an -frames:v 1 $X264 "$OUT" 2>&1 | grep -o 'using cpu capabilities:.*' || true)
echo "- x264 $caps"
echo "- clean clip $(sha256sum "$IN" | cut -c1-16), table $(awk -v f="$CLIP.mp4" '$2 == f { print substr($1, 1, 16) }' "$TABLE")"
echo "- decoded md5 $(md5 -i "$IN" -an), with -cpuflags 0 $(md5 -cpuflags 0 -i "$IN" -an)"
echo
echo "| profile | table | filter md5 | filter md5, -cpuflags 0 | encoded | -threads 1 | -cpuflags 0 | x264 no-asm |"
echo "|---|---|---|---|---|---|---|---|"
for profile in dark blur; do
  file="$CLIP.$profile.mp4"
  vf=$(jq -r --arg f "$file" '[.[] | select(.file == $f)][0].degrade.vf' .cache/replay/full.json)
  table=$(awk -v f="$file" '$2 == f { print substr($1, 1, 16) }' "$TABLE")
  # shellcheck disable=SC2086
  row="| $profile | $table | $(md5 -i "$IN" -an -vf "$vf") | $(md5 -cpuflags 0 -i "$IN" -an -vf "$vf")"
  # shellcheck disable=SC2086
  row="$row | $(enc -i "$IN" -an -vf "$vf" $X264)"
  # shellcheck disable=SC2086
  row="$row | $(enc -i "$IN" -an -vf "$vf" $X264 -threads 1)"
  # shellcheck disable=SC2086
  row="$row | $(enc -cpuflags 0 -i "$IN" -an -vf "$vf" $X264)"
  # shellcheck disable=SC2086
  row="$row | $(enc -i "$IN" -an -vf "$vf" $X264 -x264-params no-asm=1) |"
  echo "$row"
done
rm -f "$OUT"
