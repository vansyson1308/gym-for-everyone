/**
 * Design tokens as CSS variables, set through the CSSOM: the page's CSP
 * (style-src 'self') blocks inline <style> text, not CSSOM writes.
 */
import { colors, muscleLevels, radius, spacing } from '@gfe/tokens';

export function applyTokens(): void {
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(colors)) {
    root.setProperty(
      `--c-${k.replace(/[A-Z]/g, (x) => `-${x.toLowerCase()}`)}`,
      v
    );
  }
  for (const [k, v] of Object.entries(spacing))
    root.setProperty(`--s-${k}`, `${v}px`);
  for (const [k, v] of Object.entries(radius))
    root.setProperty(`--r-${k}`, `${v}px`);
  muscleLevels.forEach((v, i) => root.setProperty(`--c-muscle-${i + 1}`, v));
}
