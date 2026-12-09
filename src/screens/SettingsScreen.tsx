import { useEffect, useState } from 'react';
import { ImportBackup } from '../components/ImportBackup';
import { TagManager } from '../components/TagManager';
import { requestPersistence, type PersistenceResult } from '../storage/persistence';

const PERSISTENCE_TEXT: Record<PersistenceResult, { title: string; detail: string; warn: boolean }> = {
  granted: {
    title: 'Persistent',
    detail: 'This phone will keep Baggage Control’s data even when space runs low.',
    warn: false,
  },
  denied: {
    title: 'Not persistent',
    detail:
      'The phone may clear Baggage Control’s data if storage runs low. Keep seed.json somewhere safe so you can import it again.',
    warn: true,
  },
  unsupported: {
    title: 'Not available',
    detail: 'This browser cannot make storage persistent. Keep seed.json somewhere safe.',
    warn: true,
  },
  error: {
    title: 'Unknown',
    detail: 'The browser did not answer the request for persistent storage.',
    warn: true,
  },
};

export function SettingsScreen() {
  const [persistence, setPersistence] = useState<PersistenceResult | null>(null);

  useEffect(() => {
    let active = true;
    requestPersistence().then((result) => {
      if (active) setPersistence(result);
    });
    return () => {
      active = false;
    };
  }, []);

  const text = persistence && PERSISTENCE_TEXT[persistence];

  return (
    <>
      <header className="screen-header">
        <h1>Settings</h1>
      </header>

      <section className="group">
        <h2 className="group-title">Storage</h2>
        <div className="card stack">
          {text ? (
            <>
              <p className={text.warn ? 'strong warn-text' : 'strong'}>{text.title}</p>
              <p className="muted">{text.detail}</p>
            </>
          ) : (
            <p className="muted">Checking…</p>
          )}
        </div>
      </section>

      <section className="group">
        <h2 className="group-title">Tags</h2>
        <TagManager />
      </section>

      <section className="group">
        <h2 className="group-title">Import</h2>
        <div className="card stack">
          <p className="muted">Replace everything on this phone with the contents of a backup file.</p>
          <ImportBackup />
        </div>
      </section>
    </>
  );
}
