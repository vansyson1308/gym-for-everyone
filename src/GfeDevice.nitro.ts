import { type HybridObject } from 'react-native-nitro-modules';

/**
 * Device-side helpers for diagnostics and the device lab
 * (docs/adr/0005-device-lab.md, MT-6). Nothing here sends data anywhere: the
 * log stays on the phone until the user taps "Chia sẻ nhật ký" and picks an
 * app in the system share sheet. No images or frames are ever written.
 */

interface DeviceInfo {
  manufacturer: string;
  model: string;
  /** SoC / board name when the OS reports it (e.g. "mt6789"). */
  hardware: string;
  osVersion: string;
  sdkInt: number;
  /** True for the device-lab test build (replay mode available). */
  testBuild: boolean;
}

/**
 * "Now" on the clocks a camera frame's sensor timestamp can be on, in ms
 * (R09, sensor → event latency). Android: CLOCK_MONOTONIC
 * (`System.nanoTime`, CameraX timestamp source UNKNOWN) and
 * `elapsedRealtimeNanos` (source REALTIME). iOS: the host clock
 * (`CACurrentMediaTime`) for both, the clock of camera sample buffers.
 */
interface SensorClocks {
  monotonicMs: number;
  realtimeMs: number;
}

interface GfeDevice extends HybridObject<{
  ios: 'swift';
  android: 'kotlin';
}> {
  deviceInfo(): DeviceInfo;

  /** See SensorClocks. Cheap: callable once per frame from a worklet. */
  sensorClocksMs(): SensorClocks;

  /**
   * Appends one line to the local diagnostic log. The log rotates so that it
   * never takes more than 1 MB (two files of 512 kB).
   */
  appendLog(line: string): void;
  /** The whole log, oldest line first. */
  readLog(): string;
  clearLog(): void;
  /**
   * Opens the system share sheet with the log as a text file. Returns false
   * when sharing is not available. Only ever called from a user tap.
   */
  shareLog(subject: string): boolean;

  /**
   * App-specific storage for device-lab files (reports, replay inputs):
   * Android `getExternalFilesDir()/device-lab`, readable by adb without root.
   */
  labDir(): string;
  /** Writes a text file in labDir(); returns its absolute path. */
  writeLabFile(name: string, content: string): string;
  /** Reads a text file in labDir(); undefined when missing. */
  readLabFile(name: string): string | undefined;
}

export type { GfeDevice, DeviceInfo, SensorClocks };
