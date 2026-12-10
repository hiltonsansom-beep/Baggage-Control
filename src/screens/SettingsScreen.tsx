import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { lastExportedLine, readLastExported } from '../backup/lastExported';
import { ExportBackup } from '../components/ExportBackup';
import { ImportBackup } from '../components/ImportBackup';
import { TagManager } from '../components/TagManager';
import { db } from '../db/db';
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
      'The phone may clear Baggage Control’s data if storage runs low. Export a backup now and then, and keep it somewhere safe.',
    warn: true,
  },
  unsupported: {
    title: 'Not available',
    detail: 'This browser cannot make storage persistent. Export a backup now and then, and keep it somewhere safe.',
    warn: true,
  },
  error: {
    title: 'Unknown',
    detail: 'The browser did not answer the request for persistent storage.',
    warn: true,
  },
};

/** Set at build time from package.json and git (vite.config.ts), so an update can be confirmed at a glance. */
const VERSION_LABEL = `Version ${__APP_VERSION__} · ${__APP_COMMIT__}`;

export function SettingsScreen() {
  const [persistence, setPersistence] = useState<PersistenceResult | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  // When the last successful export finished. Kept on the phone, outside the database (SPEC.md, phase 8).
  const [lastExported, setLastExported] = useState(() => readLastExported());
  // The line only warns while the phone holds data. Until that is known, it does not.
  const isEmpty = useLiveQuery(() => db.isEmpty(), []);

  useEffect(() => {
    let active = true;
    requestPersistence().then((result) => {
      if (active) setPersistence(result);
    });
    return () => {
      active = false;
    };
  }, []);

  function showImport(open: boolean) {
    setImportOpen(open);
    // An export made from the import screen's export-first offer counts too, so look again on the way back.
    if (!open) setLastExported(readLastExported());
    window.scrollTo(0, 0);
  }

  // The full import screen (SPEC.md, "Export, import and updates in phase 7").
  if (importOpen) {
    return (
      <>
        <header className="screen-header">
          <button type="button" className="button secondary back" onClick={() => showImport(false)}>
            Back to Settings
          </button>
          <h1>Import</h1>
          <p className="muted">Replace everything on this phone with the contents of a backup file.</p>
        </header>
        <ImportBackup chooseLabel="Choose a backup file" />
      </>
    );
  }

  const text = persistence && PERSISTENCE_TEXT[persistence];
  const exported = lastExportedLine(lastExported, isEmpty === false);

  return (
    <>
      <header className="screen-header">
        <h1>Settings</h1>
        <p className="muted small">{VERSION_LABEL}</p>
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
        <h2 className="group-title">Export</h2>
        <div className="card stack">
          <p className="muted">
            Save everything on this phone, deleted records included, to one backup file. On iPhone, choose Save to Files.
          </p>
          <p className={exported.warn ? 'strong warn-text' : 'strong'}>{exported.text}</p>
          <ExportBackup
            onFinished={(result) => {
              // A closed share sheet records nothing (see saveAndRecord), so there is nothing new to show.
              if (result !== 'cancelled') setLastExported(readLastExported());
            }}
          />
        </div>
      </section>

      <section className="group">
        <h2 className="group-title">Import</h2>
        <div className="card stack">
          <p className="muted">Replace everything on this phone with the contents of a backup file.</p>
          <button type="button" className="button secondary" onClick={() => showImport(true)}>
            Import a backup
          </button>
        </div>
      </section>
    </>
  );
}
