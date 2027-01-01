/**
 * Where the health check stands in the way (R30): the first camera workout,
 * and again 180 days later. Nothing else waits for it: the no-camera sample
 * (`src=replay:…`), the preview, the lesson and scoring a video go on as
 * before, and so does every screen of the training tab until the camera is
 * about to start.
 *
 * The guided workout itself is not changed for this. Two places start the
 * camera there, and both are caught here:
 * - a link that starts at once (`quick=1`, "Thử ngay 5 squat"): the check is
 *   shown in place of the workout, which opens after it (the tap on
 *   "Continue" is then the tap that starts the camera);
 * - the setup sheet's start button (`data-testid="setup-start"`): its click
 *   is stopped on the way down, the check opens over the page, and after it
 *   the same button is pressed again. tests/health.spec.ts fails if that
 *   button is ever reached without the check.
 */
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { healthCheck } from '../lib/healthCheck';
import { useI18n } from '../lib/i18n';
import { HealthCheck } from './HealthCheck';
import { useFocusHere, useInertBehind } from './Sheet';

/** The button of the guided workout that starts the camera. */
export const CAMERA_START = '[data-testid="setup-start"]';

/** The check over the page: nothing behind it can be reached meanwhile. */
function Overlay({
  onDone,
  onBack,
}: {
  onDone: () => void;
  onBack: () => void;
}) {
  const { t } = useI18n();
  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLElement>(null);
  useInertBehind(wrap);
  useFocusHere(box);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onBack]);
  return (
    <div className="healthOverlay" ref={wrap}>
      <section
        ref={box}
        className="wsSheet"
        role="dialog"
        aria-modal="true"
        aria-label={t('health.title')}
        tabIndex={-1}
        data-testid="health-check"
      >
        <HealthCheck onDone={onDone} onBack={onBack} />
      </section>
    </div>
  );
}

/** The same, as the page itself (before a workout that starts at once). */
function InPage({
  onDone,
  onBack,
}: {
  onDone: () => void;
  onBack: () => void;
}) {
  const { t } = useI18n();
  const box = useRef<HTMLElement>(null);
  useFocusHere(box);
  return (
    <section
      ref={box}
      className="page healthPage"
      aria-label={t('health.title')}
      tabIndex={-1}
      data-testid="health-check"
    >
      <HealthCheck onDone={onDone} onBack={onBack} />
    </section>
  );
}

export function HealthGate({
  camera,
  quick,
  children,
}: {
  /** The workout uses the camera (not the no-camera sample). */
  camera: boolean;
  /** It starts the camera as soon as it opens. */
  quick: boolean;
  children: ReactNode;
}) {
  /** Passed in this page already (also when the browser keeps nothing). */
  const passed = useRef(false);
  const due = () => camera && !passed.current && !healthCheck.isCurrent();
  const [asking, setAsking] = useState<'page' | 'over' | null>(() =>
    quick && due() ? 'page' : null
  );
  /** The button whose click waits for the check. */
  const waiting = useRef<HTMLElement | null>(null);
  const [resume, setResume] = useState(0);
  // After the check has gone (and what it made inert is back): the click.
  useEffect(() => {
    if (resume === 0) return;
    const b = waiting.current;
    waiting.current = null;
    if (b?.isConnected) b.click();
  }, [resume]);

  const onClickCapture = (e: MouseEvent) => {
    if (asking !== null || !(e.target instanceof Element)) return;
    const b = e.target.closest<HTMLElement>(CAMERA_START);
    if (!b || (b as HTMLButtonElement).disabled || !due()) return;
    e.preventDefault();
    e.stopPropagation();
    waiting.current = b;
    setAsking('over');
  };
  const done = () => {
    passed.current = true;
    const over = asking === 'over';
    setAsking(null);
    if (over) setResume((n) => n + 1);
  };

  if (asking === 'page')
    return (
      <InPage
        onDone={done}
        onBack={() => {
          window.location.hash = '#/';
        }}
      />
    );
  return (
    <div className="healthGate" onClickCapture={onClickCapture}>
      {children}
      {asking === 'over' && (
        <Overlay
          onDone={done}
          onBack={() => {
            waiting.current = null;
            setAsking(null);
          }}
        />
      )}
    </div>
  );
}
