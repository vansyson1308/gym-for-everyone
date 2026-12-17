/** Keeps the screen on during a workout; silent where unsupported. */
type Sentinel = { release: () => Promise<void> };

let current: Sentinel | null = null;
let wanted = false;

async function request(): Promise<void> {
  const wl = (
    navigator as Navigator & {
      wakeLock?: { request: (t: 'screen') => Promise<Sentinel> };
    }
  ).wakeLock;
  if (!wl || current) return;
  try {
    current = await wl.request('screen');
  } catch {
    current = null;
  }
}

function onVisible() {
  // The browser drops the lock when the tab hides; take it back.
  if (wanted && document.visibilityState === 'visible') {
    current = null;
    request().catch(() => undefined);
  }
}

export function keepAwake(on: boolean): void {
  wanted = on;
  if (on) {
    document.addEventListener('visibilitychange', onVisible);
    request().catch(() => undefined);
  } else {
    document.removeEventListener('visibilitychange', onVisible);
    const c = current;
    current = null;
    c?.release().catch(() => undefined);
  }
}
