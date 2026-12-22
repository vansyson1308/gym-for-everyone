/**
 * "Xem thử": replays joint coordinates of committed dev clips through the
 * real engine and session, on the clip's own clock. No camera, no images.
 *
 * URL parameters (for the automated screenshots and the showcase clip):
 * `set`, `at` (ms: jump there and pause), `speed`, `fps` (decimate: a slow
 * device), `freeze` (ms: the person stops moving there), `end=1` (finish
 * the set at the end of the clip), `rest` (ms of rest elapsed after the end).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PoseFrame } from '@gfe/core';
import type { SessionState } from '@gfe/session';
import { EXERCISES } from '../lib/content';
import { useI18n } from '../lib/i18n';
import {
  clipExtent,
  decimate,
  freezeAt,
  loadFrames,
  loadIndex,
  type PreviewSetInfo,
} from '../lib/preview';
import { Runner, type MuscleState } from '../lib/runner';
import { WorkoutScreen } from '../components/WorkoutScreen';
import { speakNew, useVoice } from '../lib/voice';

export type PreviewParams = {
  set?: string;
  at?: number;
  speed?: number;
  fps?: number;
  /** The person stops moving at this clip time, ms (`freezeAt`). */
  freeze?: number;
  end?: boolean;
  rest?: number;
  /**
   * Driven by a script (`yarn showcase`): exposes `window.__gfeSeek(ms,
   * restMs)` to move the clip clock forward frame by frame.
   */
  drive?: boolean;
};

declare global {
  interface Window {
    __gfeSeek?: (ms: number, restMs?: number) => Promise<number>;
  }
}

type View = {
  state: SessionState;
  frame: PoseFrame | null;
  ok: boolean;
  muscles?: MuscleState | null;
};

