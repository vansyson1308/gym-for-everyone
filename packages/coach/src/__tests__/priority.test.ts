import { describe, expect, it } from '@jest/globals';
import { PRIORITIES, canInterrupt, priorityRank } from '../index';

describe('priorities', () => {
  it('ranks safety above every other priority', () => {
    for (const p of PRIORITIES) {
      if (p === 'safety') continue;
      expect(priorityRank('safety')).toBeGreaterThan(priorityRank(p));
      expect(canInterrupt('safety', p)).toBe(true);
    }
  });

  it('does not let a line interrupt one of equal or higher priority', () => {
    expect(canInterrupt('normal', 'normal')).toBe(false);
    expect(canInterrupt('ambient', 'safety')).toBe(false);
  });
});
