/**
 * What this page keeps on the device (R21, ADR-0035): workouts only when
 * the person asked for it (then set by set, so that nothing cut off is
 * lost), interrupted ones for this tab otherwise, and small choices. All of
 * it under keys that begin with `gfe.`, so that deleting is one pass.
 */
import { useSyncExternalStore } from 'react';
import {
  DraftStore,
  HistoryStore,
  KEEP_KEY,
  tidy,
  type LoadResult,
  type SavedWorkout,
  type SaveResult,
} from '@gfe/session';

const local = () => (typeof localStorage === 'undefined' ? null : localStorage);
const tab = () =>
  typeof sessionStorage === 'undefined' ? null : sessionStorage;

const store = new HistoryStore(local);
const forThisTab = new DraftStore(tab);

const listeners = new Set<() => void>();
let seen: LoadResult | null = null;
/**
 * Workouts of this visit that ended because something hurt. Only in memory:
 * the next suggestion must know, also when the person keeps nothing.
 */
let hurt: readonly SavedWorkout[] = [];
/** The drafts as last read; null: read them again. */
let draftsSeen: SavedWorkout[] | null = null;
let recentSeen: SavedWorkout[] | null = null;
function changed(): void {
  recentSeen = null;
  seen = null;
  draftsSeen = null;
  for (const f of listeners) f();
}

const PREFIX = 'gfe.';

// Another tab of the page saved or deleted something. Listened to all the
// time: what was read before must not come back on a page opened later.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key !== null && !e.key.startsWith(PREFIX)) return;
    // Deleted there: this tab forgets it as well.
    if (e.key === null || (e.key === KEEP_KEY && e.newValue === null)) {
      hurt = [];
      forThisTab.clear();
    }
    changed();
  });

/** Keys this page wrote, in one storage. */
function ours(s: Storage): string[] {
  return Array.from({ length: s.length }, (_, i) => s.key(i)).filter(
    (k): k is string => k !== null && k.startsWith(PREFIX)
  );
}

export const localData = {
  load: (): LoadResult => (seen ??= store.load()),
  noteHurt(w: SavedWorkout): void {
    if (JSON.stringify(hurt.find((x) => x.id === w.id)) === JSON.stringify(w))
      return;
    hurt = [w, ...hurt.filter((x) => x.id !== w.id)];
    changed();
  },
  save(w: SavedWorkout): SaveResult {
    // The choice may have been taken back in another tab.
    if (store.keep !== true) return 'off';
    const r = store.save(w);
    changed();
    return r;
  },
  remove(id: string): void {
    store.remove(id);
    hurt = hurt.filter((x) => x.id !== id);
    changed();
  },
  /** Takes one workout off the device; this tab still knows it. */
  unkeep(id: string): void {
    store.remove(id);
    changed();
  },
  export: (): string => store.export(),
  get keep(): boolean | null {
    return store.keep;
  },
  /** The choice to keep workouts; `saved` when it is really written down. */
  choose(on: boolean): SaveResult {
    const r = store.choose(on);
    changed();
    return r;
  },
  /** Deletes the workouts and the choice to keep them; true when gone. */
  clearHistory(): boolean {
    const ok = store.clear();
    forThisTab.clear();
    hurt = [];
    changed();
    return ok;
  },
  /** Deletes everything this page ever wrote; true when nothing is left. */
  clearAll(): boolean {
    let ok = true;
    hurt = [];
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
  /** Workouts cut off, or done and not kept: for this tab only. */
  drafts: {
    read: (): SavedWorkout[] => (draftsSeen ??= forThisTab.read()),
    /**
     * What is done so far. With the history on it goes straight in there;
     * without it, or without room, this tab keeps it until it closes.
     */
    write(w: SavedWorkout): void {
      const r = store.keep === true ? store.save(w) : 'off';
      if (r === 'saved' || r === 'updated') forThisTab.drop(w.id);
      else forThisTab.write(w);
      // Written while the page is being left: the next one must show it.
      changed();
    },
    drop(id: string): void {
      forThisTab.drop(id);
      changed();
    },
    clear(): void {
      forThisTab.clear();
      changed();
    },
  },
  /**
   * What suggestions go by: what is kept, and whatever hurt, kept or not.
   * Pain first: it wins over an older copy of the same workout.
   */
  recent: (): SavedWorkout[] =>
    (recentSeen ??= tidy([
      ...hurt,
      ...localData.drafts.read().filter((w) => w.end === 'discomfort'),
      ...localData.load().workouts,
    ])),
  subscribe(f: () => void): () => void {
    listeners.add(f);
    return () => {
      listeners.delete(f);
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

/** The workouts that were cut off, newest first. */
export function useDrafts(): SavedWorkout[] {
  const get = localData.drafts.read;
  return useSyncExternalStore(localData.subscribe, get, get);
}

/** Whether the person keeps workouts here (null: never asked). */
export function useKeepChoice(): boolean | null {
  const get = () => localData.keep;
  return useSyncExternalStore(localData.subscribe, get, get);
}

export function useRecent(): SavedWorkout[] {
  const get = localData.recent;
  return useSyncExternalStore(localData.subscribe, get, get);
}
