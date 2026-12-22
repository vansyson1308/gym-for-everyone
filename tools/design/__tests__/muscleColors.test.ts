import { describe, expect, it } from '@jest/globals';
import { muscleLevels } from '@gfe/tokens';
import { DEFAULT_PALETTE } from '@gfe/avatar';
import { colourReport, hslHue, lightness, simulate } from '../muscleColors';

describe('muscle colours (MV-4b, c, d)', () => {
  const r = colourReport();
  it('has the colour maths right', () => {
    expect(lightness('#FFFFFF')).toBeCloseTo(100, 1);
    expect(lightness('#000000')).toBe(0);
    expect(lightness('#777777')).toBeCloseTo(50, 0);
    expect(hslHue('#00FF00')).toBe(120);
    // Greys look the same to everyone.
    expect(simulate('#808080', 'protan')).toBe('#808080');
    expect(simulate('#808080', 'deutan')).toBe('#808080');
  });
  it('draws the avatar with the token colours', () => {
    expect(DEFAULT_PALETTE.muscle).toEqual([...muscleLevels]);
  });
  it('keeps neighbouring levels 12 L* apart, colour-blind eyes too', () => {
    for (const v of Object.values(r.step)) expect(v).toBeGreaterThanOrEqual(12);
  });
  it('shows levels 3 and 4 at 3:1 on every body colour', () => {
    for (const v of Object.values(r.contrast))
      expect(v).toBeGreaterThanOrEqual(3);
  });
  it('stays 60° of hue away from the fault colours', () => {
    for (const v of Object.values(r.hue)) expect(v).toBeGreaterThanOrEqual(60);
  });
});
