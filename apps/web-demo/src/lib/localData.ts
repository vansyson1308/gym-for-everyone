/**
 * What this page keeps on the device (R21, ADR-0035): workouts only when
 * the person asked for it (then set by set, so that nothing cut off is
 * lost), interrupted ones for this tab otherwise, and small choices. All of
 * it under keys that begin with `gfe.`, so that deleting is one pass.
 *
 * Other tabs of the page may be open. Whether a workout is kept is decided
 * for each workout, in the tab that shows it: what is ticked or unticked in
 * another tab never moves it. Deleting is for all tabs: a record deleted
 * anywhere is not written again by a tab that still shows it.
 */
import { useSyncExternalStore } from 'react';
import {
  HistoryStore,
  TabStore,
  tidy,
  worthKeeping,
  type KeyValueStore,
  type LoadResult,
  type SavedWorkout,
  type SaveResult,
} from '@gfe/session';

const PREFIX = 'gfe.';

/**
 * `off`: not to be kept, only this tab knows it. `gone`: its record was
 * deleted, here or in another tab.
 */
export type Kept = SaveResult | 'off' | 'gone';
type Where = () => KeyValueStore | null;

const hurt = (w: SavedWorkout) => w.end === 'discomfort';

/** Everything read at one moment; read again after every change. */
type Seen = {
  history: LoadResult;
  drafts: SavedWorkout[];
  recent: SavedWorkout[];
};

