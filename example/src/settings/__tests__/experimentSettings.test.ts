import { afterEach, describe, expect, it } from '@jest/globals';
import {
  getExperimentSettings,
  resetExperimentSettings,
  setExperimentSettings,
} from '../experimentSettings';

describe('experiment settings', () => {
  afterEach(() => resetExperimentSettings());

  it('defaults to the fast model with the stats panel on', () => {
    expect(getExperimentSettings()).toEqual({
      accurateModel: false,
      showStats: true,
    });
  });

  it('patches values', () => {
    setExperimentSettings({ accurateModel: true });
    expect(getExperimentSettings()).toEqual({
      accurateModel: true,
      showStats: true,
    });
  });
});
