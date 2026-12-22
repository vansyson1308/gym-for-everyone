/**
 * A sheet over the workout (R21). Two things it does for every step:
 * - a tap meant for the screen before it does nothing here: a quick double
 *   tap on "Tạm dừng" must not press "Kết thúc buổi" as well;
 * - it takes the focus when it opens and gives it back when it closes.
 */
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

/** How long a sheet ignores taps after it appears, ms. */
export const SETTLE_MS = 500;

/**
 * Everything around `ref` cannot be reached while it is on screen, by tap,
 * keyboard or screen reader: the page lies hidden under it.
 */
export function useInertBehind(
  ref: RefObject<HTMLElement | null>,
  active = true
): void {
  useEffect(() => {
    if (!active) return;
    const off: Element[] = [];
    for (let el = ref.current; el && el !== document.body;) {
      const parent: HTMLElement | null = el.parentElement;
      for (const x of parent?.children ?? [])
        if (x !== el && !x.hasAttribute('inert') && x.tagName !== 'SCRIPT') {
          x.setAttribute('inert', '');
          off.push(x);
        }
      el = parent;
    }
    return () => off.forEach((x) => x.removeAttribute('inert'));
  }, [ref, active]);
}

/** Focus goes to `ref` when it appears, and back when it is gone. */
export function useFocusHere(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const before = document.activeElement;
    ref.current?.focus({ preventScroll: true });
    return () => {
      if (before instanceof HTMLElement && before.isConnected)
        before.focus({ preventScroll: true });
    };
  }, [ref]);
}

/** Its content cannot be tapped for a moment after it appears. */
function Settle({ children }: { children: ReactNode }) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(id);
  }, []);
  return <div inert={!settled}>{children}</div>;
}

/** The same, for a step that lies in the page and covers nothing. */
export function SheetInPage({
  label,
  testId,
  className = '',
  data = {},
  children,
}: Omit<Parameters<typeof Sheet>[0], 'overlay' | 'modal'>) {
  const box = useRef<HTMLElement>(null);
  useFocusHere(box);
  // It takes the place of a longer one: its beginning may be above the screen.
  useEffect(() => {
    const el = box.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView();
  }, []);
  return (
    <section
      ref={box}
      className={`wsSheet ${className}`}
      aria-label={label}
      tabIndex={-1}
      data-testid={testId}
      {...attrs(data)}
    >
      <Settle>{children}</Settle>
    </section>
  );
}

const attrs = (data: Readonly<Record<string, string>>) =>
  Object.fromEntries(Object.entries(data).map(([k, v]) => [`data-${k}`, v]));

export function Sheet({
  label,
  testId,
  className = '',
  overlay = 'scroll',
  modal = false,
  data = {},
  children,
}: {
  label: string;
  testId?: string;
  className?: string;
  /** Where it lies: `scroll` fills the screen, `low` leaves the picture. */
  overlay?: 'scroll' | 'low';
  /** Nothing else on the page can be used (no toolbar of its own above). */
  modal?: boolean;
  /** `data-*` attributes, without the prefix. */
  data?: Readonly<Record<string, string>>;
  children: ReactNode;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLElement>(null);
  useInertBehind(wrap, modal);
  useFocusHere(box);
  return (
    <div className={`wsOverlay ${overlay}`} ref={wrap}>
      <section
        ref={box}
        className={`wsSheet ${className}`}
        role="dialog"
        aria-modal={modal || undefined}
        aria-label={label}
        tabIndex={-1}
        data-testid={testId}
        {...attrs(data)}
      >
        <Settle>{children}</Settle>
      </section>
    </div>
  );
}
