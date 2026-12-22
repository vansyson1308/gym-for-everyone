/**
 * What this page keeps on the device (R21, ADR-0035): workouts only when
 * the person asked for it (then set by set, so that nothing cut off is
 * lost), interrupted ones for this tab otherwise, and small choices. All of
 * it under keys that begin with `gfe.`, so that deleting is one pass.
 *
 * One workout has one record in one place, and a record deleted anywhere is
 * not written again by a tab that still shows it.
 */
import { useSyncExternalStore } from 'react';
import {
  DraftStore,
  HistoryStore,
  tidy,
  worthKeeping,
  type KeyValueStore,
  type LoadResult,
  type SavedWorkout,
  type SaveResult,
} from '@gfe/session';

const PREFIX = 'gfe.';
/**
 * Written and taken away again at once: the other tabs of the page hear of
 * it, also when there was nothing else to delete.
 */
const DELETED_KEY = 'gfe.deleted';

/** `gone`: its record was deleted, here or in another tab. */
export type Kept = SaveResult | 'gone';
type Store = KeyValueStore & Pick<Storage, 'length' | 'key'>;
type Where = () => Store | null;

/**
 * Two tabs that write at the same moment each start from what they last
 * read, so one can put back what the other just took out. For this long a
 * record this tab took out is taken out again when it comes back, ms.
 */
const SAME_MOMENT_MS = 500;

const isKept = (r: Kept) => r === 'saved' || r === 'updated';

