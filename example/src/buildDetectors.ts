/**
 * Detector candidates of the running build (docs/adr/0007-slim-apk.md): the
 * store APK carries ML Kit fast only, a -PgfeDetectors=all build every
 * ADR-0006 candidate. Read once from the native module.
 */
import { Platform } from 'react-native';
import { nitroPoseExercises } from 'react-native-nitro-pose-exercises';
import {
  availableDetectors,
  DEFAULT_DETECTOR,
  type DetectorId,
} from './detectors';

let cached: DetectorId[] | null = null;

export function buildDetectors(): DetectorId[] {
  if (cached === null) {
    try {
      cached =
        Platform.OS === 'android'
          ? availableDetectors(nitroPoseExercises.availableModels())
          : [DEFAULT_DETECTOR];
    } catch {
      cached = [DEFAULT_DETECTOR];
    }
  }
  return cached;
}
