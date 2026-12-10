// Export (SPEC.md, "Export and import", "Backup file layout" and "Export,
// import and updates in phase 7"): every record, deleted ones included, in one
// JSON file in the Backup file layout. Where the phone can share files, the
// share sheet opens with it, so iPhone offers Save to Files. Otherwise the
// file downloads. The screen part is src/components/ExportBackup.tsx.
import type { BaggageControlDB } from '../db/db';
import type { AllRecords } from '../db/types';
import { LIST_NAMES } from '../db/types';
import { todayLocal } from '../rules/dates';
import { plural } from '../trips/format';
import { BACKUP_FORMAT, BACKUP_VERSION } from './format';
import { recordExport, type DateStore } from './lastExported';

/** Every record in every list, deleted ones included, read in one transaction so the lists agree. */
export async function readAllData(db: BaggageControlDB): Promise<AllRecords> {
  const tables = LIST_NAMES.map((name) => db.tableFor(name));
  return db.transaction('r', tables, async () => {
    const lists = await Promise.all(tables.map((table) => table.toArray()));
    return Object.fromEntries(LIST_NAMES.map((name, i) => [name, lists[i]])) as unknown as AllRecords;
  });
}

/** `baggage-control-backup-YYYY-MM-DD.json`, with today's date on the phone. */
export function backupFileName(now: Date = new Date()): string {
  return `baggage-control-backup-${todayLocal(now)}.json`;
}

/** The file's text: `format` and `version`, then the nine lists in layout order, indented for reading. */
export function backupJson(records: AllRecords): string {
  const file: Record<string, unknown> = { format: BACKUP_FORMAT, version: BACKUP_VERSION };
  for (const name of LIST_NAMES) file[name] = records[name];
  return JSON.stringify(file, null, 2);
}

export function backupFile(records: AllRecords, now: Date = new Date()): File {
  return new File([backupJson(records)], backupFileName(now), { type: 'application/json' });
}

/** How many records the backup holds, across all nine lists. */
export function recordTotal(records: AllRecords): number {
  return LIST_NAMES.reduce((sum, name) => sum + records[name].length, 0);
}

/** What the phone offers for saving a file. Passed in, so this can be tested without a browser. */
export interface SaveTarget {
  /** `navigator.canShare`, where the browser has it. */
  canShare?: (data: ShareData) => boolean;
  /** `navigator.share`, where the browser has it. */
  share?: (data: ShareData) => Promise<void>;
  download: (file: File) => void;
}

export type SaveResult = 'shared' | 'downloaded' | 'cancelled';

/**
 * Opens the share sheet with the file where the phone can share files.
 * Closing the sheet without choosing anything saves nothing. Where sharing
 * files is not possible, or sharing fails for any other reason, the file
 * downloads instead. The share sheet is opened before anything is awaited,
 * because iPhone only opens it straight after a tap.
 */
export async function saveFile(file: File, target: SaveTarget): Promise<SaveResult> {
  const data: ShareData = { files: [file] };
  if (target.share && target.canShare?.(data)) {
    try {
      await target.share(data);
      return 'shared';
    } catch (error) {
      if ((error as { name?: unknown } | null)?.name === 'AbortError') return 'cancelled';
    }
  }
  target.download(file);
  return 'downloaded';
}

/**
 * Saves the file as saveFile does, and records the date of the export, but only
 * once it has really finished: by the share sheet saving the file or by a
 * download. A closed share sheet records nothing, and neither does an export that
 * fails, because saveFile then rejects before the date is written. The share
 * sheet is still opened before anything is awaited.
 */
export async function saveAndRecord(
  file: File,
  target: SaveTarget,
  store: DateStore | null,
  now: () => Date = () => new Date(),
): Promise<SaveResult> {
  const result = await saveFile(file, target);
  if (result !== 'cancelled') recordExport(now(), store);
  return result;
}

/** The message shown when an export finishes. */
export function exportMessage(result: SaveResult, fileName: string, total: number): string {
  const contents = `${plural(total, 'record', 'records')}, deleted ones included`;
  switch (result) {
    case 'shared':
      return `Backup packed: “${fileName}”, ${contents}.`;
    case 'downloaded':
      return `Backup downloaded: “${fileName}”, ${contents}.`;
    case 'cancelled':
      return 'Export cancelled. Nothing was saved.';
  }
}
