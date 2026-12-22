/**
 * Two rules for every change of screen (R21):
 * - a tap meant for the screen before does nothing on the next one: a quick
 *   double tap on "Xoá lịch sử" must not press "Xoá hết" as well;
 * - when the control with the focus goes away, the focus stays as near as it
 *   can instead of falling back to the top of the page.
 */
import { useEffect, type RefObject } from 'react';

/** How long new controls ignore taps after a change of screen, ms. */
export const SETTLE_MS = 500;

let timer: ReturnType<typeof setTimeout> | undefined;

/** The page just changed under the finger (`.settling` in styles.css). */
export function settle(): void {
  document.body.classList.add('settling');
  clearTimeout(timer);
  timer = setTimeout(
    () => document.body.classList.remove('settling'),
    SETTLE_MS
  );
}

/** Where the focus may rest: something with a beginning worth reading. */
const PLACE = '[tabindex], section, article, main';

export function useFocusKeeper(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let last: Element | null = null;
    /** Around `last` when it had the focus: once gone, it has no parents. */
    let around: HTMLElement[] = [];
    const onFocus = (e: FocusEvent) => {
      last = e.target as Element;
      around = [];
      for (let x = last.parentElement; x; x = x.parentElement)
        if (x.matches(PLACE)) around.push(x);
    };
    const seen = new MutationObserver(() => {
      if (!last || last.isConnected) return;
      const now = document.activeElement;
      if (now && now !== document.body) return;
      last = null;
      const to = around.find((x) => x.isConnected && !x.closest('[inert]'));
      if (!to) return;
      if (!to.hasAttribute('tabindex')) to.tabIndex = -1;
      to.focus({ preventScroll: true });
    });
    root.addEventListener('focusin', onFocus);
    seen.observe(root, { childList: true, subtree: true });
    return () => {
      root.removeEventListener('focusin', onFocus);
      seen.disconnect();
    };
  }, [ref]);
}
