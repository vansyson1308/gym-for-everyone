import { afterEach, describe, expect, it } from '@jest/globals';
import {
  getExperimentSettings,
  resetExperimentSettings,
  setExperimentSettings,
} from '../experimentSettings';

describe('experiment settings', () => {
  afterEach(() => resetExperimentSettings());

  it('defaults to the ADR-0006 detector (mp-full on GPU, R10) with the stats panel on', () => {
    expect(getExperimentSettings()).toEqual({
      detector: 'mp-full-gpu',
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
