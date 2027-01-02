/**
 * Service worker registration (R13 MS-13, ADR-0016): production builds only
 * (the dev server serves source files the list does not know). When a new
 * version has installed next to the running one, `useUpdate` turns true and
 * the page offers a reload; `applyUpdate` hands over to it and reloads once
 * the new worker controls the page. Nothing here talks to the network: the
 * browser fetches sw.js from the page's own origin.
 */
import { useSyncExternalStore } from 'react';
import {
  decideOffer,
  isIosSafari,
  type InstallEnv,
  type InstallOffer,
} from './installOffer';
import { IN_ANDROID_APP } from './shell';

export type { InstallOffer } from './installOffer';

let waiting: ServiceWorker | null = null;
/** Set by `applyUpdate`: the page reloads only after the person tapped. */
let asked = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function offer(w: ServiceWorker): void {
  // The worker that already controls this page is not an update: WebKit
  // can report the first install's 'installed' state after the page has
  // been claimed.
  if (w === navigator.serviceWorker.controller) return;
  waiting = w;
  emit();
}

export function registerServiceWorker(): void {
  // The Android app (ADR-0037) has every file in its APK and is updated by
  // the store: a worker would only keep a second copy of the model.
  if (IN_ANDROID_APP) return;
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  let reloading = false;
  sw.addEventListener('controllerchange', () => {
    // Only after the person asked for the new version: the first install
    // also takes control (clients.claim) and must never reload the page.
    if (!asked || reloading) return;
    reloading = true;
    location.reload();
  });
  window.addEventListener('load', () => {
    sw.register(`${import.meta.env.BASE_URL}sw.js`)
      .then((reg) => {
        if (reg.waiting && sw.controller) offer(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const w = reg.installing;
          w?.addEventListener('statechange', () => {
            if (w.state === 'installed' && sw.controller) offer(w);
          });
        });
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') void reg.update();
        });
      })
      .catch(() => {
        /* no worker: the page still works online */
      });
  });
}

export function applyUpdate(): void {
  if (!waiting) return;
  asked = true;
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

export function useUpdate(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => waiting !== null
  );
}

/**
 * Install offer (R14-web, MS-17 c): the browser's install prompt event is
 * kept here; the page offers it once, after the first finished workout.
 * The answer (Add or Not now) is the only thing stored, and only when the
 * person taps one of the two buttons.
 */
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export const INSTALL_KEY = 'gfe.install.v1';
let installEvent: InstallEvent | null = null;
/** Offered in this page load already (shown once). */
let offered = false;

export function listenForInstall(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e as InstallEvent;
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
  });
}

/** Already installed: opened from the home screen, or the Android app. */
export function isStandalone(): boolean {
  if (IN_ANDROID_APP) return true;
  const byMedia =
    typeof matchMedia !== 'undefined' &&
    matchMedia('(display-mode: standalone)').matches;
  // iOS Safari's own flag (older versions do not match the media query).
  const byIos =
    typeof navigator !== 'undefined' &&
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return byMedia || byIos;
}

/** What the page can offer now (null: installed, answered or offered). */
export function installOffer(
  env: InstallEnv = {
    standalone: isStandalone(),
    ios: typeof navigator !== 'undefined' && isIosSafari(navigator),
    answered: readAnswered(),
    event: installEvent !== null,
    offered,
  }
): InstallOffer {
  return decideOffer(env);
}

function readAnswered(): boolean {
  try {
    return localStorage.getItem(INSTALL_KEY) !== null;
  } catch {
    return false;
  }
}

export function markOffered(): void {
  offered = true;
}

/** The person's tap: Add (the browser's own prompt) or Not now. */
export async function answerInstall(add: boolean): Promise<void> {
  try {
    localStorage.setItem(INSTALL_KEY, add ? 'add' : 'later');
  } catch {
    /* private mode: offered again next time, nothing else */
  }
  const e = installEvent;
  installEvent = null;
  if (add && e) {
    await e.prompt();
    await e.userChoice.catch(() => undefined);
  }
}