export function Preview({ params }: { params: PreviewParams }) {
  const { t, locale } = useI18n();
  const [sets, setSets] = useState<PreviewSetInfo[]>([]);
  const [setId, setSetId] = useState<string | null>(params.set ?? null);
  const [frames, setFrames] = useState<PoseFrame[] | null>(null);
  const [slow, setSlow] = useState(params.fps !== undefined);
  const [playing, setPlaying] = useState(params.at === undefined);
  const [view, setView] = useState<View | null>(null);
  const [run, setRun] = useState(0);
  const speed = params.speed ?? 1;
  const voice = useVoice();

  useEffect(() => {
    loadIndex().then((s) => {
      setSets(s);
      setSetId((cur) => cur ?? s[0]?.id ?? null);
    });
  }, []);
  const info = sets.find((s) => s.id === setId) ?? null;

  useEffect(() => {
    if (!setId) return;
    setFrames(null);
    loadFrames(setId).then(setFrames, () => setFrames([]));
  }, [setId]);

  const feed = useMemo(() => {
    if (!frames) return null;
    const src =
      params.freeze !== undefined ? freezeAt(frames, params.freeze) : frames;
    return slow ? decimate(src, params.fps ?? 5) : src;
  }, [frames, slow, params.fps, params.freeze]);

  // The stage follows the body; the clip's typical extent frames the first
  // frames (and every jump) as the whole clip would.
  const seed = useMemo(
    () => (frames && info ? clipExtent(frames, info.exercise) : null),
    [frames, info]
  );

  const runnerRef = useRef<Runner | null>(null);
  const idxRef = useRef(0);

  const reset = useCallback(() => {
    if (!info || !feed) return null;
    const def = EXERCISES[info.exercise]!;
    const r = new Runner({
      def,
      locale,
      source: feed[0]?.src ?? 'mediapipe',
      targetReps: info.targetReps ?? null,
      targetHoldMs:
        info.targetHoldSec !== undefined ? info.targetHoldSec * 1000 : null,
    });
    runnerRef.current = r;
    idxRef.current = 0;
    return r;
  }, [info, feed, locale]);

  // Advance to clip time `tm`, feeding every frame up to it.
  const advance = useCallback(
    (tm: number): View | null => {
      const r = runnerRef.current;
      if (!r || !feed) return null;
      let last: View | null = null;
      while (idxRef.current < feed.length && feed[idxRef.current]!.t <= tm) {
        const f = feed[idxRef.current++]!;
        const step = r.feed(f, f.t);
        last = {
          state: step.state,
          frame: f,
          ok: step.snapshot.posture === 'ok',
          muscles: r.muscles(),
        };
      }
      if (
        idxRef.current >= feed.length &&
        r.session.state().status === 'counting'
      ) {
        const endT = feed[feed.length - 1]!.t;
        if (params.end !== false) {
          const done = r.session.finish(endT);
          last = {
            state: done,
            frame: last?.frame ?? feed[feed.length - 1]!,
            ok: true,
            muscles: r.muscles(),
          };
        }
      }
      return last;
    },
    [feed, params.end]
  );

  // Deterministic jump (screenshots): process up to `at`, then pause.
  useEffect(() => {
    if (!feed || params.at === undefined) return;
    const r = reset();
    if (!r) return;
    const v = advance(params.at);
    let state = v?.state ?? r.session.state();
    if (params.rest !== undefined && state.rest) {
      state = r.session.tick(state.t + params.rest);
    }
    setView(v ? { ...v, state } : { state, frame: null, ok: false });
  }, [feed, params.at, params.rest, reset, advance]);

  // Script-driven clock (showcase recording): forward only, same feeding as
  // the jump above, so every recorded frame is a state the page really shows.
  useEffect(() => {
    if (!feed || !params.drive) return;
    let r = reset();
    let lastAt = -Infinity;
    window.__gfeSeek = async (ms: number, restMs?: number) => {
      if (!r || ms < lastAt) {
        r = reset();
        lastAt = -Infinity;
      }
      if (!r) return 0;
      const v = advance(ms);
      lastAt = ms;
      let state = r.session.state();
      if (restMs !== undefined && state.rest)
        state = r.session.tick(state.t + restMs);
      setView((cur) => ({
        state,
        frame: v?.frame ?? cur?.frame ?? null,
        ok: v ? v.ok : (cur?.ok ?? false),
        muscles: v ? v.muscles : cur?.muscles,
      }));
      await new Promise<void>((res) =>
        requestAnimationFrame(() => requestAnimationFrame(() => res()))
      );
      return state.t;
    };
    return () => {
      delete window.__gfeSeek;
    };
  }, [feed, params.drive, reset, advance]);

  // The coach voice speaks only in real-time playback (not jumps or drives).
  const spokenRef = useRef(0);
  const realtime = params.at === undefined && !params.drive;
  const transcript = view?.state.transcript;
  useEffect(() => {
    if (!realtime || !transcript) return;
    if (transcript.length < spokenRef.current) spokenRef.current = 0;
    spokenRef.current = speakNew(transcript, spokenRef.current);
  }, [realtime, transcript]);

  // Real-time playback.
  useEffect(() => {
    if (!feed || !playing || params.at !== undefined || params.drive) return;
    const r = reset();
    if (!r) return;
    setView({ state: r.session.state(), frame: null, ok: false });
    spokenRef.current = 0;
    let raf = 0;
    const start = performance.now();
    const tick = () => {
      const clipT = (performance.now() - start) * speed;
      const v = advance(clipT);
      if (v) setView(v);
      if (idxRef.current < feed.length) {
        raf = requestAnimationFrame(tick);
      } else {
        // Rest timer after the set.
        const end = performance.now();
        const restTick = () => {
          const st = runnerRef.current?.session.tick(
            feed[feed.length - 1]!.t + (performance.now() - end) * speed
          );
          if (st) setView((cur) => (cur ? { ...cur, state: st } : cur));
          if (st && st.status === 'rest') raf = requestAnimationFrame(restTick);
        };
        raf = requestAnimationFrame(restTick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [feed, playing, run, params.at, params.drive, reset, advance, speed]);

  const def = info ? EXERCISES[info.exercise] : null;
  const frame = view?.frame ?? null;
  const options = (
    <div className="metric previewOptions">
      <div className="mLabel">{t('preview.options')}</div>
      <select
        aria-label={t('nav.preview')}
        value={setId ?? ''}
        onChange={(e) => {
          setSetId(e.target.value);
          setPlaying(true);
          setRun((n) => n + 1);
        }}
      >
        {sets.map((s) => (
          <option key={s.id} value={s.id}>
            {s.title[locale]}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => {
          setPlaying(true);
          setRun((n) => n + 1);
        }}
      >
        {t('restart')}
      </button>
      <label className="check">
        <input
          type="checkbox"
          checked={slow}
          onChange={(e) => {
            setSlow(e.target.checked);
            setRun((n) => n + 1);
          }}
        />
        {t('slowDevice')}
      </label>
      <p className="mHint">{t('dataNote')}</p>
      {info?.basis && (
        <p className="mHint" data-testid="set-basis">
          {t('preview.basis')}: {info.basis[locale]}
        </p>
      )}
      {info?.noForm && <p className="mHint">{t(`noForm.${info.noForm}`)}</p>}
    </div>
  );
  if (!def || !info) {
    return (
      <div className="panel loading" data-testid="preview">
        …
      </div>
    );
  }
  return (
    <div data-testid="preview">
      <WorkoutScreen
        title={info.title[locale]}
        setLabel={null}
        role={t('role.replay')}
        def={def}
        muscles={view?.muscles ?? null}
        state={view?.state ?? null}
        frame={frame}
        aspect={frame ? frame.width / frame.height : 16 / 9}
        stage
        stageSeed={seed}
        noForm={info.noForm ? t(`noForm.${info.noForm}`) : null}
        fit="contain"
        mirrored={false}
        muted={voice.muted}
        onToggleMute={voice.toggle}
        onExit={() => {
          window.location.hash = '#/';
        }}
        processor={{
          delegate: null,
          reason: 'replay',
          gpuMs: null,
          cpuMs: null,
        }}
        drawerExtra={options}
      />
    </div>
  );
}
