import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { applyTheme } from './theme';
import { App } from './App';
import './index.css';

applyTheme();

// Registers the service worker that caches the app for offline use.
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
