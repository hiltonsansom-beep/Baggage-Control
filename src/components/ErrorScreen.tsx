// The screen shown in place of a blank page when the app cannot load its data
// (SPEC.md, "Load errors in Housekeeping"). It only reads: nothing is written.
// The words and the checks are in src/errors/loadFailure.ts.
import { useEffect, useState } from 'react';
import { db } from '../db/db';
import { backupOffer, canReadData, LOAD_FAILURE_TEXT as text, tryAgain } from '../errors/loadFailure';
import { ErrorBoundary } from './ErrorBoundary';
import { ExportBackup } from './ExportBackup';

export function ErrorScreen() {
  // null while checking whether the data can still be read.
  const [readable, setReadable] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    canReadData(db).then((ok) => {
      if (active) setReadable(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  const offer = backupOffer(readable);

  return (
    <main className="screen">
      <header className="screen-header">
        <h1>{text.title}</h1>
        <p>{text.explanation}</p>
        <p className="muted">{text.tryAgainHint}</p>
      </header>
      <div className="card stack">
        <button type="button" className="button primary" onClick={() => tryAgain(window.location)}>
          {text.tryAgain}
        </button>
        {offer.note && <p className="muted">{offer.note}</p>}
        {offer.showExport && (
          // The export reads the data again. If that fails, say so rather than leave a gap.
          <ErrorBoundary fallback={<p className="muted">{text.cannotExport}</p>}>
            <ExportBackup />
          </ErrorBoundary>
        )}
      </div>
    </main>
  );
}
