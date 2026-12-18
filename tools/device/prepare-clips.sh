#!/usr/bin/env bash
# Prepares the device-replay clips of a plan (tools/device/replay.ts plan;
# MT-3, docs/adr/0005-device-lab.md):
#   1. downloads each source video once (several clips share a 1-2 GB MM-Fit
#      session video), >= 30 s after the previous download (CLAUDE.md rule 3),
#      and checks its sha256;
#   2. cuts every clip of that source to its scored window with ffmpeg,
#      scaled to fit 640x640 like the camera's VGA analysis frames, H.264
#      CRF 18, no audio, x264 without assembly (replayLib CUT_SPEC; change
#      both together; ADR-0023);
#   3. deletes the source and writes clips.sha256 for later verification.
# Incremental (R08): <clips-dir> may hold clips of an earlier plan (the
# workflow restores the last cache by key prefix). cuts.txt records how each
# clip was cut (file, source sha256, start, end, cut spec); a source whose
# clips are all present and cut the same way is not downloaded again, and
# clips no longer in the plan are deleted. Changing one window then needs
# one download, not all of them (Mendeley 502 for 6+ minutes, R08).
# R11 part D (report only): plan entries with `degrade` are made after the
# cuts from the cut clip <clipId>.mp4 with the entry's ffmpeg -vf chain
# (replayLib DEGRADE_PROFILES), same H.264 settings, no download; recorded
# in cuts.txt with spec "<cut spec>+<profile>:<vf>" and re-made when the
# clean clip is cut again.
# Licences are checked by the planner (CC0, CC BY, public domain only).
# Videos are never committed nor uploaded as artifacts.
# R13 part E a: with CUT_IMAGE set (tools/device/cut-image.sh), ffmpeg runs
# in that pinned image instead of the runner's, and the workflow checks the
# result against tools/device/clips.sha256 (check-clip-digests.sh).
#
#   bash tools/device/prepare-clips.sh <plan.json> <clips-dir> <work-dir>
#   ALLOW_MISSING_SOURCES=1 bash tools/device/prepare-clips.sh ...
#     (Test Lab only) a source that still fails after the retries is
#     listed in <clips-dir>/missing-sources.txt and skipped; the workflow
#     then prunes the plan (replay.ts prune) and does not cache the set.
#   bash tools/device/prepare-clips.sh --verify <plan.json> <clips-dir>
# R14 part C (holdout meter): with GEN_B_DIR set, every clean clip is also
# re-encoded once more, from the generation A clip, by the runner's own
# ffmpeg (not the pinned image) into GEN_B_DIR, with the same encoder
# settings: generation B, a second-generation encode (as a re-upload would
# make). It does not depend on the runner's ffmpeg differing from the
# pinned one: the R14 rehearsal found the ubuntu26 runner ships the same
# ffmpeg build, and cutting the source again gave the generation A bytes
# for 20 of 24 clips. Degraded B clips come from the B clean clips.
# GEN_B_DIR must start empty (no reuse).
set -euo pipefail

if [ "${1:-}" = "--verify" ]; then
  PLAN=$2
  DIR=$3
  (cd "$DIR" && sha256sum -c --quiet clips.sha256)
  for f in $(jq -r '.[].file' "$PLAN" | sort -u); do
    [ -s "$DIR/$f" ] || { echo "missing clip $f"; exit 1; }
  done
  echo "clips verified: $(jq -r '.[].file' "$PLAN" | sort -u | wc -l)"
  exit 0
fi

PLAN=$1
DIR=$2
WORK=$3
mkdir -p "$DIR" "$WORK"
# Keep in step with replayLib CUT_SPEC (a change there changes every cut).
SPEC="fit640-h264-crf18-noaudio-noasm-v2"
# R15 (ADR-0023): byte-reproducible cuts on any runner CPU. x264 without its
# assembly (`no-asm`) and a fixed thread count, so the bytes depend neither
# on the CPU's vector instructions (AVX-512 and AVX2 gave other bytes, R14)
# nor on the number of cores; ffmpeg's own SIMD is off too (`-cpuflags 0`:
# decoders, scaler and filters run their C code). Slower, same quality.
CUT_GLOBAL=(-nostdin -loglevel error -cpuflags 0 -y)
CUT_ENCODE=(-c:v libx264 -preset veryfast -crf 18 -x264-params no-asm=1:threads=4
  -pix_fmt yuv420p -movflags +faststart)
