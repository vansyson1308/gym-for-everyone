import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { colors, radius, spacing } from '@gfe/tokens';
import { App } from './App';
import './styles.css';

// Tokens as CSS variables through the CSSOM (allowed by the page's CSP).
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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
