import { describe, expect, it } from '@jest/globals';
import {
  compareMarkdown,
  parseName,
  type CompareRow,
} from '../rehearsalCompare';

describe('rehearsalCompare (R14 part C)', () => {
  it('maps a rehearsal landmark file to its dev clip and variant', () => {
    expect(
      parseName(
        'squat-mendeley-s001-bad-side-rehearsal.mp-full-deg-dark.landmarks.json'
      )
    ).toEqual({
      id: 'squat-mendeley-s001-bad-side',
      variant: 'mp-full-deg-dark',
    });
    expect(
      parseName('plank-dvids-825280-a-rehearsal.mp-full.landmarks.json')
    ).toEqual({
      id: 'plank-dvids-825280-a',
      variant: 'mp-full',
    });
    // Not a rehearsal file.
    expect(
      parseName('squat-mendeley-s001-bad-side.mp-full.landmarks.json')
    ).toBeNull();
  });

  it('counts identical landmarks and outcomes that differ', () => {
    const row = (identical: boolean, reps: number): CompareRow => ({
      clip: 'c',
      exercise: 'squat',
      variant: 'mp-full',
      identical,
      label: 10,
      rehearsal: { reps, faults: 0, heldMs: null },
      dev: { reps: 10, faults: 0, heldMs: null },
    });
    const md = compareMarkdown([row(true, 10), row(false, 9)]);
    expect(md).toMatch(
      /Tệp landmark: 2 · giống hệt dev: 1 · số đếm \/ lỗi \/ giữ khác dev: 1/
    );
    expect(md).toMatch(
      /\| c \| squat \| mp-full \| \*\*không\*\* \| 10 \| 9 \/ 0 \/ — \| 10 \/ 0 \/ — \| \*\*không\*\* \|/
    );
  });
});
