# shellcheck shell=bash
# maestro_flow <flow.yaml> <name>, for smoke.sh (sets $OUT and $HERE).
#
# Runs one Maestro flow. Maestro only writes screenshots inside its own output
# folder, so flows use bare names (takeScreenshot: 01-home) and the PNGs are
# copied to screens/.
#
# R23: every `maestro test` starts its driver on the device on a port picked
# at random; when something on the device already uses that port the driver
# dies ("Failed to bind … Address already in use") and Maestro gives up two
# minutes later without having done one step (device-smoke of 071b9e4,
# 23/12/2026). Only that is tried again, once: a flow that did start has
# written commands.json, and its failure is the app's and stays one.
maestro_flow() {
  local flow=$1 name=$2 rc=0 try mout
  mout="$OUT/maestro-$name-out"
  for try in 1 2; do
    rc=0
    mkdir -p "$mout"
    maestro test --format junit --output "$OUT/maestro-$name.xml" \
      --test-output-dir "$mout" "$HERE/maestro/$flow" > "$OUT/maestro-$name.log" 2>&1 || rc=$?
    if [ "$rc" -eq 0 ] || [ -n "$(find "$mout" -name commands.json)" ]; then break; fi
    if [ "$try" -eq 1 ]; then
      echo "Maestro's own driver did not start for '$name' (no step ran): starting it again" |
        tee -a "$OUT/maestro-restarts.txt"
      cp "$OUT/maestro-$name.xml" "$OUT/maestro-$name-try1.xml" 2> /dev/null || true
    fi
  done
  find "$mout" "$HERE/maestro" -name '*.png' -exec mv -f {} "$OUT/screens/" \; 2> /dev/null || true
  return $rc
}
