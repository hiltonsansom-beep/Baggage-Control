// The steps of the import screen (SPEC.md, "Export and import" and "Export,
// import and updates in phase 7"): choose a file, see its record counts, be
// offered an export of the current data first, confirm, then see the result.
// Pure, so every step can be tested without a screen. The screen is
// src/components/ImportBackup.tsx; it reads files with parseBackup and writes
// with replaceAllData.
import type { AllRecords } from '../db/types';
import { importFailureMessage } from '../storage/errors';
import { parseBackup, type ParseResult, type RecordCounts } from './format';

export interface ChosenFile {
  fileName: string;
  records: AllRecords;
  counts: RecordCounts;
}

export type ImportState =
  | { step: 'choose' }
  | { step: 'invalid'; fileName: string; errors: string[] }
  /** The phone holds data, so offer to export it before anything is replaced. */
  | { step: 'offerExport'; file: ChosenFile }
  /** The last step before anything changes. `exported` is true when the current data was exported first. */
  | { step: 'confirm'; file: ChosenFile; exported: boolean }
  | { step: 'importing'; file: ChosenFile }
  | { step: 'done'; counts: RecordCounts }
  | { step: 'failed'; message: string };

export type ImportEvent =
  | { type: 'fileChosen'; fileName: string; result: ParseResult; phoneHasData: boolean }
  /** The current data was exported, through the share sheet or as a download. */
  | { type: 'exported' }
  | { type: 'skipExport' }
  /** The user confirmed: replace all data. */
  | { type: 'replace' }
  | { type: 'importSucceeded' }
  /** The import threw. `error` is whatever it threw: the flow turns it into words. */
  | { type: 'importFailed'; error: unknown }
  /** Back to choosing a file. Nothing is replaced. */
  | { type: 'cancel' };

export const IMPORT_START: ImportState = { step: 'choose' };

/**
 * A file's text has been read: check it with parseBackup and move on. Used for a
 * file chosen on the phone and for the example list that comes with the app
 * (SPEC.md, "Friend-ready"), so both take exactly the same steps.
 */
export function fileChosen(fileName: string, text: string, phoneHasData: boolean, now: string): ImportEvent {
  return { type: 'fileChosen', fileName, result: parseBackup(text, now), phoneHasData };
}

export function importFlow(state: ImportState, event: ImportEvent): ImportState {
  // Once the import is under way, only its outcome moves the screen on.
  if (state.step === 'importing' && event.type !== 'importSucceeded' && event.type !== 'importFailed') return state;

  switch (event.type) {
    case 'fileChosen': {
      if (!event.result.ok) return { step: 'invalid', fileName: event.fileName, errors: event.result.errors };
      const file = { fileName: event.fileName, records: event.result.records, counts: event.result.counts };
      // With nothing on the phone there is nothing to export, so the offer is skipped.
      return event.phoneHasData ? { step: 'offerExport', file } : { step: 'confirm', file, exported: false };
    }
    case 'exported':
      return state.step === 'offerExport' ? { step: 'confirm', file: state.file, exported: true } : state;
    case 'skipExport':
      return state.step === 'offerExport' ? { step: 'confirm', file: state.file, exported: false } : state;
    case 'replace':
      // Only the confirmation step can start the import, so nothing is replaced without it.
      return state.step === 'confirm' ? { step: 'importing', file: state.file } : state;
    case 'importSucceeded':
      return state.step === 'importing' ? { step: 'done', counts: state.file.counts } : state;
    case 'importFailed':
      return state.step === 'importing' ? { step: 'failed', message: importFailureMessage(event.error) } : state;
    case 'cancel':
      return IMPORT_START;
  }
}
