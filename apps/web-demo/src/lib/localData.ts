/**
 * What this page keeps on the device (R21, ADR-0035): workouts only when
 * the person asked for it (then set by set, so that nothing cut off is
 * lost), interrupted ones for this tab otherwise, and small choices. All of
 * it under keys that begin with `gfe.`, so that deleting is one pass.
 *
 * Other tabs of the page may be open. Whether a workout is kept is decided
 * for each workout, in the tab that shows it, when it begins: what is ticked
 * or unticked in another tab never moves it. Deleting is for all tabs: a
 * record deleted anywhere is not written again by a tab that still shows it.
 */
import { useSyncExternalStore } from 'react';
import {
  didMore,
  HistoryStore,
  isFurther,
  KEEP_KEY,
  later,
  readWorkout,
  TabStore,
  tidy,
  WORKOUT_PREFIX,
  worthKeeping,
  type KeyValueStore,
  type LoadResult,
  type SavedWorkout,
  type SaveResult,
  type TabWorkout,
} from '@gfe/session';

const PREFIX = 'gfe.';

/**
 * `off`: not to be kept, only this tab knows it. `gone`: its record was
 * deleted, here or in another tab. `stuck`: no longer to be kept, but the
 * browser does not delete it.
 */
export type Kept = SaveResult | 'off' | 'gone' | 'stuck';
type Where = () => KeyValueStore | null;

const highest = (list: readonly SavedWorkout[]) =>
  Math.max(0, ...list.map((w) => w.order ?? 0));
const hurt = (w: SavedWorkout) => w.end === 'discomfort';

/** Everything read at one moment; read again after every change. */
type Seen = {
  tab: readonly TabWorkout[];
  history: LoadResult;
  drafts: SavedWorkout[];
  recent: SavedWorkout[];
};

/**
 * `tellOthers`: says to the other open tabs that everything was deleted,
 * `at` that time when it was some while ago, for a tab that was away;
 * `tellPain`: that something hurt in a workout one of them may show as well,
 * `shared` when it was to be in the history, so that all of them may;
 * `tellRemoved`: that one workout was deleted for good.
 */
