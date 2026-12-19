/**
 * Test hooks the page publishes on `window` (declared again here because
 * the Playwright tests compile without the app's sources). Keep the types
 * in step with src/components/SharePanel.tsx, src/pages/Home.tsx and
 * src/modes/Guided.tsx.
 */
export {};

declare global {
  interface Window {
    __gfeShare?: {
      card?: { size: 'portrait' | 'square'; bytes: number };
      clip?: { type: string; bytes: number; ms: number } | null;
      outcome?: string;
    };
    __gfeTap?: number;
    __gfeFirstCount?: number;
    __gfeGo?: number;
  }
}
