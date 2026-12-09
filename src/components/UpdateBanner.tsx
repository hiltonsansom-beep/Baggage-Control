// The update banner (SPEC.md, "Storage, offline and updates"): shown while a
// new version is waiting. Only the Reload button reloads.
import { useSyncExternalStore } from 'react';
import type { Updates } from '../pwa/updates';

export function UpdateBanner({ updates }: { updates: Updates }) {
  const waiting = useSyncExternalStore(updates.subscribe, updates.isWaiting);
  if (!waiting) return null;
  return (
    <div className="update-banner" role="status">
      <p>A new version of Baggage Control is ready.</p>
      <button type="button" className="button primary compact" onClick={updates.reloadNow}>
        Reload
      </button>
    </div>
  );
}
