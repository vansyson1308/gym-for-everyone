/**
 * The repository's GitHub Actions caches (R23, docs/adr/0036-actions-cache.md):
 * what is stored, and what may go. GitHub keeps 10 GB per repository and
 * deletes the entries used longest ago beyond that, also a clip set that a
 * running Device workflow still needs (main was red on 22 and 23/12/2026).
 */
export interface CacheEntry {
  id: number;
  key: string;
  ref: string;
  size_in_bytes: number;
  created_at: string;
  last_accessed_at: string;
}

export interface RefState {
  /** Pull requests that are closed or merged: nobody can read their caches. */
  closedPrs: ReadonlySet<number>;
  /** Refs with a workflow run in progress or waiting: never take from these. */
  busyRefs: ReadonlySet<string>;
}

export interface Removal {
  entry: CacheEntry;
  why: string;
}

export const MAIN = 'refs/heads/main';
/** The repository's total must stay below this after a whole Device run. */
export const GOAL_BYTES = 8e9;

const CLIPS = /^replay-clips-[0-9a-f]+$/;
const PARTIAL = /^(replay-clips-[0-9a-f]+)-partial-/;
/** One per commit, and each is restored, added to and stored again. */
const TURBO = /^(.+-turborepo-[a-z]+)-[0-9a-f]{40}$/;
/** No job stores these any more (.github/actions/setup). */
const UNUSED = /^macOS[A-Z0-9]*-yarn-/;

export function prOf(ref: string): number | null {
  const m = /^refs\/pull\/(\d+)\/merge$/.exec(ref);
  return m ? Number(m[1]) : null;
}

const newestFirst = (a: CacheEntry, b: CacheEntry) =>
  b.created_at.localeCompare(a.created_at) || b.id - a.id;

/**
 * The six kinds of entry that only take room (R23 mục 6b), and nothing else:
 *  1. every cache of a closed pull request;
 *  2. partial clip sets: all of a ref that can read the whole set, otherwise
 *     all but the ref's newest one (each holds what the one before held);
 *  3. a second copy of a whole clip set: main's copy serves every ref; when
 *     main has none, the newest stays;
 *  4. what a run started by hand left under its branch, when main or a pull
 *     request holds the same key: a pull request reads its own caches and
 *     those of its base, never those of its branch (one manual CI run on
 *     23/12/2026 took 2.8 GB that way);
 *  5. all but a ref's newest turborepo cache of one platform: the newest holds
 *     what the ones before held (33, 67, 101, 134 MB on PR 25);
 *  6. node_modules of a Mac, which no job stores any more.
 * A ref with a run in progress keeps all but the first kind (its jobs may be
 * about to read them).
 */
export function removable(
  caches: readonly CacheEntry[],
  refs: RefState
): Removal[] {
  const out: Removal[] = [];
  const left: CacheEntry[] = [];
  for (const c of caches) {
    const pr = prOf(c.ref);
    if (pr !== null && refs.closedPrs.has(pr)) {
      out.push({ entry: c, why: `PR ${pr} đã đóng` });
    } else left.push(c);
  }
  const isBranch = (ref: string) => ref !== MAIN && prOf(ref) === null;
  const elsewhere = new Set(
    left.filter((c) => !isBranch(c.ref)).map((c) => c.key)
  );
  const turbo = new Set<string>();
  for (const c of [...left].sort(newestFirst)) {
    if (refs.busyRefs.has(c.ref)) continue;
    if (UNUSED.test(c.key)) {
      out.push({ entry: c, why: 'node_modules của máy macOS, không còn dùng' });
      continue;
    }
    const family = TURBO.exec(c.key)?.[1];
    if (!family) continue;
    const id = `${c.ref} ${family}`;
    if (turbo.has(id))
      out.push({ entry: c, why: 'cache turbo cũ, bản mới hơn đã chứa nó' });
    turbo.add(id);
  }
  const listed = new Set(out.map((r) => r.entry));
  for (const c of left) {
    if (listed.has(c)) continue;
    // Clip sets have rules of their own below.
    if (CLIPS.test(c.key) || PARTIAL.test(c.key)) continue;
    if (!isBranch(c.ref) || refs.busyRefs.has(c.ref)) continue;
    if (elsewhere.has(c.key))
      out.push({ entry: c, why: 'bản trùng của một lượt chạy tay trên nhánh' });
  }

  const whole = left.filter((c) => CLIPS.test(c.key)).sort(newestFirst);
  const partial = left.filter((c) => PARTIAL.test(c.key)).sort(newestFirst);

  const kept = new Map<string, CacheEntry>();
  for (const key of new Set(whole.map((c) => c.key))) {
    const copies = whole.filter((c) => c.key === key);
    kept.set(key, copies.find((c) => c.ref === MAIN) ?? copies[0]!);
  }
  for (const c of whole) {
    const best = kept.get(c.key)!;
    if (c === best || refs.busyRefs.has(c.ref)) continue;
    out.push({ entry: c, why: `trùng bộ clip ở ${shortRef(best.ref)}` });
  }

  const seen = new Set<string>();
  for (const c of partial) {
    if (refs.busyRefs.has(c.ref)) continue;
    const key = PARTIAL.exec(c.key)![1]!;
    const readable = whole.some(
      (w) => w.key === key && (w.ref === c.ref || w.ref === MAIN)
    );
    const older = seen.has(c.ref);
    seen.add(c.ref);
    if (readable) out.push({ entry: c, why: 'bộ clip dở, đã có bộ đủ' });
    else if (older)
      out.push({ entry: c, why: 'bộ clip dở, đã có bản mới hơn' });
  }
  return out;
}

export const totalBytes = (caches: readonly CacheEntry[]) =>
  caches.reduce((a, c) => a + c.size_in_bytes, 0);

export const shortRef = (ref: string) =>
  ref
    .replace(/^refs\/heads\//, '')
    .replace(/^refs\/pull\/(\d+)\/merge$/, 'PR $1');

const mb = (bytes: number) => (bytes / 1e6).toFixed(0);
const when = (iso: string) => iso.slice(0, 16).replace('T', ' ');
/** Keys end in 64 hex digits of a hash; 8 of them are enough to compare. */
const shortKey = (key: string) =>
  key.replace(/[0-9a-f]{40,64}/g, (h) => `${h.slice(0, 8)}…`);

/** The table for the job summary and the round log, largest first. */
export function cacheTable(
  caches: readonly CacheEntry[],
  goal = GOAL_BYTES
): string {
  const total = totalBytes(caches);
  const rows = [...caches].sort((a, b) => b.size_in_bytes - a.size_in_bytes);
  return [
    '| Khoá | Ref | MB | Tạo (UTC) | Truy cập cuối (UTC) |',
    '|---|---|---:|---|---|',
    ...rows.map(
      (c) =>
        `| \`${shortKey(c.key)}\` | ${shortRef(c.ref)} | ${mb(c.size_in_bytes)} | ${when(c.created_at)} | ${when(c.last_accessed_at)} |`
    ),
    '',
    `**Tổng: ${(total / 1e9).toFixed(2)} GB, ${rows.length} cache** (đích ≤ ${(goal / 1e9).toFixed(0)} GB: ${total <= goal ? 'đạt' : 'VƯỢT'}; GitHub giữ tối đa 10 GB mỗi repo).`,
  ].join('\n');
}