export function createLocalData(local: Where, tab: Where) {
  const store = new HistoryStore(local);
  const forThisTab = new DraftStore(tab);
  const listeners = new Set<() => void>();
  let seen: LoadResult | null = null;
  /** The drafts as last read; null: read them again. */
  let draftsSeen: SavedWorkout[] | null = null;
  let recentSeen: SavedWorkout[] | null = null;
  /**
   * Workouts of this visit the next suggestion must know, kept or not:
   * those that ended because something hurt, and those done since. Only in
   * memory.
   */
  let visit: readonly SavedWorkout[] = [];
  /** Ids this tab put into the history. */
  const placed = new Set<string>();
  /** Ids this tab took out of the history, and when. */
  const out = new Map<string, number>();
  /** Ids whose record was deleted since this tab wrote it. */
  const gone = new Set<string>();
  /** Ids the history could not take as they are now: only the draft can. */
  const unsaved = new Set<string>();

  function changed(): void {
    recentSeen = null;
    seen = null;
    draftsSeen = null;
    for (const f of listeners) f();
  }

  function takeOut(id: string): void {
    placed.delete(id);
    out.set(id, Date.now());
    store.remove(id);
  }
  function takeOutAgain(): void {
    const since = Date.now() - SAME_MOMENT_MS;
    for (const [id, at] of [...out])
      if (at < since) out.delete(id);
      else store.remove(id);
  }

  function letGo(ids: Iterable<string>): void {
    for (const id of [...ids]) {
      placed.delete(id);
      unsaved.delete(id);
      gone.add(id);
      forThisTab.drop(id);
      visit = visit.filter((w) => w.id !== id);
    }
  }
  /** What this tab put into the history and somebody deleted there. */
  function checkGone(): void {
    if (placed.size === 0) return;
    const now = store.load();
    if (now.newer) return;
    const there = new Set(now.workouts.map((w) => w.id));
    letGo([...placed].filter((id) => !there.has(id)));
  }
  /** Everything was deleted: this tab forgets its workouts as well. */
  function forget(): void {
    letGo([...placed, ...[...forThisTab.read(), ...visit].map((w) => w.id)]);
    forThisTab.clear();
    visit = [];
  }
  function tellOthers(): void {
    try {
      const s = local();
      s?.setItem(DELETED_KEY, 'now');
      s?.removeItem(DELETED_KEY);
    } catch {
      // A storage that cannot be written holds nothing to forget.
    }
  }

  /** Keys this page wrote, in one storage. */
  const ours = (s: Store): string[] =>
    Array.from({ length: s.length }, (_, i) => s.key(i)).filter(
      (k): k is string => k !== null && k.startsWith(PREFIX)
    );

  const data = {
    /** Another tab of the page wrote or deleted something. */
    onStorage(key: string | null, value: string | null): void {
      if (key !== null && !key.startsWith(PREFIX)) return;
      if (key === null || (key === DELETED_KEY && value !== null)) forget();
      else {
        takeOutAgain();
        checkGone();
      }
      changed();
    },
    load: (): LoadResult => (seen ??= store.load()),

    /**
     * Writes the one record of a workout, in progress or ended: into the
     * history when the person keeps workouts, else (or without room) for
     * this tab until it closes.
     */
    record(w: SavedWorkout): Kept {
      if (!worthKeeping(w)) return 'off';
      checkGone();
      let r: Kept = gone.has(w.id) ? 'gone' : 'off';
      if (r === 'off') {
        // The choice may have been taken back in another tab.
        if (store.keep === true) r = store.save(w);
        if (isKept(r)) {
          placed.add(w.id);
          out.delete(w.id);
          unsaved.delete(w.id);
          forThisTab.drop(w.id);
        } else {
          if (r === 'off') unsaved.delete(w.id);
          else unsaved.add(w.id);
          // No longer to be kept: it moves out of the history, whole.
          if (forThisTab.write(w) && r === 'off' && placed.has(w.id))
            takeOut(w.id);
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
      if (!unsaved.has(id)) forThisTab.drop(id);
      changed();
    },
    /** How a workout ended, for the suggestions of this visit. */
    noteEnd(w: SavedWorkout): void {
      const pain = w.end === 'discomfort';
      if (!pain && (w.end !== 'done' || !data.recent().some(hurt))) return;
      const old = visit.find((x) => x.id === w.id);
      if (JSON.stringify(old) === JSON.stringify(w)) return;
      visit = [w, ...visit.filter((x) => x.id !== w.id)];
      changed();
    },
    /** Deletes one workout for good. */
    remove(id: string): void {
      takeOut(id);
      letGo([id]);
      changed();
    },
    /** Takes one workout off the device; this tab still knows it. */
    unkeep(id: string): void {
      takeOut(id);
      changed();
    },
    export: (): string => store.export(),
    get keep(): boolean | null {
      return store.keep;
    },
    /** The choice to keep workouts; `saved` when it is written down. */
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
          if (get === local) tellOthers();
          ok &&= ours(s).length === 0;
        } catch {
          ok = false;
        }
      }
      changed();
      return ok;
    },
    /** Workouts cut off, or done and not kept: for this tab only. */
    drafts: (): SavedWorkout[] => (draftsSeen ??= forThisTab.read()),
    /** Lets them go, with what the history may hold of the same ones. */
    dropDrafts(): void {
      for (const w of forThisTab.read()) takeOut(w.id);
      forThisTab.clear();
      unsaved.clear();
      changed();
    },
    /**
     * What suggestions go by: what is kept, and whatever hurt, kept or not.
     * The newest copy first: it wins over an older one of the same workout.
     */
    recent: (): SavedWorkout[] =>
      (recentSeen ??= tidy([
        ...visit,
        ...data.drafts().filter(hurt),
        ...data.load().workouts,
      ])),
    subscribe(f: () => void): () => void {
      listeners.add(f);
      return () => {
        listeners.delete(f);
      };
    },
  };
  return data;
}

const hurt = (w: SavedWorkout) => w.end === 'discomfort';

export const localData = createLocalData(
  () => (typeof localStorage === 'undefined' ? null : localStorage),
  () => (typeof sessionStorage === 'undefined' ? null : sessionStorage)
);

// Listened to all the time: what was read before must not come back on a
// page opened later.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (e) =>
    localData.onStorage(e.key, e.newValue)
  );

function useLocal<T>(get: () => T): T {
  return useSyncExternalStore(localData.subscribe, get, get);
}

export const useHistory = (): LoadResult => useLocal(localData.load);
/** The workouts that were cut off, newest first. */
export const useDrafts = (): SavedWorkout[] => useLocal(localData.drafts);
/** Whether the person keeps workouts here (null: never asked). */
export const useKeepChoice = (): boolean | null =>
  useLocal(() => localData.keep);
export const useRecent = (): SavedWorkout[] => useLocal(localData.recent);
export const useGone = (id: string | undefined): boolean =>
  useLocal(() => id !== undefined && localData.isGone(id));
