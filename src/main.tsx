import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { applyTheme } from './theme';
import { App } from './App';
import { DatabaseGate } from './components/DatabaseGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ErrorScreen } from './components/ErrorScreen';
import { startUpdates } from './pwa/updates';
import { requestPersistence } from './storage/persistence';
import './index.css';

applyTheme();

// SPEC.md: on launch, ask for persistent storage. Settings shows the result.
void requestPersistence();

// Registers the service worker that caches the app for offline use, and
// watches for new versions for the update banner.
const updates = startUpdates({ registerSW, reload: () => window.location.reload(), page: document });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* If the database cannot be opened or a screen fails to load or crashes, show the error screen, not a blank page. */}
    <ErrorBoundary fallback={<ErrorScreen />}>
      <DatabaseGate>
        <App updates={updates} />
      </DatabaseGate>
    </ErrorBoundary>
  </StrictMode>,
);
