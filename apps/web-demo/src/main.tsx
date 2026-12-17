import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { CUES, SESSION_CONTENT } from './lib/content';
import { listenForInstall, registerServiceWorker } from './lib/pwa';
import { applyTokens } from './lib/tokensCss';
import { voice } from './lib/voice';
import './styles.css';

voice.setContent(SESSION_CONTENT, CUES);
// Audio only after the person touches the page (DESIGN §6.9). Not on the
// update banner: in Chromium, starting the audio and the voice download in
// the same tap that sends SKIP_WAITING left the new service worker waiting
// (seen in tests/pwa.spec.ts, R13), and that tap reloads the page anyway.
function unlockOnTouch(e: PointerEvent): void {
  if (e.target instanceof Element && e.target.closest('.updateBanner')) return;
  document.removeEventListener('pointerdown', unlockOnTouch);
  voice.unlock().catch(() => undefined);
}
document.addEventListener('pointerdown', unlockOnTouch);

applyTokens();
registerServiceWorker();
listenForInstall();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
