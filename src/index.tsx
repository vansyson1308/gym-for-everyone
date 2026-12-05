import { NitroModules } from 'react-native-nitro-modules';

import type { NitroPoseExercises } from './NitroPoseExercises.nitro';

/**
 * Pose detector (Android: ML Kit, iOS: Apple Vision). Returns landmarks only;
 * exercise logic is in @gfe/core. Exercise definitions are JSON files in
 * content/exercises (the upstream src/config presets were converted in R02).
 */
const nitroPoseExercises =
  NitroModules.createHybridObject<NitroPoseExercises>('NitroPoseExercises');

export { nitroPoseExercises };

export type {
  NitroPoseExercises,
  NativeLandmark,
  NativePose,
  PoseModel,
} from './NitroPoseExercises.nitro';
