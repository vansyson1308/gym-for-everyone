/**
 * Prints the repository's Actions caches and removes those that only take
 * room (cacheLib.ts, R23). Needs GH_TOKEN and GITHUB_REPOSITORY; removing
 * needs `actions: write`. Trouble with the API never fails the job: the table
 * is a report, and a cache that stays is only a little less room.
 *
 *   tsx tools/device/caches.ts report
 *   tsx tools/device/caches.ts clean [ref that is safe to clean, this run's]
 */
import { execFileSync } from 'node:child_process';
import {
  cacheTable,
  prOf,
  removable,
  shortRef,
  type CacheEntry,
} from './cacheLib';

const repo = process.env.GITHUB_REPOSITORY;

function api(path: string, ...args: string[]): unknown {
  const out = execFileSync('gh', ['api', `repos/${repo}/${path}`, ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.trim() ? JSON.parse(out) : null;
}

function pages<T>(path: string, field: string): T[] {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const sep = path.includes('?') ? '&' : '?';
    const r = api(`${path}${sep}per_page=100&page=${page}`) as Record<
      string,
      T[]
    >;
    const items = r[field] ?? [];
    all.push(...items);
    if (items.length < 100) return all;
  }
}

const list = () => pages<CacheEntry>('actions/caches', 'actions_caches');

interface Run {
  event: string;
  head_branch: string;
  pull_requests: { number: number }[];
}

/** Refs whose jobs may be reading a cache now. */
function busyRefs(): Set<string> {
  const refs = new Set<string>();
  for (const status of ['in_progress', 'queued', 'waiting', 'pending']) {
    for (const r of pages<Run>(
      `actions/runs?status=${status}`,
      'workflow_runs'
    )) {
      if (r.event.startsWith('pull_request')) {
        for (const p of r.pull_requests)
          refs.add(`refs/pull/${p.number}/merge`);
      } else refs.add(`refs/heads/${r.head_branch}`);
    }
  }
  return refs;
}

function closedPrs(caches: readonly CacheEntry[]): Set<number> {
  const prs = new Set(caches.map((c) => prOf(c.ref)).filter((n) => n !== null));
  return new Set(
    [...prs].filter(
      (n) => (api(`pulls/${n}`) as { state: string }).state === 'closed'
    )
  );
}

function clean(ownRef?: string) {
  const caches = list();
  const busy = busyRefs();
  if (ownRef) busy.delete(ownRef);
  const gone = removable(caches, {
    closedPrs: closedPrs(caches),
    busyRefs: busy,
  });
  if (gone.length === 0) console.log('Không có cache nào thừa.');
  for (const { entry, why } of gone) {
    const what = `${entry.key} (${shortRef(entry.ref)}, ${(entry.size_in_bytes / 1e6).toFixed(0)} MB): ${why}`;
    try {
      api(`actions/caches/${entry.id}`, '-X', 'DELETE');
      console.log(`- đã xoá ${what}`);
    } catch {
      console.log(`- KHÔNG xoá được ${what}`);
    }
  }
}

const [cmd, ref] = process.argv.slice(2);
try {
  if (cmd === 'clean') {
    console.log('### Dọn cache\n');
    clean(ref);
  } else if (cmd === 'report') {
    console.log('### Cache của repo\n');
    console.log(cacheTable(list()));
  } else {
    console.error('usage: caches.ts report | clean [own ref]');
    process.exitCode = 2;
  }
} catch (e) {
  console.log(`Không đọc được danh sách cache: ${String(e).split('\n')[0]}`);
}
