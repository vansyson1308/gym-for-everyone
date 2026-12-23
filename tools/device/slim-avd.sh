#!/usr/bin/env bash
# Makes the snapshot of a new AVD small (R23, docs/adr/0036-actions-cache.md).
# The runner's emulator saves 4 GB of guest memory when it stops; most of it
# is the page cache and freed pages with old content, which do not compress.
# Drop the cache and fill the free memory with zeros, so only what Android
# itself uses is left.
set -uo pipefail
adb root > /dev/null; sleep 3; adb wait-for-device
echo "CRYPTO $(adb shell getprop ro.crypto.state)"
adb shell 'du -sm /data; du -sm /data/* 2>/dev/null | sort -rn | head -12'
adb shell uptime
sleep "${SETTLE_SECONDS:-30}"
adb shell uptime
adb shell free -m
adb shell 'sync; echo 3 > /proc/sys/vm/drop_caches
  free_mb=$(( $(grep MemFree /proc/meminfo | tr -dc 0-9) / 1024 - 300 ))
  echo "zeroing $free_mb MB of free memory"
  mkdir -p /mnt/zero && mount -t tmpfs -o size=${free_mb}m tmpfs /mnt/zero &&
    dd if=/dev/zero of=/mnt/zero/f bs=1048576 count=$free_mb 2>&1 | tail -1
  umount /mnt/zero; rmdir /mnt/zero; sync; echo 3 > /proc/sys/vm/drop_caches'
adb shell free -m
adb unroot > /dev/null; sleep 2; adb wait-for-device
