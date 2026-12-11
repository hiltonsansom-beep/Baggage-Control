// The import flow (SPEC.md, "Export and import" and "Export, import and
// updates in phase 7"): choose a file, check format and version, show the
// record counts, offer to export the current data first, confirm, then
// replace all data on the phone and report the result. Used by the import
// screen in Settings and by the empty Masterfile tab, and with the example list
// that comes with the app (SPEC.md, "Friend-ready"). The steps are decided by
// importFlow; this file only shows them.
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useReducer, useRef, type ChangeEvent } from 'react';
import type { RecordCounts } from '../backup/format';
import { fileChosen, IMPORT_START, importFlow, type ChosenFile } from '../backup/importFlow';
import { replaceAllData } from '../backup/importBackup';
import { db } from '../db/db';
import type { ListName } from '../db/types';
import { LIST_NAMES } from '../db/types';
import { saveFailureMessage } from '../storage/errors';
import { ExportBackup } from './ExportBackup';

const LIST_LABELS: Record<ListName, string> = {
  categories: 'Categories',
  tags: 'Tags',
  masterItems: 'Masterfile items',
  taskTemplates: 'Task templates',
  trips: 'Trips',
  bags: 'Bags',
  tripItems: 'Trip items',
  occasions: 'Occasions',
  tripTasks: 'Trip tasks',
};

export function ImportBackup({
  chooseLabel = 'Choose a file',
  onImported,
  bundled,
}: {
  chooseLabel?: string;
  /** Called with the imported counts once the data has been replaced. */
  onImported?: (counts: RecordCounts) => void;
  /**
   * A file that comes with the app, such as the example list. It is loaded and
   * chosen as soon as the screen opens, in place of a file from the phone, and then
   * takes the same steps. After Cancel, the button chooses it again.
   */
  bundled?: { fileName: string; load: () => Promise<string> };
}) {
  const [state, dispatch] = useReducer(importFlow, IMPORT_START);
  const inputId = useId();
  const isEmpty = useLiveQuery(() => db.isEmpty(), []);
  const bundledChosen = useRef(false);

  /** A file's text is ready: check it and show the next step. */
  function choose(fileName: string, text: string) {
    // While the check of the phone is still running, assume it holds data, so the export is offered.
    dispatch(fileChosen(fileName, text, isEmpty !== true, new Date().toISOString()));
  }

  async function chooseBundled() {
    if (!bundled) return;
    bundledChosen.current = true;
    let text: string;
    try {
      text = await bundled.load();
    } catch (e) {
      // The file could not be loaded: say so, as for a file that cannot be read. The button tries again.
      dispatch({
        type: 'fileChosen',
        fileName: bundled.fileName,
        result: { ok: false, errors: [saveFailureMessage(e)] },
        phoneHasData: isEmpty !== true,
      });
      return;
    }
    choose(bundled.fileName, text);
  }

  // The bundled file is chosen once, as soon as it is known whether the phone holds data.
  useEffect(() => {
    if (bundled && !bundledChosen.current && isEmpty !== undefined) void chooseBundled();
  });

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ''; // so the same file can be chosen again
    if (!file) return;
    let text: string;
    try {
      text = await file.text();
    } catch {
      dispatch({
        type: 'fileChosen',
        fileName: file.name,
        result: { ok: false, errors: ['This file could not be read.'] },
        phoneHasData: isEmpty !== true,
      });
      return;
    }
    choose(file.name, text);
  }

  function replace(file: ChosenFile) {
    dispatch({ type: 'replace' });
    replaceAllData(db, file.records).then(
      () => {
        dispatch({ type: 'importSucceeded' });
        onImported?.(file.counts);
      },
      (error: unknown) => dispatch({ type: 'importFailed', error }),
    );
  }

  const chooser = bundled ? (
    <button type="button" className="button primary" onClick={() => void chooseBundled()}>
      {chooseLabel}
    </button>
  ) : (
    <>
      <input id={inputId} className="visually-hidden" type="file" onChange={onFile} />
      <label htmlFor={inputId} className="button primary">
        {chooseLabel}
      </label>
    </>
  );

  const fileCard = (file: ChosenFile) => (
    <div className="card stack">
      <p className="strong">In “{file.fileName}”</p>
      <CountsTable counts={file.counts} />
    </div>
  );

  switch (state.step) {
    case 'choose':
      return <div className="stack">{chooser}</div>;

    case 'invalid':
      return (
        <div className="stack">
          <div className="notice warn" role="alert">
            <p className="strong">“{state.fileName}” can’t be imported.</p>
            <ul className="plain-list">
              {state.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
          {chooser}
        </div>
      );

    case 'offerExport':
      return (
        <div className="stack">
          {fileCard(state.file)}
          <div className="card stack">
            <p className="strong">Export what’s on this phone first?</p>
            <p className="muted">
              Importing replaces everything here. A backup of the current data means you can always come back to it.
            </p>
            <ExportBackup
              label="Export current data"
              onFinished={(result) => {
                // A closed share sheet saved nothing, so the offer stays open.
                if (result !== 'cancelled') dispatch({ type: 'exported' });
              }}
            />
            <button type="button" className="button secondary" onClick={() => dispatch({ type: 'skipExport' })}>
              Skip
            </button>
          </div>
          <button type="button" className="button secondary" onClick={() => dispatch({ type: 'cancel' })}>
            Cancel import
          </button>
        </div>
      );

    case 'confirm': {
      const phoneHasData = isEmpty !== true;
      return (
        <div className="stack">
          {fileCard(state.file)}
          {state.exported && (
            <p className="notice" role="status">
              The current data is exported. Keep that file until you are happy with the import.
            </p>
          )}
          <div className="card stack">
            <p className="strong">Replace all data on this phone?</p>
            <p className={phoneHasData ? 'warn-text' : 'muted'}>
              {phoneHasData
                ? 'Everything on this phone, including every trip, is replaced by the contents of this file. This cannot be undone.'
                : 'This phone has no data yet, so nothing will be lost.'}
            </p>
            <button
              type="button"
              className={phoneHasData ? 'button primary danger' : 'button primary'}
              onClick={() => replace(state.file)}
            >
              Replace all data
            </button>
            <button type="button" className="button secondary" onClick={() => dispatch({ type: 'cancel' })}>
              Cancel
            </button>
          </div>
        </div>
      );
    }

    case 'importing':
      return <p className="muted">Unpacking…</p>;

    case 'done':
      return (
        <div className="stack">
          <p className="notice" role="status">
            Import complete. All present and correct.
          </p>
          <div className="card stack">
            <p className="strong">Now on this phone</p>
            <CountsTable counts={state.counts} />
          </div>
        </div>
      );

    case 'failed':
      return (
        <div className="stack">
          <p className="notice warn" role="alert">
            {state.message}
          </p>
          {chooser}
        </div>
      );
  }
}

function CountsTable({ counts }: { counts: RecordCounts }) {
  return (
    <>
      <table className="counts">
        <tbody>
          {LIST_NAMES.map((list) => (
            <tr key={list}>
              <th scope="row">{LIST_LABELS[list]}</th>
              <td>{counts[list]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">Counts include anything deleted in the app, which is kept but not shown.</p>
    </>
  );
}
