import { NitroModules } from 'react-native-nitro-modules';

import type { GfeDevice } from './GfeDevice.nitro';
import type { NitroPoseExercises } from './NitroPoseExercises.nitro';

/**
 * Pose detector (Android: ML Kit, iOS: Apple Vision). Returns landmarks only;
 * exercise logic is in @gfe/core. Exercise definitions are JSON files in
 * content/exercises (the upstream src/config presets were converted in R02).
 */
const nitroPoseExercises =
  NitroModules.createHybridObject<NitroPoseExercises>('NitroPoseExercises');

/** Diagnostics log, share sheet and device-lab files (MT-6, ADR-0005). */
const gfeDevice = NitroModules.createHybridObject<GfeDevice>('GfeDevice');

export { nitroPoseExercises, gfeDevice };

export type {
  NitroPoseExercises,
  NativeLandmark,
  NativePose,
  PoseModel,
  FrameSourceKind,
  ReplayInfo,
  ReplayFrame,
} from './NitroPoseExercises.nitro';
export type { GfeDevice, DeviceInfo } from './GfeDevice.nitro';
