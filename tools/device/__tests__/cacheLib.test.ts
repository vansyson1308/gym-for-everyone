import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import {
  cacheTable,
  MAIN,
  removable,
  totalBytes,
  type CacheEntry,
} from '../cacheLib';

const KEY = 'replay-clips-29f70920a074c076';
let id = 0;
const hh = (hour: number) => String(hour).padStart(2, '0');
const entry = (
  key: string,
  ref: string,
  size = 1e6,
  hour = 10
): CacheEntry => ({
  id: ++id,
  key,
  ref,
  size_in_bytes: size,
  created_at: `2026-12-23T${hh(hour)}:00:00.000000000Z`,
  last_accessed_at: `2026-12-23T${hh(hour)}:30:00.000000000Z`,
});
const pr = (n: number) => `refs/pull/${n}/merge`;
const refs = (closed: number[] = [], busy: string[] = []) => ({
  closedPrs: new Set(closed),
  busyRefs: new Set(busy),
});
const gone = (caches: CacheEntry[], state = refs()) =>
  removable(caches, state).map((r) => `${r.entry.key} ${r.entry.ref}`);

describe('removable caches (R23 mục 6b)', () => {
  it('removes everything of a closed pull request, whatever it is', () => {
    const caches = [
      entry('avd-34-x86_64-google_apis-v2', pr(24), 3264e6),
      entry(KEY, pr(24), 2154e6),
      entry('avd-34-x86_64-google_apis-v2', pr(25), 3264e6),
      entry('Linux-yarn-1', MAIN, 604e6),
    ];
    expect(gone(caches, refs([24]))).toEqual([
      `avd-34-x86_64-google_apis-v2 ${pr(24)}`,
      `${KEY} ${pr(24)}`,
    ]);
    expect(gone(caches, refs([24], [pr(24)]))).toHaveLength(2);
  });

  it('keeps one copy of a clip set: main first, otherwise the newest', () => {
    const onMain = entry(KEY, MAIN, 1, 8);
    const old = entry(KEY, pr(1), 1, 9);
    const fresh = entry(KEY, pr(2), 1, 12);
    expect(gone([old, fresh, onMain])).toEqual([
      `${KEY} ${pr(2)}`,
      `${KEY} ${pr(1)}`,
    ]);
    expect(gone([old, fresh])).toEqual([`${KEY} ${pr(1)}`]);
  });

  it('does not take a clip set from a ref whose jobs may be reading it', () => {
    const caches = [entry(KEY, MAIN), entry(KEY, pr(2)), entry(KEY, pr(3))];
    expect(gone(caches, refs([], [pr(2)]))).toEqual([`${KEY} ${pr(3)}`]);
  });

  it('two different clip sets are not copies of each other', () => {
    expect(gone([entry(KEY, MAIN), entry('replay-clips-aaaa', pr(2))])).toEqual(
      []
    );
  });

  it('removes partial sets once the whole set can be read', () => {
    const part = `${KEY}-partial-1-1`;
    expect(gone([entry(part, pr(2)), entry(KEY, MAIN)])).toEqual([
      `${part} ${pr(2)}`,
    ]);
    expect(gone([entry(part, pr(2)), entry(KEY, pr(2))])).toEqual([
      `${part} ${pr(2)}`,
    ]);
    // Main cannot read a pull request's set: its partial set is still needed.
    expect(gone([entry(part, MAIN), entry(KEY, pr(2))])).toEqual([]);
  });

  it('keeps the newest partial set while there is no whole one', () => {
    const caches = [
      entry(`${KEY}-partial-1-1`, MAIN, 1, 9),
      entry(`${KEY}-partial-3-1`, MAIN, 1, 12),
      entry(`${KEY}-partial-2-1`, MAIN, 1, 11),
      entry(`${KEY}-partial-4-1`, pr(2), 1, 8),
    ];
    expect(gone(caches)).toEqual([
      `${KEY}-partial-2-1 ${MAIN}`,
      `${KEY}-partial-1-1 ${MAIN}`,
    ]);
    expect(gone(caches, refs([], [MAIN]))).toEqual([]);
  });

  it('removes the copy that a manual run left under its branch', () => {
    const branch = 'refs/heads/m4-r23-stability';
    const caches = [
      entry('Linux-gradle-1', pr(25), 1514e6),
      entry('Linux-gradle-1', branch, 1510e6),
      entry('Linux-yarn-1', MAIN, 634e6),
      entry('Linux-yarn-1', branch, 633e6),
      // Nobody else holds these: the next manual run may still want them.
      entry('macOS-pods-1', branch, 265e6),
      entry('Linux-turborepo-android-1', branch, 34e6),
    ];
    expect(gone(caches)).toEqual([
      `Linux-gradle-1 ${branch}`,
      `Linux-yarn-1 ${branch}`,
    ]);
    expect(gone(caches, refs([], [branch]))).toEqual([]);
    // The copy of a pull request that is closed does not count as one.
    expect(gone(caches, refs([25]))).toEqual([
      `Linux-gradle-1 ${pr(25)}`,
      `Linux-yarn-1 ${branch}`,
    ]);
  });

  it('keeps the newest turborepo cache of each ref and platform', () => {
    const sha = (c: string) => c.repeat(40);
    const android = 'Linux-turborepo-android-';
    const caches = [
      entry(android + sha('a'), pr(25), 33e6, 17),
      entry(android + sha('c'), pr(25), 101e6, 20),
      entry(android + sha('b'), pr(25), 67e6, 18),
      entry(android + sha('d'), MAIN, 34e6, 9),
      entry(`macOS-turborepo-ios-${sha('a')}`, pr(25), 27e6, 17),
    ];
    expect(gone(caches)).toEqual([
      `${android}${sha('b')} ${pr(25)}`,
      `${android}${sha('a')} ${pr(25)}`,
    ]);
    expect(gone(caches, refs([], [pr(25)]))).toEqual([]);
    // A second copy under a branch is named once, not by two rules.
    const branch = 'refs/heads/x';
    expect(
      gone([
        entry(android + sha('a'), pr(25), 1, 17),
        entry(android + sha('a'), branch, 1, 17),
        entry(android + sha('b'), branch, 1, 18),
      ])
    ).toEqual([`${android}${sha('a')} ${branch}`]);
  });

  it('removes node_modules of a Mac: no job stores them any more', () => {
    const caches = [
      entry('macOSARM64-yarn-1-2', pr(25), 637e6),
      entry('macOSX64-yarn-1-2', 'refs/heads/x', 640e6),
      entry('macOS-yarn-1-2', MAIN, 610e6),
      entry('macOS-pods-1', pr(25), 265e6),
      entry('Linux-yarn-1-2', pr(25), 633e6),
    ];
    expect(gone(caches, refs([], [MAIN]))).toEqual([
      'macOSX64-yarn-1-2 refs/heads/x',
      `macOSARM64-yarn-1-2 ${pr(25)}`,
    ]);
    const setup = readFileSync(
      path.resolve(__dirname, '../../../.github/actions/setup/action.yml'),
      'utf8'
    );
    const steps = setup.split(/\n(?= {4}- name: )/);
    const caching = steps.filter((s) => s.includes('uses: actions/cache/'));
    expect(caching).toHaveLength(2);
    for (const s of caching)
      expect(s).toMatch(/\n {6}if: runner\.os != 'macOS'/);
  });

  it('touches no other cache, however old or doubled', () => {
    const caches = [
      entry('Linux-yarn-1', MAIN),
      entry('Linux-yarn-1', pr(2)),
      entry('avd-34-x86_64-google_apis-v1', MAIN),
      entry('avd-34-x86_64-google_apis-v1', pr(2)),
      entry('test-lab-replay-clips-29f7', MAIN),
      entry('test-lab-replay-clips-29f7', pr(2)),
      entry('cut-image-1', MAIN),
    ];
    expect(gone(caches)).toEqual([]);
  });
});

describe('cache table', () => {
  it('lists the largest first, with the total against the goal', () => {
    const caches = [
      entry('Linux-yarn-' + 'ab'.repeat(32), MAIN, 604e6),
      entry(KEY, pr(25), 2154e6, 12),
    ];
    expect(totalBytes(caches)).toBe(2758e6);
    const lines = cacheTable(caches).split('\n');
    expect(lines[2]).toBe(
      `| \`${KEY}\` | PR 25 | 2154 | 2026-12-23 12:00 | 2026-12-23 12:30 |`
    );
    expect(lines[3]).toContain('| `Linux-yarn-abababab…` | main | 604 |');
    expect(lines.at(-1)).toContain('**Tổng: 2.76 GB, 2 cache**');
    expect(lines.at(-1)).toContain('đạt');
    expect(cacheTable(caches, 2e9)).toContain('VƯỢT');
  });
});