CUTS="$DIR/cuts.txt"
touch "$CUTS"
rm -f "$DIR/missing-sources.txt"
# What a clip of the plan must be: "file sha start end spec".
want() {
  jq -r --arg u "$1" --arg s "$SPEC" \
    '[.[] | select(.url == $u and .degrade == null)] | unique_by(.file)[]
     | "\(.file) \(.sha256) \(.cut.startS // "null") \(.cut.endS // "null") \($s)"' "$PLAN"
}
# Drop clips (and their records) that the plan no longer has.
keep=$(jq -r '.[].file' "$PLAN" | sort -u)
for f in "$DIR"/*.mp4; do
  [ -e "$f" ] || continue
  b=$(basename "$f")
  grep -qxF "$b" <<< "$keep" || { rm -f "$f"; echo "drop $b"; }
done
grep -F -f <(sed 's/$/ /' <<< "$keep") "$CUTS" > "$CUTS.tmp" || true
mv "$CUTS.tmp" "$CUTS"

# R14: every run that cuts or degrades a clip leaves <work>/cut-this-run, so
# the workflow saves a partial set only when it holds new cuts (each partial
# save is ~2 GB of the repository's 10 GB Actions cache).
# R14: with CLIP_DIGESTS (the committed table), a cached clip whose bytes
# differ from its table line loses its record, so it is cut again. A set
# restored by key prefix can hold clips cut before the pinned image (R13);
# their records look current but their bytes are not, and reusing them only
# fails the digest check after every run. Clips the table does not list are
# left to the digest check.
if [ -n "${CLIP_DIGESTS:-}" ]; then
  for f in "$DIR"/*.mp4; do
    [ -e "$f" ] || continue
    b=$(basename "$f")
    want=$(awk -v f="$b" '$1 !~ /^#/ && $2 == f { print $1 }' "$CLIP_DIGESTS")
    [ -n "$want" ] || continue
    if ! grep -qxF "$(sha256sum -- "$f" | cut -d' ' -f1)" <<< "$want"; then
      rm -f "$f"
      grep -v "^$b " "$CUTS" > "$CUTS.tmp" || true
      mv "$CUTS.tmp" "$CUTS"
      echo "stale $b (digest differs from the table)"
    fi
  done
fi

# Bootstrap (caches saved before cuts.txt existed): a clip with no record is
# adopted when it is a whole source file (nothing to cut differently) or its
# length matches the planned cut within 0.15 s. A changed window changes the
# length, so it is cut again.
need_ffmpeg() {
  [ -n "${CUT_IMAGE:-}" ] && [ -z "${GEN_B_DIR:-}" ] && return
  command -v ffmpeg > /dev/null || { sudo apt-get update -q && sudo apt-get install -y -q ffmpeg; }
}
if [ -n "${GEN_B_DIR:-}" ]; then
  mkdir -p "$GEN_B_DIR"
  if ls "$GEN_B_DIR"/*.mp4 > /dev/null 2>&1; then
    echo "GEN_B_DIR must start empty"
    exit 1
  fi
fi
# The encoder that cuts: the pinned image when CUT_IMAGE is set (paths are
# relative to the working directory, mounted at the same place).
cut_ffmpeg() {
  if [ -n "${CUT_IMAGE:-}" ]; then
    docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:$PWD" -w "$PWD" \
      "$CUT_IMAGE" ffmpeg "$@"
  else
    ffmpeg "$@"
  fi
}
# R12 part D (QC-R11 "Còn hở" 1): the landmarks follow the clip bytes, and
# the bytes follow the encoder build that cut them. Record, once per run
# that cuts, which build and which runner did (kept in the clip cache).
recorded_tools=0
record_tools() {
  [ "$recorded_tools" = 1 ] && return
  recorded_tools=1
  {
    echo "# cut $(date -u +%FT%TZ) on ${ImageOS:-?} ${ImageVersion:-?}, $(uname -m), $(lscpu 2> /dev/null | sed -n 's/^Model name:[[:space:]]*//p' | head -1)"
    if [ -n "${CUT_IMAGE:-}" ]; then
      echo "# in image $CUT_IMAGE ($(docker image inspect -f '{{.Id}}' "$CUT_IMAGE"))"
      docker run --rm "$CUT_IMAGE" dpkg-query -W -f '${Package} ${Version} ${Architecture}\n' ffmpeg 'libx264-*' 'libswscale[0-9]*' 'libavcodec[0-9]*' 2> /dev/null || true
    else
      dpkg-query -W -f '${Package} ${Version} ${Architecture}\n' ffmpeg 'libx264-*' 'libswscale[0-9]*' 'libavcodec[0-9]*' 2> /dev/null || true
    fi
  } >> "$DIR/cut-tools.txt"
}
unrecorded=0
for f in "$DIR"/*.mp4; do
  [ -e "$f" ] || continue
  grep -q "^$(basename "$f") " "$CUTS" || unrecorded=1
done
[ "$unrecorded" = 1 ] && need_ffmpeg
if command -v ffprobe > /dev/null; then
  jq -r --arg s "$SPEC" '[.[] | select(.degrade == null)] | unique_by(.file)[]
    | "\(.file) \(.sha256) \(.cut.startS // "null") \(.cut.endS // "null") \($s)"' "$PLAN" |
    while read -r file sha start end spec; do
      [ -s "$DIR/$file" ] || continue
      grep -q "^$file " "$CUTS" && continue
      d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$DIR/$file" 2> /dev/null || echo 0)
      if [ "$start" = null ] ||
        [ "$(echo "x = $d - ($end - $start); if (x < 0) x = -x; x <= 0.15" | bc -l)" = 1 ]; then
        echo "$file $sha $start $end $spec" >> "$CUTS"
        echo "adopt $file (${d} s)"
      fi
    done
fi

downloaded=0
reused=0
for url in $(jq -r '.[].url' "$PLAN" | sort -u); do
  sha=$(jq -r --arg u "$url" '[.[] | select(.url == $u)][0].sha256' "$PLAN")
  src="$WORK/source"
  ready=1
  while read -r line; do
    file=${line%% *}
    if [ ! -s "$DIR/$file" ] || ! grep -qxF "$line" "$CUTS"; then ready=0; fi
  done < <(want "$url")
  if [ "$ready" = 1 ]; then
    reused=$((reused + 1))
    continue
  fi
  # Cut again from scratch: a stale clip must not survive a failed download,
  # nor a degraded version of it (R11).
  while read -r line; do
    file=${line%% *}
    for f in "$file" $(jq -r --arg c "${file%.mp4}" \
      '[.[] | select(.degrade != null and .clipId == $c)] | unique_by(.file)[] | .file' "$PLAN"); do
      rm -f "$DIR/$f"
      grep -v "^$f " "$CUTS" > "$CUTS.tmp" || true
      mv "$CUTS.tmp" "$CUTS"
    done
  done < <(want "$url")
  need_ffmpeg
  record_tools
  if [ "$downloaded" -gt 0 ]; then sleep 30; fi
  # A host can be down for minutes (Zenodo 504, R07): 6 retries 60 s apart.
  # A host can also answer 200 with something else than the file (R09: a
  # Mendeley body that failed the checksum after ~30 downloads): logged,
  # then tried again after a longer pause, at most SHA_RETRIES times.
  got=0
  for attempt in $(seq 1 "${SHA_RETRIES:-3}"); do
    if [ "$attempt" -gt 1 ]; then sleep "${SHA_RETRY_DELAY:-180}"; fi
    echo "download $url (attempt $attempt)"
    if ! curl -fsSL --retry "${CLIP_RETRIES:-6}" --retry-delay 60 --retry-all-errors \
      -A "gym-for-everyone-device-lab (open source test runner)" \
      -o "$src" "$url"; then
      rm -f "$src"
      break
    fi
    if echo "$sha  $src" | sha256sum -c --quiet; then
      got=1
      break
    fi
    echo "checksum mismatch: $(stat -c %s "$src") bytes, $(file -b "$src" | cut -c1-80)"
    rm -f "$src"
  done
  downloaded=$((downloaded + 1))
  if [ "$got" != 1 ]; then
    if [ "${ALLOW_MISSING_SOURCES:-}" = "1" ]; then
      echo "skip source (download failed): $url" | tee -a "$DIR/missing-sources.txt"
      continue
    fi
    echo "download failed: $url"
    exit 1
  fi
  # One line per clip file of this source: file start end ("null" = whole).
  jq -r --arg u "$url" \
    '[.[] | select(.url == $u and .degrade == null)] | unique_by(.file)[]
     | "\(.file) \(.cut.startS // "null") \(.cut.endS // "null")"' "$PLAN" |
    while read -r file start end; do
      args=()
      if [ "$start" != "null" ]; then
        args=(-ss "$start" -t "$(echo "$end - $start" | bc -l)")
      fi
      cut_ffmpeg "${CUT_GLOBAL[@]}" "${args[@]}" -i "$src" -an \
        -vf "scale=w='min(640,iw)':h='min(640,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2" \
        "${CUT_ENCODE[@]}" "$DIR/$file"
      if [ -n "${GEN_B_DIR:-}" ]; then
        ffmpeg -nostdin -loglevel error -y -i "$DIR/$file" -an \
          -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p -movflags +faststart \
          "$GEN_B_DIR/$file"
      fi
      grep -v "^$file " "$CUTS" > "$CUTS.tmp" || true
      echo "$file $sha $start $end $SPEC" >> "$CUTS.tmp"
      mv "$CUTS.tmp" "$CUTS"
      touch "$WORK/cut-this-run"
      echo "cut $file ${start}-${end}"
    done
  rm -f "$src"
done

# R11 part D: degraded versions from the cut clips (no download).
degraded=0
while IFS=$'\t' read -r file clip sha start end profile vf; do
  line="$file $sha $start $end $SPEC+$profile:$vf"
  if [ -s "$DIR/$file" ] && grep -qxF "$line" "$CUTS"; then continue; fi
  if [ ! -s "$DIR/$clip.mp4" ]; then
    if [ "${ALLOW_MISSING_SOURCES:-}" = "1" ]; then continue; fi
    echo "no clean clip $clip.mp4 for $file"
    exit 1
  fi
  need_ffmpeg
  record_tools
  cut_ffmpeg "${CUT_GLOBAL[@]}" -i "$DIR/$clip.mp4" -an -vf "$vf" \
    "${CUT_ENCODE[@]}" "$DIR/$file"
  if [ -n "${GEN_B_DIR:-}" ]; then
    ffmpeg -nostdin -loglevel error -y -i "$GEN_B_DIR/$clip.mp4" -an -vf "$vf" \
      -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p -movflags +faststart \
      "$GEN_B_DIR/$file"
  fi
  grep -v "^$file " "$CUTS" > "$CUTS.tmp" || true
  echo "$line" >> "$CUTS.tmp"
  mv "$CUTS.tmp" "$CUTS"
  degraded=$((degraded + 1))
  touch "$WORK/cut-this-run"
  echo "degrade $file ($profile)"
done < <(jq -r '[.[] | select(.degrade != null)] | unique_by(.file)[]
  | [.file, .clipId, .sha256, (.cut.startS // "null" | tostring), (.cut.endS // "null" | tostring), .degrade.profile, .degrade.vf] | @tsv' "$PLAN")
[ "$degraded" -gt 0 ] && echo "degraded clips made: $degraded"

ls "$DIR"/*.mp4 > /dev/null 2>&1 || { echo "no clip was prepared"; exit 1; }
(cd "$DIR" && sha256sum -- *.mp4 > clips.sha256)
if [ -n "${GEN_B_DIR:-}" ]; then
  (cd "$GEN_B_DIR" && sha256sum -- *.mp4 > clips.sha256)
  same=$(LC_ALL=C join <(LC_ALL=C sort -k2 "$DIR/clips.sha256" | awk '{print $2, $1}') \
    <(LC_ALL=C sort -k2 "$GEN_B_DIR/clips.sha256" | awk '{print $2, $1}') |
    awk '$2 == $3' | wc -l)
  total=$(wc -l < "$GEN_B_DIR/clips.sha256")
  echo "generation B: $same of $total clips byte-identical to generation A"
  {
    echo "# generation B: runner ffmpeg on ${ImageOS:-?} ${ImageVersion:-?}, $(uname -m), $(grep -m1 'model name' /proc/cpuinfo | cut -d: -f2- | sed 's/^ *//')"
    echo "# re-encoded from the generation A clean clips; byte-identical to A: $same of $total"
    dpkg-query -W -f '${Package} ${Version} ${Architecture}\n' ffmpeg 'libx264-*' 'libswscale[0-9]*' 'libavcodec[0-9]*' 2> /dev/null || true
  } > "$GEN_B_DIR/cut-tools.txt"
fi
echo "clips ready: $(ls "$DIR"/*.mp4 | wc -l) from $downloaded sources downloaded, $reused reused"
