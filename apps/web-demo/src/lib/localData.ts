/**
 * What this page keeps on the device (R21, ADR-0035): workouts only when
 * the person asked for it, a draft of the workout in progress (for this tab
 * only, unless they keep their history), and small choices. All of it under
 * keys that begin with `gfe.`, so that deleting is one pass over them.
 */
import { useMemo, useSyncExternalStore } from 'react';
import {
  DRAFT_KEY,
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
const kept = new DraftStore(local);
const forThisTab = new DraftStore(tab);

const listeners = new Set<() => void>();
let seen: LoadResult | null = null;
/**
 * Workouts of this visit that ended because something hurt. Only in memory:
 * the next suggestion must know, also when the person keeps nothing.
 */
let hurt: readonly SavedWorkout[] = [];
/** The draft as last read; undefined: read it again. */
let draftSeen: SavedWorkout | null | undefined;
function changed(): void {
  seen = null;
  draftSeen = undefined;
  for (const f of listeners) f();
}

const PREFIX = 'gfe.';

// Another tab of the page saved or deleted something. Listened to all the
// time: what was read before must not come back on a page opened later.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => {
    if (e.key !== null && !e.key.startsWith(PREFIX)) return;
    if (e.key === DRAFT_KEY) {
      // A workout under way over there: nothing to show here now.
      draftSeen = undefined;
      return;
    }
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
  /** Workouts of this visit that hurt, newest first (never stored). */
  hurt: (): readonly SavedWorkout[] => hurt,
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
  /** Takes one workout off the device; this visit still knows it. */
  unkeep(id: string): void {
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
  draft: {
    read: (): SavedWorkout | null =>
      (draftSeen ??= forThisTab.read() ?? kept.read()),
    write(w: SavedWorkout): void {
      // No room on the device: this tab still keeps it until it closes.
      if (store.keep && kept.write(w)) forThisTab.clear();
      else forThisTab.write(w);
      // Written while the page is being left: the next one must show it.
      changed();
    },
    clear(): void {
      forThisTab.clear();
      kept.clear();
      changed();
    },
  },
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

/** The workout that was cut off, if there is one. */
export function useDraft(): SavedWorkout | null {
  const get = localData.draft.read;
  return useSyncExternalStore(localData.subscribe, get, get);
}

/** Whether the person keeps workouts here (null: never asked). */
export function useKeepChoice(): boolean | null {
  const get = () => localData.keep;
  return useSyncExternalStore(localData.subscribe, get, get);
}

/** What the suggestions go by: what is kept, and what hurt this visit. */
export function useRecent(): SavedWorkout[] {
  const { workouts } = useHistory();
  const pain = useSyncExternalStore(
    localData.subscribe,
    localData.hurt,
    localData.hurt
  );
  return useMemo(() => tidy([...workouts, ...pain]), [workouts, pain]);
}
