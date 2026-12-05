/**
 * Settings of the "Thử nghiệm" screen, kept in memory for the app session
 * (persistent storage arrives with the workout history in M2, ADR-0002).
 */
import { useSyncExternalStore } from 'react';

export type ExperimentSettings = {
  /** Android: ML Kit accurate pose model instead of the default base model. */
  accurateModel: boolean;
  /** Show the latency / fps panel in the camera demo. */
  showStats: boolean;
};

const DEFAULTS: ExperimentSettings = { accurateModel: false, showStats: true };

let state: ExperimentSettings = DEFAULTS;
const listeners = new Set<() => void>();

export function getExperimentSettings(): ExperimentSettings {
  return state;
}

export function setExperimentSettings(patch: Partial<ExperimentSettings>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function resetExperimentSettings() {
  state = DEFAULTS;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useExperimentSettings(): ExperimentSettings {
  return useSyncExternalStore(subscribe, getExperimentSettings);
}
