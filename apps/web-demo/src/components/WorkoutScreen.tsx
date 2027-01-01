/**
 * Workout screen v2 (docs/DESIGN.md §6): the picture fills the screen, the
 * interface sits on it in three tiers. Tier 1: the big count and one coach
 * line. Tier 2: one card when there is something to act on. Tier 3: the
 * details drawer (a side panel on a desktop).
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import type { ExerciseDef, PoseFrame } from '@gfe/core';
import { highlightFor, type Extent, type Rect } from '@gfe/avatar';
import {
  fillSlots,
  withTime,
  type Locale,
  type SessionState,
} from '@gfe/session';
import { clock, seconds, useI18n } from '../lib/i18n';
import { angleKey, cardOf, splitMessage, type Card } from '../lib/messages';
import { useVoice } from '../lib/voice';
import { livePaint, useMuscleView } from '../lib/muscles';
import type { MuscleState } from '../lib/runner';
import { AvatarCanvas, type Box } from './AvatarCanvas';
import { MuscleInfo, MuscleLegend, MuscleSwitch, SetMuscles } from './Muscles';
import { postureFor, useReducedMotion } from '../lib/stage';
import { SignalTrace } from './SignalTrace';
import { SESSION_CONTENT } from '../lib/content';
import { CorrectionCard, Coverage } from './FlowSheets';
import { Tempo } from './Tempo';
import { useInertBehind } from './Sheet';
import { StatusIcon } from './StatusIcon';
import { isProvisional } from '../lib/countStyle';

export type ProcessorInfo = {
  delegate: string | null;
  /** Why this delegate (i18n key suffix of `delegate.*`). */
  reason: string | null;
  gpuMs: number | null;
  cpuMs: number | null;
};

export type WorkoutScreenProps = {
  title: string;
  setLabel: string | null;
  /** Whose movement this is: the person's own, or a replay (R21). */
  role?: string;
  def: ExerciseDef;
  state: SessionState | null;
  frame: PoseFrame | null;
  /** Live camera stopped delivering detections (not an empty scene). */
  cameraStalled?: boolean;
  aspect: number;
  box?: Box | null;
  fit: 'contain' | 'cover';
  mirrored: boolean;
  /** Camera mode: the live video element, drawn under the avatar. */
  videoRef?: RefObject<HTMLVideoElement | null>;
  showVideo?: boolean;
  onToggleVideo?: () => void;
  muted: boolean;
  onToggleMute: () => void;
  onExit: () => void;
  processor?: ProcessorInfo | null;
  /** Hides tiers 1–2 (precheck, countdown, rest, summaries). */
  quiet?: boolean;
  /** Which step is on screen: when it changes, the details drawer closes. */
  phase?: string;
  overlay?: ReactNode;
  /** Extra controls at the end of the details drawer. */
  drawerExtra?: ReactNode;
  /** Extra buttons in the bottom strip (e.g. "Xong hiệp"). */
  actions?: ReactNode;
  /**
   * No camera picture under the avatar (preview, "Chỉ hiện avatar"): the
   * view follows the body on a stage with a floor (R14-web, MS-15).
   */
  stage?: boolean;
  /** A typical extent of the body for the stage (a whole preview clip). */
  stageSeed?: Extent | null;
  /**
   * Form is not judged on this data (off-angle or unlabelled preview set):
   * the reason, said on the screen; no form, depth or speed corrections.
   */
  noForm?: string | null;
  /** The muscle model at this frame (R20 MV-4); null draws none. */
  muscles?: MuscleState | null;
};

/** Tier-2 card height kept free even when no card shows (two lines). */
const CARD_RESERVE = 96;

/**
 * The stage's free band and keep-out rectangles, from the screen's own
 * elements, relative to the picture area.
 */
