#!/usr/bin/env bash
# R12 part D (QC-R11 "Còn hở" 1): what ran a replay shard, for the
# device-replay report: host CPU model and vector instruction sets, host
# threads, the AVD's cores, emulator and system image versions.
#   bash tools/device/runner-info.sh <api level> > runner.json
set -uo pipefail
API=${1:?api level}
SDK=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-/usr/local/lib/android/sdk}}
model=$(lscpu 2> /dev/null | sed -n 's/^Model name:[[:space:]]*//p' | head -1)
flags=$(grep -m1 '^flags' /proc/cpuinfo | tr ' ' '\n' |
  grep -xE 'sse4_2|avx|avx2|fma|f16c|avx512f|avx512bw|avx512vl|avx512_vnni|avx512_bf16|avx512_fp16|avx_vnni|amx_tile|amx_int8|amx_bf16' |
  sort | paste -sd' ' -)
# The emulator package's own revision (`emulator -version` printed nothing
# on the runner in R12, run 49908434142).
emu=$(sed -n 's/^Pkg.Revision=//p' "$SDK/emulator/source.properties" 2> /dev/null)
img=$(sed -n 's/^Pkg.Revision=//p' "$SDK/system-images/android-$API/google_apis/x86_64/source.properties" 2> /dev/null)
cores=$(sed -n 's/^hw.cpu.ncore=//p' "$HOME/.android/avd/test.avd/config.ini" 2> /dev/null | tail -1)
jq -n \
  --arg cpuModel "$model" \
  --arg flags "$flags" \
  --argjson hostThreads "$(nproc)" \
  --arg emulator "${emu:-?}" \
  --arg systemImage "android-$API google_apis x86_64 rev ${img:-?}" \
  --arg avdCores "${cores:-?}" \
  --arg runnerImage "${ImageOS:-?} ${ImageVersion:-?}" \
  '{cpuModel: $cpuModel, flags: $flags, hostThreads: $hostThreads, avdCores: $avdCores, emulator: $emulator, systemImage: $systemImage, runnerImage: $runnerImage}'