/** `tellOthers`: says to the other open tabs that everything was deleted. */
export function createLocalData(
  local: Where,
  tab: Where,
  tellOthers: () => void = () => {}
) {
  const store = new HistoryStore(local);
  const mine = new TabStore(tab);
  const listeners = new Set<() => void>();
  let seen: Seen | null = null;
  /** Ids this tab put into the history, before a reload as well. */
  const placed = new Set<string>();
  for (const e of mine.read()) if (e.older) placed.add(e.w.id);
  /** Ids whose record was deleted since this tab wrote it. */
  const gone = new Set<string>();
  /** Ids to be kept that the history could not take: they go on waiting. */
  const refused = new Set<string>();

  function changed(): void {
    seen = null;
    for (const f of listeners) f();
  }
  function letGo(id: string): void {
    placed.delete(id);
    refused.delete(id);
    gone.add(id);
    mine.drop(id);
  }
  /**
   * What this tab put into the history and somebody deleted there. (A
   * history that cannot be read right now is not an empty one.)
   */
  function checkGone(): void {
    for (const id of [...placed]) if (store.has(id) === false) letGo(id);
  }
  /** Everything was deleted: this tab forgets its workouts as well. */
  function forget(): void {
    for (const id of [...placed, ...mine.read().map((e) => e.w.id)]) letGo(id);
  }

  function look(): Seen {
    if (seen) return seen;
    checkGone();
    const history = store.load();
    const own = mine.read().map((e) => e.w);
    const all = [...own, ...history.workouts];
    const pain = all.some(hurt);
    // Not kept, so not used: but pain counts, kept or not, and so does what
    // was done to the end since. This tab's copy is the newer one.
    const known = own.filter((w) => hurt(w) || (pain && w.end === 'done'));
    return (seen = {
      history,
      drafts: mine
        .read()
        .filter((e) => e.waits)
        .map((e) => e.w),
      recent: tidy([...known, ...history.workouts]),
    });
  }
  /** Decided on: no longer offered; what suggestions need stays known. */
  function decide(id: string): void {
    refused.delete(id);
    const e = mine.read().find((x) => x.w.id === id);
    if (!e) return;
    if (look().recent.includes(e.w)) mine.put({ ...e, waits: false });
    else mine.drop(id);
  }

  /** Keys this page wrote, in one storage. */
  const ours = (s: KeyValueStore): string[] =>
    Array.from({ length: s.length }, (_, i) => s.key(i)).filter(
      (k): k is string => k !== null && k.startsWith(PREFIX)
    );

  const data = {
    /** Another tab of the page wrote or deleted something. */
    onStorage(key: string | null): void {
      if (key !== null && !key.startsWith(PREFIX)) return;
      if (key === null) forget();
      else checkGone();
      changed();
    },
    /** Another tab deleted everything. */
    onDeleted(): void {
      forget();
      changed();
    },
    load: (): LoadResult => look().history,

    /** Whether a workout goes into the history, unless its box says other. */
    wants: (id: string): boolean => placed.has(id) || store.keep === true,
    /**
     * Writes the one record of a workout, in progress or ended: into the
     * history when it is to be kept, else (or without room) for this tab
     * until it closes.
     */
    record(w: SavedWorkout, keep: boolean = data.wants(w.id)): Kept {
      if (!worthKeeping(w)) return 'off';
      checkGone();
      let r: Kept = 'off';
      if (gone.has(w.id)) {
        r = 'gone';
        // Not written again; but what hurt is remembered in this tab.
        if (hurt(w)) mine.put({ w, waits: false, older: false });
      } else {
        if (keep) r = store.save(w);
        if (r === 'saved') {
          placed.add(w.id);
          refused.delete(w.id);
          mine.drop(w.id);
        } else {
          if (keep) refused.add(w.id);
          else refused.delete(w.id);
          mine.put({ w, waits: true, older: keep && placed.has(w.id) });
          // No longer to be kept: it moves out of the history, whole.
          if (!keep && placed.delete(w.id)) store.remove(w.id);
        }
      }
      changed();
      return r;
    },
    /** Whether this workout's record was deleted since it was written. */
    isGone: (id: string): boolean => gone.has(id),
    /** The person asks to keep a workout whose record was deleted. */
    again(id: string): void {
      gone.delete(id);
    },
    /** Its summary is closed. What could not be kept waits as a draft. */
    close(id: string): void {
      if (!refused.has(id)) decide(id);
      changed();
    },
    /** Deletes one workout for good; true when it is gone. */
    remove(id: string): boolean {
      const ok = store.remove(id);
      if (ok) letGo(id);
      changed();
      return ok;
    },
    export: (): string => store.export(),
    get keep(): boolean | null {
      return store.keep;
    },
    /** The choice for the workouts to come; `saved` when written down. */
    choose(on: boolean): SaveResult {
      const r = store.choose(on);
      changed();
      return r;
    },
    /** Deletes the workouts and the choice to keep them; true when gone. */
    clearHistory(): boolean {
      forget();
      const ok = store.clear();
      tellOthers();
      changed();
      return ok;
    },
    /** Deletes everything this page ever wrote; true when nothing is left. */
    clearAll(): boolean {
      let ok = true;
      forget();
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
      tellOthers();
      changed();
      return ok;
    },
    /** Workouts cut off, or done and not kept: for this tab only. */
    drafts: (): SavedWorkout[] => look().drafts,
    /** Keeps them all; else says what stood in the way. */
    keepDrafts(): Kept {
      let r: Kept = 'saved';
      for (const w of data.drafts()) {
        const one = data.record(w, true);
        if (one !== 'saved') r = one;
      }
      return r;
    },
    /** Lets them go. What the history holds stays there. */
    dropDrafts(): void {
      for (const w of data.drafts()) decide(w.id);
      changed();
    },
    /** What suggestions go by: what is kept, and whatever hurt. */
    recent: (): SavedWorkout[] => look().recent,
    subscribe(f: () => void): () => void {
      listeners.add(f);
      return () => {
        listeners.delete(f);
      };
    },
  };
  return data;
}

/** Between the open tabs of the page; nothing is stored, also when full. */
const channel =
  typeof window !== 'undefined' && 'BroadcastChannel' in window
    ? new BroadcastChannel('gfe.deleted')
    : null;

export const localData = createLocalData(
  () => (typeof localStorage === 'undefined' ? null : localStorage),
  () => (typeof sessionStorage === 'undefined' ? null : sessionStorage),
  () => channel?.postMessage(null)
);

// Listened to all the time: what was read before must not come back on a
// page opened later.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) => localData.onStorage(e.key));
channel?.addEventListener('message', () => localData.onDeleted());

function useLocal<T>(get: () => T): T {
  return useSyncExternalStore(localData.subscribe, get, get);
}

export const useHistory = (): LoadResult => useLocal(localData.load);
/** The workouts that were cut off, newest first. */
export const useDrafts = (): SavedWorkout[] => useLocal(localData.drafts);
export const useRecent = (): SavedWorkout[] => useLocal(localData.recent);
export const useGone = (id: string | undefined): boolean =>
  useLocal(() => id !== undefined && localData.isGone(id));