export function measureStage(
  main: HTMLElement | null,
  w: number,
  h: number
): { top: number; bottom: number; keepOut: Rect[] } {
  if (!main) return { top: 0, bottom: h, keepOut: [] };
  const o = main.getBoundingClientRect();
  const rel = (el: Element | null): Rect | null => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    return {
      x0: r.left - o.left,
      y0: r.top - o.top,
      x1: r.right - o.left,
      y1: r.bottom - o.top,
    };
  };
  const topBar = rel(main.querySelector('.wsTop'));
  const card = rel(main.querySelector(':scope > .wsCard'));
  const barBottom = topBar ? topBar.y1 : 0;
  const top = Math.max(barBottom + 8 + CARD_RESERVE, card ? card.y1 : 0);
  const coach = rel(main.querySelector('.wsCoach'));
  const count = rel(main.querySelector('.wsCount'));
  const actions = rel(main.querySelector('.wsActions'));
  const keepOut: Rect[] = [];
  if (count) {
    keepOut.push(count);
    // On the stage the "confirming" label (or the "counting again" note)
    // sits above the big count (CSS `.ws.wsStaged .wsProv`): its slot is
    // kept free whether it shows or not, so the view does not move with
    // every rep.
    const bigEl = main.querySelector('.wsBig');
    const big = bigEl ? parseFloat(getComputedStyle(bigEl).fontSize) : 96;
    const slot = 0.4 * (Number.isFinite(big) ? big : 96) + 34;
    keepOut.push({
      x0: count.x0,
      x1: count.x0 + Math.max(132, 0.5 * slot + 60),
      y0: count.y0 - 6 - slot,
      y1: count.y0,
    });
  }
  let bottom = coach ? coach.y0 : h;
  if (actions) bottom = Math.min(bottom, actions.y0);
  if (!coach && !count) {
    // Tiers hidden (countdown, rest): keep the room they will take.
    const big = Math.min(220, Math.max(96, 0.22 * h));
    bottom = h - 8 - 64;
    keepOut.push({ x0: 0, y0: bottom - big - 6, x1: w * 0.6, y1: bottom });
  }
  return { top: Math.min(top, h * 0.4), bottom, keepOut };
}

function Icon({ name }: { name: 'sound' | 'muted' | 'details' | 'exit' }) {
  const common = {
    'width': 24,
    'height': 24,
    'viewBox': '0 0 24 24',
    'aria-hidden': true,
    'fill': 'none',
    'stroke': 'currentColor',
    'strokeWidth': 2.4,
    'strokeLinecap': 'round' as const,
    'strokeLinejoin': 'round' as const,
  };
  if (name === 'exit')
    return (
      <svg {...common}>
        <path d="M6 6 L18 18 M18 6 L6 18" />
      </svg>
    );
  if (name === 'details')
    return (
      <svg {...common}>
        <path d="M4 7 H20 M4 12 H20 M4 17 H14" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="M4 9 H8 L13 5 V19 L8 15 H4 Z" fill="currentColor" />
      {name === 'sound' ? (
        <path d="M16.5 8.5 Q19 12 16.5 15.5 M19 6 Q23 12 19 18" />
      ) : (
        <path d="M16 9 L22 15 M22 9 L16 15" />
      )}
    </svg>
  );
}