export function createLocalData(
  local: Where,
  tab: Where,
  tellOthers: (at?: number) => void = () => {},
  now: () => number = Date.now,
  tellPain: (w: SavedWorkout, shared: boolean) => void = () => {},
  tellRemoved: (id: string) => void = () => {}
) {
  const store = new HistoryStore(local);
  const mine = new TabStore(tab);
  const listeners = new Set<() => void>();
  let seen: Seen | null = null;
  /** Ids this tab put into the history, before a reload as well. */
  const placed = new Set<string>();
  for (const e of mine.read()) if (e.older) placed.add(e.w.id);
  /** Whether to keep a workout of this tab: from its beginning, by its id. */
  const decided = new Map<string, boolean>();
  /** Those kept by the choice made earlier, not by a tick of their own. */
  const byChoice = new Set<string>();
  /** Ids whose record was deleted, with what this tab last wrote of it. */
  const gone = new Map<string, SavedWorkout | undefined>();
  const written = new Map<string, SavedWorkout>();
  /** `SavedWorkout.order` by id, and the highest one seen. */
  const orders = new Map<string, number>();
  let top = 0;
  /**
   * The highest number in the history when a workout of this tab began. A
   * higher one there is from a tab that did not know of this workout.
   */
  const bases = new Map<string, number>();
  const baseOf = (id: string): number | undefined =>
    bases.get(id) ?? mine.read().find((e) => e.w.id === id)?.base;
  /** `SavedWorkout.hurtAt` by id. */
  const pains = new Map<string, string>();
  /**
   * Workouts in the history in which something hurt. This tab has shown what
   * they mean, so one that leaves the history (its box unticked in another
   * tab) stays known here (R23); one deleted does not.
   */
  const hurtSeen = new Map<string, SavedWorkout>();
  /** Ids to be kept that the history could not take: they go on waiting. */
  const refused = new Set<string>();
  /**
   * Ids whose pain another tab told: to write it down is up to that tab. It
   * may be taking the workout out of the history at this very moment (R24).
   */
  const told = new Set<string>();
  /**
   * What was deleted for good while this page was open: all of it, or by id.
   * Written nowhere, and told to a tab that was away and still has it (R24).
   */
  let wipedAt: number | null = null;
  const wiped = new Set<string>();
  /** Whether it is, was or should be in the history: `TabWorkout.shared`. */
  const isShared = (id: string): boolean =>
    placed.has(id) ||
    refused.has(id) ||
    mine.read().some((e) => e.w.id === id && (e.older || e.shared === true));

  function changed(): void {
    seen = null;
    for (const f of listeners) f();
  }
  function letGo(id: string): void {
    placed.delete(id);
    hurtSeen.delete(id);
    refused.delete(id);
    decided.set(id, false);
    gone.set(id, written.get(id));
    mine.drop(id);
  }
  /**
   * Another copy of this tab (duplicated, or left by "Back") has kept a
   * workout that this one still shows: then it is kept, here too. And what
   * only this copy knows of it, that something hurt, goes with it (R23).
   */
  function adopt(deleted = true): void {
    const entries = new Map(mine.read().map((e) => [e.w.id, e]));
    for (const id of new Set([...decided.keys(), ...entries.keys()])) {
      if (placed.has(id) || store.has(id) !== true) continue;
      // Deleted here, and there again: somebody asked for it anew.
      if (gone.has(id) && !deleted) continue;
      const kept = store.load().workouts.find((w) => w.id === id);
      const e = entries.get(id);
      const own = e?.w ?? written.get(id);
      if (kept && own && isFurther(own, kept) && !told.has(id)) store.save(own);
      if (e) mine.put({ ...e, older: true });
      placed.add(id);
      byChoice.delete(id);
      gone.delete(id);
      decided.set(id, true);
    }
  }
  /** The choice made earlier no longer speaks for workouts in progress. */
  function unchoose(): void {
    for (const id of byChoice) if (!placed.has(id)) decided.set(id, false);
  }
  /**
   * What this tab put into the history and somebody deleted there. (A
   * history that cannot be read right now is not an empty one.)
   */
  function checkGone(): void {
    // The choice goes with the whole history, not with one workout.
    const all = store.chose() === false;
    for (const id of [...placed]) {
      if (store.has(id) !== false) continue;
      const e = mine.read().find((x) => x.w.id === id);
      if (e && (all || !e.older)) {
        // A newer copy that it never took in, or one put back here by another
        // page of this tab, where it was unticked: still "not saved yet".
        placed.delete(id);
        decided.set(id, false);
        mine.put({ ...e, older: false });
      } else {
        const pain = hurtSeen.get(id);
        letGo(id);
        // Unticked in another tab; this one still knows of pain.
        if (e && hurt(e.w))
          mine.put({ ...e, waits: false, older: false, shared: true });
        else if (pain && !all) hurtSeen.set(id, pain);
      }
    }
    for (const [id, w] of [...hurtSeen]) {
      if (store.has(id) !== false) continue;
      hurtSeen.delete(id);
      if (!all && !mine.read().some((x) => x.w.id === id))
        mine.put({ w, waits: false, older: false, shared: true });
    }
    if (all) unchoose();
  }
  /** What another tab has just written, as text. */
  function hearOf(raw: string): void {
    try {
      const w = readWorkout(JSON.parse(raw));
      if (!w || !hurt(w)) return;
      // Deleted here: only if it stands there again, not when heard late.
      if (!gone.has(w.id) || store.has(w.id) === true) hurtSeen.set(w.id, w);
    } catch {
      // Not a workout: `load` says so.
    }
  }
  /** Everything was deleted: this tab forgets its workouts as well. */
  function forget(): void {
    hurtSeen.clear();
    for (const id of [...placed, ...mine.read().map((e) => e.w.id)]) letGo(id);
    unchoose();
  }

  function look(): Seen {
    if (seen && seen.tab === mine.read()) return seen;
    checkGone();
    const history = store.load();
    for (const w of history.workouts) if (hurt(w)) hurtSeen.set(w.id, w);
    const own = mine.read().map((e) => e.w);
    const all = [...own, ...history.workouts];
    for (const { id, order = 0, hurtAt } of all) {
      top = Math.max(top, order);
      if (order > 0) orders.set(id, order);
      if (hurtAt) pains.set(id, hurtAt);
    }
    const hurting = all.filter(hurt);
    // Not kept, so not used: but pain counts, kept or not, and so does every
    // workout since: what the summary said of it is said here too (R23).
    // Which copy is newer: `tidy` finds out (this tab may be a duplicate that
    // has not heard of the pain).
    const known = own.filter(
      (w) => hurt(w) || hurting.some((p) => later(w, p) > 0)
    );
    // Nothing to ask about: a duplicate of this tab has kept it already.
    const isKept = (w: SavedWorkout) =>
      history.workouts.some((h) => h.id === w.id && !isFurther(w, h));
    return (seen = {
      tab: mine.read(),
      history,
      drafts: mine
        .read()
        .filter((e) => e.waits && !isKept(e.w))
        .map((e) => e.w),
      recent: tidy([...known, ...history.workouts]),
    });
  }
  /** With its place among the workouts and the time of its pain, given once. */
  function placedInTime(workout: SavedWorkout): SavedWorkout {
    const { history } = look();
    const w = { ...workout };
    const { id } = w;
    w.order ??= orders.get(id);
    // Without a look at the others nobody knows the number: it comes later.
    if (w.order === undefined && !history.unavailable) {
      if (!bases.has(id)) bases.set(id, highest(history.workouts));
      w.order = ++top;
    }
    if (w.order === undefined) delete w.order;
    else orders.set(id, w.order);
    if (hurt(w)) {
      w.hurtAt ??= pains.get(id) ?? new Date(now()).toISOString();
      pains.set(id, w.hurtAt);
    }
    return w;
  }
  /**
   * The number of a workout that joins the history late (R23). Two tabs count
   * apart: what another one kept meanwhile has numbers that say nothing about
   * this one, so there the clock decides which came later.
   */
  function joining(w: SavedWorkout): SavedWorkout {
    const base = baseOf(w.id);
    if (w.order === undefined || base === undefined || placed.has(w.id))
      return w;
    const time = Date.parse(w.date);
    const others = store
      .load()
      .workouts.filter(
        (h) =>
          (h.order ?? 0) > base && baseOf(h.id) === undefined && h.id !== w.id
      )
      .map((h) => ({ n: h.order!, before: Date.parse(h.date) <= time }));
    const own = w.order;
    if (others.every(({ n, before }) => (before ? n < own : n > own))) return w;
    const before = others.filter((h) => h.before).map((h) => h.n);
    // On a tie the clock decides (`tidy`).
    const order = before.length
      ? Math.max(...before)
      : Math.min(...others.map((h) => h.n));
    orders.set(w.id, order);
    return { ...w, order };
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
    onStorage(key: string | null, value?: string | null): void {
      if (key !== null && !key.startsWith(PREFIX)) return;
      // Read now, whatever this tab shows: its workout may be taken out of
      // the history before anything here looks, or already is (R24).
      if (key?.startsWith(WORKOUT_PREFIX) && value) {
        // Kept anew after it was deleted: no longer something to tell of.
        wiped.delete(key.slice(WORKOUT_PREFIX.length));
        hearOf(value);
      }
      if (key === null) forget();
      else checkGone();
      // Deleted, whatever has been chosen since: this may be heard late.
      if (key === KEEP_KEY && value === null) unchoose();
      adopt();
      changed();
    },
    /**
     * "Back" brought this page back as it was left: a later page of the tab
     * may have written, kept or deleted things meanwhile.
     */
    onReturn(): void {
      checkGone();
      // The person has moved on in this very tab: what the choice says now
      // is their last word. (A workout not kept waits for an answer.)
      if (store.keep !== true) unchoose();
      for (const id of written.keys())
        if (store.has(id) === false && !mine.read().some((e) => e.w.id === id))
          letGo(id);
      adopt();
      changed();
    },
    /**
     * Something hurt in a workout that this tab knows without the pain: its
     * own copy of it, or one in the history that could not be written over.
     * Or in one it never saw there (R24): it was asleep, or is a new one.
     */
    onPain(w: SavedWorkout, shared = false): void {
      const e = mine.read().find((x) => x.w.id === w.id);
      const known = e?.w ?? store.load().workouts.find((x) => x.id === w.id);
      if (known ? !isFurther(w, known) : !shared || gone.has(w.id)) return;
      told.add(w.id);
      mine.put({
        waits: false,
        older: placed.has(w.id),
        ...e,
        ...(shared ? { shared } : {}),
        w,
      });
      changed();
    },
    /** A tab that was not there, or not awake, asks what hurt (R24). */
    onAsk(): void {
      if (wipedAt !== null) tellOthers(wipedAt);
      wiped.forEach(tellRemoved);
      for (const { w } of mine.read())
        if (hurt(w) && isShared(w.id)) tellPain(w, true);
    },
    /** Another tab deleted this workout: not even its pain is kept here. */
    onRemoved(id: string): void {
      wiped.add(id);
      hurtSeen.delete(id);
      if (mine.read().some((x) => x.w.id === id && !x.waits)) mine.drop(id);
      changed();
    },
    /**
     * Another tab deleted everything: just now, or `at` that time. In the
     * second case this tab may have gone on since, with what it had begun:
     * only what hurt before goes, or it would be told to the others again.
     */
    onDeleted(at?: number): void {
      if (at === undefined) forget();
      else if (at <= (wipedAt ?? -Infinity)) return;
      else {
        const past = (w: SavedWorkout) =>
          hurt(w) && Date.parse(w.hurtAt ?? w.date) < at;
        for (const [id, w] of [...hurtSeen]) if (past(w)) hurtSeen.delete(id);
        for (const { w } of [...mine.read()]) if (past(w)) letGo(w.id);
      }
      wipedAt = at ?? now();
      changed();
    },
    load: (): LoadResult => look().history,

    /** A workout begins: a choice made later is for the ones after it. */
    begin(id: string): void {
      if (decided.has(id)) return;
      decided.set(id, data.wants(id));
      if (data.wants(id)) byChoice.add(id);
      const { history } = look();
      if (!orders.has(id) && !history.unavailable)
        bases.set(id, highest(history.workouts));
    },
    /** Whether a workout is to be kept. */
    wants: (id: string): boolean =>
      decided.get(id) ?? (placed.has(id) || store.keep === true),
    /**
     * Writes the one record of a workout, in progress or ended: into the
     * history when it is to be kept, else (or without room) for this tab
     * until it closes.
     */
    record(workout: SavedWorkout, asked?: boolean): Kept {
      if (!worthKeeping(workout)) return 'off';
      checkGone();
      adopt(false);
      const { id } = workout;
      told.delete(id);
      // Pain told on another copy of it stays told.
      const other = mine.read().find((x) => x.w.id === id)?.w;
      let w = placedInTime(
        other && hurt(other)
          ? { ...workout, end: other.end, hurtAt: other.hurtAt }
          : workout
      );
      if (asked === undefined) data.begin(id);
      else byChoice.delete(id);
      const base = baseOf(id);
      const was = isShared(id);
      // More was done since its record was deleted: that waits for an answer,
      // as in any workout nobody asked to keep.
      const before = gone.get(id);
      if (before && didMore(w, before)) gone.delete(id);
      let r: Kept = 'off';
      if (gone.has(id)) {
        r = 'gone';
        // Not written again; but what hurt is remembered in this tab.
        if (hurt(w)) mine.put({ w, waits: false, older: false, base });
      } else {
        let keep = asked ?? data.wants(id);
        // No longer to be kept: it leaves the history, whole.
        if (!keep && placed.has(id)) {
          if (store.remove(id)) placed.delete(id);
          else r = 'stuck';
        }
        if (r === 'stuck') keep = true;
        else if (keep) r = store.save((w = joining(w)));
        decided.set(id, keep);
        written.set(id, w);
        if (r === 'saved') {
          placed.add(id);
          refused.delete(id);
          mine.drop(id);
        } else if (r !== 'stuck') {
          // "No" is an answer. A history cleared meanwhile is none: then it
          // goes on waiting.
          if (keep) refused.add(id);
          else if (asked === false) refused.delete(id);
          const older = keep && placed.has(id);
          const shared = was || isShared(id) ? { shared: true } : {};
          mine.put({ w, waits: true, older, base, ...shared });
        }
      }
      if (hurt(w)) tellPain(w, r !== 'gone' && isShared(id));
      changed();
      return r;
    },
    /** Whether this workout's record was deleted since it was written. */
    isGone: (id: string): boolean => gone.has(id),
    /** The person asks to keep a workout whose record was deleted. */
    again(id: string): void {
      wiped.delete(id);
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
      if (ok) {
        letGo(id);
        wiped.add(id);
        tellRemoved(id);
      }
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
    /**
     * Deletes the history and the choice to keep one; true when gone. What
     * it never took in (nobody asked, or no room) still waits for an answer.
     */
    clearHistory(): boolean {
      const ok = store.clear();
      checkGone();
      changed();
      return ok;
    },
    /** Deletes everything this page ever wrote; true when nothing is left. */
    clearAll(): boolean {
      let ok = true;
      forget();
      wipedAt = now();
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
    /**
     * Keeps them all; else says what stood in the way. Only these: later
     * workouts are kept when their own box is ticked. (Some choice is always
     * written down next to a history: without one, it was deleted.)
     */
    keepDrafts(): Kept {
      let r: Kept = 'saved';
      if (store.chose() === false) store.choose(false);
      for (const w of data.drafts()) {
        // Deleted once by a page that this one does not know of, and asked
        // for again now.
        data.again(w.id);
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
  // A tab loaded again, whose workout another copy has kept meanwhile.
  adopt();
  return data;
}

/** Between the open tabs of the page; nothing is stored, also when full. */
const open = (name: string) =>
  typeof window !== 'undefined' && 'BroadcastChannel' in window
    ? new BroadcastChannel(name)
    : null;
const channel = open('gfe.deleted');
const pains = open('gfe.pain');
const removed = open('gfe.removed');
const ask = open('gfe.ask');

export const localData = createLocalData(
  () => (typeof localStorage === 'undefined' ? null : localStorage),
  () => (typeof sessionStorage === 'undefined' ? null : sessionStorage),
  (at) => channel?.postMessage(at ?? null),
  Date.now,
  (w, shared) => pains?.postMessage({ w, shared }),
  (id) => removed?.postMessage(id)
);

// Listened to all the time: what was read before must not come back on a
// page opened later.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) =>
    localData.onStorage(e.key, e.newValue)
  );
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    localData.onReturn();
    ask?.postMessage(null);
  });
}
channel?.addEventListener('message', (e: MessageEvent<number | null>) =>
  localData.onDeleted(e.data ?? undefined)
);
removed?.addEventListener('message', (e: MessageEvent<string>) =>
  localData.onRemoved(e.data)
);
type Pain = { w: SavedWorkout; shared: boolean };
pains?.addEventListener('message', (e: MessageEvent<Pain>) =>
  localData.onPain(e.data.w, e.data.shared)
);
ask?.addEventListener('message', () => localData.onAsk());
// What hurt while this tab was not open yet; the others still know.
ask?.postMessage(null);

function useLocal<T>(get: () => T): T {
  return useSyncExternalStore(localData.subscribe, get, get);
}

export const useHistory = (): LoadResult => useLocal(localData.load);
/** The workouts that were cut off, newest first. */
export const useDrafts = (): SavedWorkout[] => useLocal(localData.drafts);
export const useRecent = (): SavedWorkout[] => useLocal(localData.recent);
export const useGone = (id: string | undefined): boolean =>
  useLocal(() => id !== undefined && localData.isGone(id));
export const useWants = (id: string): boolean =>
  useLocal(() => localData.wants(id));
