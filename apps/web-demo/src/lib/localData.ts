/**
 * What this page keeps on the device (R21, ADR-0035): workouts only when
 * the person asked for it, a draft of the workout in progress (for this tab
 * only, unless they keep their history), and small choices. All of it under
 * keys that begin with `gfe.`, so that deleting is one pass over them.
 */
import { useSyncExternalStore } from 'react';
import {
  DRAFT_KEY,
  DraftStore,
  HistoryStore,
  type LoadResult,
  type SavedWorkout,
  type SaveResult,
} from '@gfe/session';

const local = () => (typeof localStorage === 'undefined' ? null : localStorage);
const tab = () =>
  typeof sessionStorage === 'undefined' ? null : sessionStorage;

const store = new HistoryStore(local);
const kept = new DraftStore(local);
const forThisTab = new DraftStore(tab);

const listeners = new Set<() => void>();
let seen: LoadResult | null = null;
function changed(): void {
  seen = null;
  for (const f of listeners) f();
}

const PREFIX = 'gfe.';

/** Keys this page wrote, in one storage. */
function ours(s: Storage): string[] {
  return Array.from({ length: s.length }, (_, i) => s.key(i)).filter(
    (k): k is string => k !== null && k.startsWith(PREFIX)
  );
}

export const localData = {
  load: (): LoadResult => (seen ??= store.load()),
  save(w: SavedWorkout): SaveResult {
    const r = store.save(w);
    changed();
    return r;
  },
  remove(id: string): void {
    store.remove(id);
    changed();
  },
  export: (): string => store.export(),
  get keep(): boolean | null {
    return store.keep;
  },
  set keep(on: boolean) {
    store.keep = on;
    changed();
  },
  /** Deletes the workouts and the choice to keep them; true when gone. */
  clearHistory(): boolean {
    const ok = store.clear();
    forThisTab.clear();
    changed();
    return ok;
  },
  /** Deletes everything this page ever wrote; true when nothing is left. */
  clearAll(): boolean {
    let ok = true;
    for (const get of [local, tab]) {
      try {
        const s = get();
        if (!s) continue;
        for (const k of ours(s)) s.removeItem(k);
        ok &&= ours(s).length === 0;
      } catch {
        ok = false;
      }
    }
    changed();
    return ok;
  },
  draft: {
    read: (): SavedWorkout | null => forThisTab.read() ?? kept.read(),
    write(w: SavedWorkout): void {
      (store.keep ? kept : forThisTab).write(w);
    },
    clear(): void {
      forThisTab.clear();
      kept.clear();
      changed();
    },
  },
  subscribe(f: () => void): () => void {
    listeners.add(f);
    // Another tab of the page saved or deleted something.
    const on = (e: StorageEvent) => {
      if (e.key === null || (e.key.startsWith(PREFIX) && e.key !== DRAFT_KEY))
        changed();
    };
    window.addEventListener('storage', on);
    return () => {
      listeners.delete(f);
      window.removeEventListener('storage', on);
    };
  },
};

export function useHistory(): LoadResult {
  return useSyncExternalStore(
    localData.subscribe,
    localData.load,
    localData.load
  );
}
