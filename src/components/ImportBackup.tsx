// Import of a backup file in the seed.json layout (SPEC.md, Export and import):
// choose a file, check format and version, show the record counts, confirm,
// then replace all data on the phone. The full import screen comes in phase 7.
import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState, type ChangeEvent } from 'react';
import { parseBackup, type RecordCounts } from '../backup/format';
import { replaceAllData } from '../backup/importBackup';
import { db } from '../db/db';
import type { AllRecords, ListName } from '../db/types';
import { LIST_NAMES } from '../db/types';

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

type State =
  | { step: 'choose' }
  | { step: 'invalid'; fileName: string; errors: string[] }
  | { step: 'confirm'; fileName: string; records: AllRecords; counts: RecordCounts }
  | { step: 'importing' }
  | { step: 'done'; counts: RecordCounts }
  | { step: 'failed'; message: string };

export function ImportBackup({ chooseLabel = 'Choose a file' }: { chooseLabel?: string }) {
  const [state, setState] = useState<State>({ step: 'choose' });
  const inputId = useId();
  const isEmpty = useLiveQuery(() => db.isEmpty(), []);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ''; // so the same file can be chosen again
    if (!file) return;
    let text: string;
    try {
      text = await file.text();
    } catch {
      setState({ step: 'invalid', fileName: file.name, errors: ['This file could not be read.'] });
      return;
    }
    const result = parseBackup(text, new Date().toISOString());
    setState(
      result.ok
        ? { step: 'confirm', fileName: file.name, records: result.records, counts: result.counts }
        : { step: 'invalid', fileName: file.name, errors: result.errors },
    );
  }

  async function confirmImport(records: AllRecords, counts: RecordCounts) {
    setState({ step: 'importing' });
    try {
      await replaceAllData(db, records);
      setState({ step: 'done', counts });
    } catch (error) {
      setState({
        step: 'failed',
        message: `The import did not complete, and the data on this phone is unchanged. (${String(error)})`,
      });
    }
  }

  const chooser = (
    <>
      <input id={inputId} className="visually-hidden" type="file" onChange={onFile} />
      <label htmlFor={inputId} className="button primary">
        {chooseLabel}
      </label>
    </>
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

    case 'confirm':
      return (
        <div className="stack">
          <div className="card stack">
            <p className="strong">Ready to import “{state.fileName}”</p>
            <CountsTable counts={state.counts} />
          </div>
          <p className={isEmpty ? 'muted' : 'warn-text'}>
            {isEmpty
              ? 'This phone has no data yet, so nothing will be lost.'
              : 'This replaces all data on this phone, including any trips. It cannot be undone.'}
          </p>
          <button
            type="button"
            className="button primary"
            onClick={() => confirmImport(state.records, state.counts)}
          >
            Replace all data
          </button>
          <button type="button" className="button secondary" onClick={() => setState({ step: 'choose' })}>
            Cancel
          </button>
        </div>
      );

    case 'importing':
      return <p className="muted">Unpacking…</p>;

    case 'done':
      return (
        <div className="stack">
          <p className="notice">
            Imported {state.counts.masterItems} items in {state.counts.categories} categories. All
            present and correct.
          </p>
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
  );
}
