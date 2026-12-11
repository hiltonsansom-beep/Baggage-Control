import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { lastExportedLine, readLastExported } from '../backup/lastExported';
import { EXAMPLE_LIST } from '../backup/starterList';
import { CategoryManager } from '../components/CategoryManager';
import { ExportBackup } from '../components/ExportBackup';
import { ImportBackup } from '../components/ImportBackup';
import { ScreenHeader } from '../components/ScreenHeader';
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

/** Which import screen is open: a backup file from the phone, or the example list that comes with the app. */
type ImportScreen = 'backup' | 'example' | null;

export function SettingsScreen({
  startWithImport = false,
  onOpenWelcome,
}: {
  /** Open straight at the import screen, as the welcome screen's Import a backup does. */
  startWithImport?: boolean;
  /** How Baggage Control works: opens the help tour at its first page. */
  onOpenWelcome: () => void;
}) {
  const [persistence, setPersistence] = useState<PersistenceResult | null>(null);
  const [importOpen, setImportOpen] = useState<ImportScreen>(startWithImport ? 'backup' : null);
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

  function showImport(open: ImportScreen) {
    setImportOpen(open);
    // An export made from the import screen's export-first offer counts too, so look again on the way back.
    if (!open) setLastExported(readLastExported());
    window.scrollTo(0, 0);
  }

  // The full import screen (SPEC.md, "Export, import and updates in phase 7"). The example list
  // takes the same steps from the same code, with the list already chosen (SPEC.md, "Friend-ready").
  if (importOpen) {
    const example = importOpen === 'example';
    return (
      <>
        <ScreenHeader>
          <button type="button" className="button secondary back" onClick={() => showImport(null)}>
            Back to Settings
          </button>
          <h1>{example ? 'Use the example list' : 'Import'}</h1>
          <p className="muted">
            {example
              ? 'Replace everything on this phone, trips included, with the example list: general items, categories, tags and tasks to make your own.'
              : 'Replace everything on this phone with the contents of a backup file.'}
          </p>
        </ScreenHeader>
        {example ? (
          <ImportBackup key="example" chooseLabel="Use the example list" bundled={EXAMPLE_LIST} />
        ) : (
          <ImportBackup key="backup" chooseLabel="Choose a backup file" />
        )}
      </>
    );
  }

  const text = persistence && PERSISTENCE_TEXT[persistence];
  const exported = lastExportedLine(lastExported, isEmpty === false);

  return (
    <>
      <ScreenHeader>
        <h1>Settings</h1>
        <p className="muted small">{VERSION_LABEL}</p>
      </ScreenHeader>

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
        <h2 className="group-title">Categories</h2>
        <CategoryManager />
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
          <button type="button" className="button secondary" onClick={() => showImport('backup')}>
            Import a backup
          </button>
          <p className="muted">
            Or start again from the example list, a general list of items, categories, tags and tasks. It replaces all data on
            this phone too.
          </p>
          <button type="button" className="button secondary" onClick={() => showImport('example')}>
            Use the example list
          </button>
        </div>
      </section>

      <section className="group">
        <h2 className="group-title">Help</h2>
        <div className="card stack">
          <p className="muted">A short tour of the app. The question mark at the top of every screen opens it too, at the page for that screen.</p>
          <button type="button" className="button secondary" onClick={onOpenWelcome}>
            How Baggage Control works
          </button>
        </div>
      </section>
    </>
  );
}
