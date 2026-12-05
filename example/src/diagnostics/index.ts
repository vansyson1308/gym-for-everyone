/**
 * App-wide diagnostic log (MT-6, docs/adr/0005-device-lab.md): lines go to
 * the native rotating file (shared only when the user taps "Chia sẻ nhật ký")
 * and to logcat for the device-lab jobs. Numbers and short strings only.
 */
import { gfeDevice } from 'react-native-nitro-pose-exercises';
import { DiagLog } from './diagLog';
import type { PerfSample } from './perf';

export const diag = new DiagLog({
  append: (line) => gfeDevice.appendLog(line),
  console: (line) => console.log(line),
});

/** Logs one per-second performance sample (parsed by tools/device). */
export function logPerf(sample: PerfSample) {
  console.log(`GFE_PERF ${JSON.stringify(sample)}`);
}

/** Device info, or null when the native module is unavailable. */
export function safeDeviceInfo() {
  try {
    return gfeDevice.deviceInfo();
  } catch {
    return null;
  }
}
