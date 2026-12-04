import { describe, expect, it } from '@jest/globals';
import type { Landmark } from 'react-native-nitro-pose-exercises';
import { getFramingStatus } from '../framing';

function body(overrides: Record<number, Partial<Landmark>> = {}): Landmark[] {
  return Array.from({ length: 33 }, (_, i) => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.9,
    ...overrides[i],
  })) as Landmark[];
}

const standingFront = body({
  11: { x: 0.4, y: 0.3 },
  12: { x: 0.6, y: 0.3 },
  15: { x: 0.38, y: 0.1 },
  16: { x: 0.62, y: 0.1 },
});

describe('getFramingStatus', () => {
  it('asks the user to step into frame when no landmarks are present', () => {
    expect(getFramingStatus(null, 'front').hint).toBe('framing.noPerson');
    expect(getFramingStatus([], 'front').ready).toBe(false);
  });

  it('is ready for a standing front-facing person', () => {
    expect(getFramingStatus(standingFront, 'front')).toEqual({
      ready: true,
      issue: null,
      hint: 'framing.ready',
    });
  });

  it('asks for push-up position only for floor poses', () => {
    expect(
      getFramingStatus(standingFront, 'front', { floorPose: true }).hint
    ).toBe('framing.getIntoPushup');
  });

  it('asks to move closer when shoulders are narrow in the frame', () => {
    const far = body({ 11: { x: 0.46 }, 12: { x: 0.54 } });
    expect(getFramingStatus(far, 'front').hint).toBe('framing.tooFar');
  });

  it('asks to recenter when the body is at the edge', () => {
    const left = body({ 11: { x: 0.0 }, 12: { x: 0.15 } });
    expect(getFramingStatus(left, 'front').hint).toBe('framing.moveRight');
  });
});
