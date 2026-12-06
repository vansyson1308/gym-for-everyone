import { afterEach, describe, expect, it } from '@jest/globals';
import {
  getExperimentSettings,
  resetExperimentSettings,
  setExperimentSettings,
} from '../experimentSettings';

describe('experiment settings', () => {
  afterEach(() => resetExperimentSettings());

  it('defaults to the ADR-0006 detector (ML Kit fast) with the stats panel on', () => {
    expect(getExperimentSettings()).toEqual({
      detector: 'mlkit',
      showStats: true,
    });
  });

  it('patches values', () => {
    setExperimentSettings({ detector: 'mp-full' });
    expect(getExperimentSettings()).toEqual({
      detector: 'mp-full',
      showStats: true,
    });
  });
});
