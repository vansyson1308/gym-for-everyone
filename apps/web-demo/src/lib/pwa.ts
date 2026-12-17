/**
 * Service worker registration (R13 MS-13, ADR-0016): production builds only
 * (the dev server serves source files the list does not know). When a new
 * version has installed next to the running one, `useUpdate` turns true and
 * the page offers a reload; `applyUpdate` hands over to it and reloads once
 * the new worker controls the page. Nothing here talks to the network: the
 * browser fetches sw.js from the page's own origin.
 */
import { useSyncExternalStore } from 'react';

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