export function BigCount({
  state,
  onOpen,
}: {
  state: SessionState;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  // The pulse is for a number that went up; a number taken back (ADR-0020)
  // must not flash. Kept in a ref: the screen re-renders on every frame.
  const pulse = useRef({ prev: 0, n: 0 });
  const shownNow = state.reps.shown;
  if (shownNow > pulse.current.prev) pulse.current.n = shownNow;
  else if (shownNow < pulse.current.prev) pulse.current.n = 0;
  pulse.current.prev = shownNow;
  let body: ReactNode;
  if (state.support.timerMode) {
    body = (
      <div className="wsBig timer" data-testid="big-number">
        {clock(state.elapsedMs)}
      </div>
    );
  } else if (state.mode === 'hold' && state.hold) {
    body = (
      <div className="wsBigRow" data-testid="big-number">
        <div className="wsBig">
          {Math.floor(state.hold.heldMs / 1000)}
          {state.hold.targetMs !== null && (
            <span className="wsTarget">
              /{Math.round(state.hold.targetMs / 1000)}
            </span>
          )}
          <span className="wsUnit">{t('unit.s')}</span>
        </div>
        {state.hold.stopped && (
          <div className="wsProv" data-testid="clock-stopped">
            {t('hold.stopped')}
          </div>
        )}
      </div>
    );
  } else {
    const r = state.reps;
    // ADR-0020: the big number is the shown count (confirmed + held), from
    // the first rep. A small label says when part of it is not confirmed
    // yet, or that the count was taken back (neutral words, no voice).
    // MVP checklist A6: a number not confirmed yet is drawn in another style
    // (lighter, muted, dashed underline) until the engine confirms it.
    const provisional = isProvisional(r);
    body = (
      <div className="wsBigRow" data-testid="big-number">
        <div
          className="wsBig"
          data-testid="count"
          data-confirmed={r.confirmed}
          data-held={r.held}
          data-provisional={provisional ? 'true' : 'false'}
        >
          {/* A new key per number replays the pulse (R14-web, MS-15). */}
          <span
            key={r.shown}
            className={`wsNum${r.shown > 0 && r.shown === pulse.current.n ? ' pulse' : ''}${provisional ? ' unconfirmed' : ''}`}
            data-n={r.shown}
          >
            {r.shown}
          </span>
          {r.target !== null && <span className="wsTarget">/{r.target}</span>}
        </div>
        {r.withdrawn !== null ? (
          <div className="wsProv recount" role="status" data-testid="recount">
            {t('recount')}
          </div>
        ) : (
          r.held > 0 && (
            <div className="wsProv" data-testid="provisional">
              {t('confirming')}
            </div>
          )
        )}
      </div>
    );
  }
  return (
    <button
      type="button"
      className="wsCount"
      onClick={onOpen}
      aria-label={t('details')}
    >
      {body}
    </button>
  );
}

/** The main correction of a set; a hold also says for how long. */
export const mainCorrectionText = (
  s: NonNullable<SessionState['summary']>,
  locale: Locale
): string | null =>
  s.mainCorrection &&
  withTime(
    s.mainCorrection,
    s.hold ? (s.mainCorrectionKey?.count ?? null) : null,
    SESSION_CONTENT.coverage,
    locale
  );

/** How each card looks, and what the tests call it. */
export const CARDS: Record<
  Card['about'],
  { tone: 'danger' | 'attention' | 'info'; testId: string }
> = {
  safety: { tone: 'danger', testId: 'correction' },
  timer: { tone: 'attention', testId: 'timer-reason' },
  stopped: { tone: 'info', testId: 'hint' },
  correction: { tone: 'attention', testId: 'correction' },
  slowdown: { tone: 'attention', testId: 'slowdown' },
  hint: { tone: 'info', testId: 'hint' },
};

/** Tier 2: the one card (`cardOf`). */
export function Tier2Card({
  state,
  cameraStalled = false,
}: {
  state: SessionState;
  cameraStalled?: boolean;
}) {
  const { locale, t } = useI18n();
  const card = cardOf(state);
  if (!card) return null;
  const { tone, testId } = CARDS[card.about];
  const m = splitMessage(card.text, locale);
  return (
    <div
      className={`wsCard ${tone}`}
      role="status"
      data-testid={testId}
      data-kind={card.kind}
    >
      <StatusIcon tone={tone} size={30} />
      <div className="wsCardText">
        <div className="wsCardTitle">{m.title}</div>
        {m.detail && <div className="wsCardDetail">{m.detail}</div>}
        {cameraStalled && (
          <div className="wsCardDetail" data-testid="camera-stalled">
            {t('camera.stalledTitle')}. {t('camera.stalledDetail')}
          </div>
        )}
      </div>
    </div>
  );
}

export function CoachStrip({ state }: { state: SessionState }) {
  const line = state.coach;
  return (
    <div className="wsCoach" role="status" data-testid="coach-line">
      {line ? line.text : <span className="muted">…</span>}
    </div>
  );
}

export function DepthBar({
  pct,
  minPct,
}: {
  pct: number | null;
  minPct: number | null;
}) {
  const { t } = useI18n();
  if (pct === null) return null;
  const low = minPct !== null && pct < minPct;
  const fill = Math.max(0, Math.min(100, pct));
  return (
    <div className="depth" data-testid="depth">
      <div className="mLabel">{t('depth')}</div>
      <div className={`mValue ${low ? 'attentionText' : ''}`}>
        {Math.round(pct)}
        {t('depth.unit')}
        {pct > 100 && (
          <span className="over">
            {' '}
            ▸ {t('depth.over')} +{Math.round(pct - 100)}%
          </span>
        )}
      </div>
      <div className="depthBar" aria-hidden>
        <div
          className={`depthFill ${low ? 'low' : ''}`}
          style={{ width: `${fill}%` }}
        />
        {minPct !== null && (
          <div
            className="depthMin"
            style={{ left: `${minPct}%` }}
            title={`${t('depth.min')} ${minPct}%`}
          />
        )}
      </div>
      <div className="mHint">
        {minPct !== null && `${t('depth.min')} ${minPct}% · `}
        {t('depth.hint')}
      </div>
    </div>
  );
}

/** One rep: good, to improve, or (neutral) not seen well enough to say. */
export function RepChip({
  r,
  judged = true,
}: {
  r: SessionState['repHistory'][number];
  /** False: form is not judged on this data, whatever was measured. */
  judged?: boolean;
}) {
  const { t } = useI18n();
  const assessed = r.assessed && judged;
  const tone = !assessed ? 'muted' : r.goodForm ? 'ok' : 'attention';
  return (
    <span
      className={`chip ${tone}`}
      data-tone={tone}
      title={
        assessed
          ? r.checks.map((c) => `${c.ok ? '✓' : '!'} ${c.label}`).join('\n')
          : t(judged ? 'rep.unassessed' : 'noForm.summary')
      }
    >
      <StatusIcon tone={tone} size={14} /> {r.n}
      {judged && ` · ${assessed ? r.score : t('rep.unclear')}`}
    </span>
  );
}

export function Details({
  state,
  def,
  processor,
  noForm,
  extra,
}: {
  state: SessionState | null;
  def: ExerciseDef;
  /** Why form is not judged on this data; reps and tempo still show. */
  noForm?: string | null;
  processor?: ProcessorInfo | null;
  extra?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const last = state?.lastRep ?? null;
  const tempo = last?.tempo;
  const judged = last?.assessed && !noForm;
  const fps = state?.support.fps ?? null;
  const fmt = (x: number) =>
    locale === 'vi' ? x.toFixed(1).replace('.', ',') : x.toFixed(1);
  return (
    <div className="details" data-testid="details">
      {state && state.mode === 'rep' && (
        <>
          <div className="metric">
            <div className="mLabel">{t('tempo')}</div>
            <div className="mValue">
              {tempo ? <Tempo tempo={tempo} /> : t('noData')}
            </div>
          </div>
          <DepthBar
            pct={judged ? last.romPct : null}
            minPct={def.rom?.minPct ?? null}
          />
          <div className="metric" data-testid="deductions">
            <div className="mLabel">
              {t('deductions')}
              {judged ? `: ${last.score}/100` : ''}
            </div>
            {noForm && <p className="muted">{noForm}</p>}
            {last && !last.assessed && !noForm && (
              <p className="muted" data-testid="rep-unassessed">
                {t('rep.unassessed')}
              </p>
            )}
            {judged && (
              <ul className="deductions">
                {last.deductions.length === 0 && (
                  <li className="muted">{t('deductions.none')}</li>
                )}
                {last.deductions.map((d) => (
                  <li key={d.id}>
                    −{fmt(d.points).replace(/[,.]0$/, '')} · {d.label}
                    {!d.shown && (
                      <span className="muted"> ({t('deductions.silent')})</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {!noForm && <div className="mHint">{t('score.formula')}</div>}
          </div>
          {state.repHistory.length > 0 && (
            <div className="metric">
              <div className="mLabel">{t('reps.list')}</div>
              <div className="chips">
                {state.repHistory.slice(-20).map((r) => (
                  <RepChip key={r.n} r={r} judged={!noForm} />
                ))}
              </div>
            </div>
          )}
          <SignalTrace
            signal={state.signal}
            t={state.t}
            label={`${t(angleKey(state.signal.measure))} (°)`}
          />
        </>
      )}
      <VoiceInfo />
      <div className="metric" data-testid="processor">
        <div className="mLabel">{t('processor')}</div>
        <div className="mValue">
          {processor?.delegate ?? '—'} · {fps === null ? '…' : fmt(fps)}{' '}
          {t('unit.fps')}
        </div>
        {processor?.reason && (
          <div className="mHint">
            {t(`delegate.${processor.reason}` as 'delegate.faster')}
            {processor.gpuMs !== null &&
              ` · GPU ${fmt(processor.gpuMs)} ${t('ms.frame')}`}
            {processor.cpuMs !== null &&
              ` · CPU ${fmt(processor.cpuMs)} ${t('ms.frame')}`}
          </div>
        )}
      </div>
      {extra}
    </div>
  );
}

function VoiceInfo() {
  const { t, locale } = useI18n();
  const v = useVoice();
  const text =
    locale !== 'vi'
      ? t('voice.en')
      : v.engine === 'pack'
        ? fillSlots(t('voice.pack'), { n: String(v.clips) })
        : t(`voice.${v.engine}` as 'voice.off');
  return (
    <div className="metric" data-testid="voice-engine" data-engine={v.engine}>
      <div className="mLabel">{t('voice')}</div>
      <div className="mHint">{text}</div>
    </div>
  );
}

/** The end of one set: two numbers, never "valid" (DESIGN §6.4). */
export function SetSummaryCard({
  state,
  children,
  noForm = false,
}: {
  state: SessionState;
  children?: ReactNode;
  /** Form is not judged on this data (R14-web, MS-15 d). */
  noForm?: boolean;
}) {
  const { t, locale } = useI18n();
  const s = state.summary;
  if (!s) return null;
  return (
    <section className="wsSheet" data-testid="summary">
      <h2>{t('summary')}</h2>
      <dl>
        {state.mode === 'rep' ? (
          <>
            <dt>{t('counted')}</dt>
            <dd data-testid="counted">
              {s.confirmedReps} {t('unit.reps')}
              {s.unconfirmedReps > 0 && (
                <span className="muted small" data-testid="unconfirmed">
                  {' '}
                  (
                  {fillSlots(t('summary.unconfirmed'), {
                    n: String(s.unconfirmedReps),
                  })}
                  )
                </span>
              )}
            </dd>
            <dt>{t('goodForm')}</dt>
            <dd data-testid="good-form">
              {noForm ? (
                t('noForm.summary')
              ) : (
                <>
                  {s.graded && s.assessedReps > 0
                    ? fillSlots(t('outOf'), {
                        n: String(s.goodFormReps),
                        m: String(s.assessedReps),
                      })
                    : t('noForm.summary')}{' '}
                  {s.graded && (
                    <span className="muted small">({t('goodForm.hint')})</span>
                  )}
                </>
              )}
            </dd>
          </>
        ) : (
          <>
            <dt>{t('summary.held')}</dt>
            <dd>
              {seconds(s.heldMs ?? 0, locale)} {t('unit.s')}
            </dd>
          </>
        )}
        <dt>{t('summary.time')}</dt>
        <dd>
          {seconds(s.durationMs, locale)} {t('unit.s')}
        </dd>
        {s.avgTempo && (
          <>
            <dt>{t('summary.tempo')}</dt>
            <dd>
              <Tempo tempo={s.avgTempo} />
            </dd>
          </>
        )}
        {s.avgScore !== null && (
          <>
            <dt>{t('summary.score')}</dt>
            <dd>{Math.round(s.avgScore)}/100</dd>
          </>
        )}
      </dl>
      {!noForm && state.mode === 'rep' && (
        <Coverage
          s={{
            counted: s.confirmedReps,
            assessed: s.assessedReps,
            missed: s.missed,
          }}
          graded={s.graded}
          skipCount
        />
      )}
      {!noForm && state.mode === 'hold' && s.heldSeen !== null && (
        <p className="coverage" data-testid="coverage">
          {fillSlots(SESSION_CONTENT.coverage.summary.hold[locale], {
            n: String(Math.round(100 * s.heldSeen)),
          })}
        </p>
      )}
      {!noForm && (s.mainCorrection || state.mode === 'rep') && (
        <CorrectionCard
          correction={mainCorrectionText(s, locale)}
          counted={s.confirmedReps}
          assessed={s.assessedReps}
          graded={s.graded}
          title={t('summary.main')}
          testId="main-correction"
        />
      )}
      {state.rest && (
        <div className="rest" data-testid="rest">
          <div className="mLabel">
            {state.status === 'restOver' ? t('restOver') : t('rest')}
          </div>
          <div className="restValue">{clock(state.rest.remainingMs)}</div>
        </div>
      )}
      {children}
    </section>
  );
}

/** What a finished set counted: valid reps, or milliseconds held. */
export function countedOf(state: SessionState | null): number {
  const s = state?.summary;
  if (!s) return 0;
  return state.mode === 'rep' ? s.confirmedReps : (s.heldMs ?? 0);
}

/** From here on the details are a panel at the side (styles.css). */
const WIDE = '(min-width: 1024px)';

export function WorkoutScreen(p: WorkoutScreenProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  // Another step, another screen: the drawer does not stay over it.
  const [phase, setPhase] = useState(p.phase);
  if (phase !== p.phase) {
    setPhase(p.phase);
    setOpen(false);
  }
  const voiceEngine = useVoice().engine;
  const raw = p.state;
  // No form judgement: only safety stays (rule 6), with the slowdown card.
  const st =
    raw && p.noForm && raw.correction && raw.correction.kind !== 'safety'
      ? { ...raw, correction: null }
      : raw;
  const c = st?.correction ?? null;
  const highlight =
    c && c.ruleId && !p.quiet
      ? highlightFor(p.def, [{ ruleId: c.ruleId, severity: c.severity }])
      : undefined;
  const ended = st?.summary != null;
  const mainRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [muscleView] = useMuscleView();
  const measure = useCallback(
    (w: number, h: number) => measureStage(mainRef.current, w, h),
    []
  );
  // Esc closes the drawer; the focus goes in with it and comes back out.
  const rootRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (!open) {
      // Back to where it was opened from, unless a new sheet has the focus.
      const at = document.activeElement;
      const loose = at === document.body || drawerRef.current?.contains(at);
      if (wasOpen.current && loose)
        toggleRef.current?.focus({ preventScroll: true });
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    drawerRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    // On a wide screen it is a panel at the side and covers nothing.
    const wide = window.matchMedia(WIDE);
    const onWide = () => setOpen(false);
    window.addEventListener('keydown', onKey);
    wide.addEventListener('change', onWide);
    return () => {
      window.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
    };
  }, [open]);
  const openDrawer = () => {
    if (!window.matchMedia(WIDE).matches) setOpen(true);
  };
  useInertBehind(rootRef);
  // Full screen: the page under it must not scroll (DESIGN §6.1).
  useEffect(() => {
    document.body.classList.add('wsOpen');
    return () => document.body.classList.remove('wsOpen');
  }, []);
  return (
    <div
      className={`ws ${open ? 'drawerOpen' : ''} ${p.stage ? 'wsStaged' : ''}`}
      data-testid="workout-screen"
      ref={rootRef}
      role="region"
      aria-label={p.title}
      tabIndex={-1}
    >
      <div className="wsMain" ref={mainRef}>
        {p.videoRef && (
          <video
            ref={p.videoRef}
            muted
            playsInline
            className={`wsVideo ${p.mirrored ? 'mirror' : ''} ${p.cameraStalled ? 'stalled' : ''}`}
            hidden={!p.showVideo}
          />
        )}
        <AvatarCanvas
          landmarks={p.frame?.lm ?? null}
          t={p.frame?.t}
          aspect={p.aspect}
          fit={p.fit}
          box={p.box ?? null}
          mirrored={p.mirrored}
          minVis={p.def.postureGate.minVisibility}
          highlight={highlight}
          muscles={
            muscleView && p.muscles && !p.quiet && !ended
              ? livePaint(p.def.id, p.muscles.drive, reduced)
              : null
          }
          className="wsAvatar"
          stage={
            p.stage
              ? {
                  posture: postureFor(p.def.id),
                  seed: p.stageSeed ?? null,
                  measure,
                  reduced,
                }
              : null
          }
        />
        <header className="wsTop">
          <div className="wsTitle">
            <strong>{p.title}</strong>
            {p.setLabel && <span data-testid="set-label">{p.setLabel}</span>}
            {p.role && (
              <span className="wsRole" data-testid="avatar-role">
                {p.role}
              </span>
            )}
            {p.noForm && (
              <span className="wsNoForm" data-testid="no-form" title={p.noForm}>
                {t('noForm.badge')}
              </span>
            )}
          </div>
          {p.onToggleVideo && (
            <label className="wsToggle">
              <input
                type="checkbox"
                checked={!p.showVideo}
                onChange={p.onToggleVideo}
                data-testid="avatar-only"
              />
              {t('avatarOnly')}
            </label>
          )}
          {voiceEngine === 'local' && (
            <span className="badge info" data-testid="voice-temporary">
              {t('voice.local.short')}
            </span>
          )}
          <button
            type="button"
            className="wsIcon"
            onClick={p.onToggleMute}
            aria-pressed={p.muted}
            aria-label={p.muted ? t('unmute') : t('mute')}
            title={p.muted ? t('unmute') : t('mute')}
            data-testid="mute"
          >
            <Icon name={p.muted ? 'muted' : 'sound'} />
          </button>
          <button
            type="button"
            className="wsIcon detailsBtn"
            ref={toggleRef}
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label={t('details')}
            title={t('details')}
            data-testid="details-toggle"
          >
            <Icon name="details" />
          </button>
          <button
            type="button"
            className="wsIcon"
            onClick={p.onExit}
            aria-label={t('exit')}
            title={t('exit')}
            data-testid="exit"
          >
            <Icon name="exit" />
          </button>
        </header>
        {/* The legend has the card's place: a card replaces it. */}
        {st &&
          !p.quiet &&
          !ended &&
          (!p.cameraStalled || c?.kind === 'safety') && (
            <Tier2Card state={st} cameraStalled={p.cameraStalled} />
          )}
        {p.cameraStalled && (p.quiet || c?.kind !== 'safety') && (
          <div
            className="wsCard attention"
            role="status"
            data-testid="camera-stalled"
          >
            <StatusIcon tone="attention" size={30} />
            <div className="wsCardText">
              <div className="wsCardTitle">{t('camera.stalledTitle')}</div>
              <div className="wsCardDetail">{t('camera.stalledDetail')}</div>
            </div>
          </div>
        )}
        {st && !p.quiet && !ended && p.muscles && !p.cameraStalled && (
          <MuscleLegend exercise={p.def.id} load={p.muscles.load} />
        )}
        {/* Under the open drawer nothing can be reached. */}
        <div className="wsUnder" inert={open}>
          {st && !p.quiet && !ended && (
            <div className="wsBottom">
              <BigCount state={st} onOpen={openDrawer} />
              {p.cameraStalled ? (
                <div
                  className="wsCoach"
                  role="status"
                  data-testid="camera-stalled-coach"
                >
                  {c?.kind === 'safety' ? t('camera.stalledTitle') + ' · ' : ''}
                  {t('camera.stalledDetail')}
                </div>
              ) : (
                <CoachStrip state={st} />
              )}
              {p.actions && <div className="wsActions">{p.actions}</div>}
            </div>
          )}
          {p.overlay}
          {st && ended && !p.quiet && (
            <div className="wsOverlay scroll">
              <SetSummaryCard state={st} noForm={!!p.noForm}>
                {p.noForm && <p className="mHint">{p.noForm}</p>}
                <SetMuscles
                  exercise={p.def.id}
                  work={p.muscles ?? null}
                  counted={countedOf(st)}
                />
              </SetSummaryCard>
            </div>
          )}
        </div>
      </div>
      <aside
        className="wsDrawer"
        aria-label={t('details')}
        ref={drawerRef}
        tabIndex={-1}
      >
        <div className="wsDrawerHead">
          <strong>{t('details')}</strong>
          <button
            type="button"
            className="wsIcon closeBtn"
            onClick={() => setOpen(false)}
            aria-label={t('close')}
          >
            <Icon name="exit" />
          </button>
        </div>
        <Details
          state={st}
          def={p.def}
          processor={p.processor}
          noForm={p.noForm}
          extra={
            <>
              <div className="metric">
                <MuscleSwitch />
                <MuscleInfo exercise={p.def.id} />
              </div>
              {p.drawerExtra}
            </>
          }
        />
      </aside>
    </div>
  );
}

/** "Hiệp 1/2" */
export function setLabel(
  t: (k: 'setOf') => string,
  n: number,
  m: number
): string {
  return fillSlots(t('setOf'), { n: String(n), m: String(m) });
}
