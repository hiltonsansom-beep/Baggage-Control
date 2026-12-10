// The example list (SPEC.md, "Friend-ready"): a general starter backup in the
// Backup file layout, bundled with the app so it works offline. It holds no
// personal data. It is read as text and goes through the same import code as a
// backup file (parseBackup, then replaceAllData), never any other way.
import type { AllRecords } from '../db/types';
import { parseBackup } from './format';
import STARTER_LIST_TEXT from './starter-list.json?raw';

export { STARTER_LIST_TEXT };

/** The example list as a file for the import screen: the name shown where a file's name would be, and its text. */
export const EXAMPLE_LIST = { fileName: 'Example list', text: STARTER_LIST_TEXT } as const;

/** The example list's records, read through the import check. `now` fills the missing timestamps. */
export function starterListRecords(now: string): AllRecords {
  const result = parseBackup(STARTER_LIST_TEXT, now);
  if (!result.ok) throw new Error('The example list could not be read. Nothing was changed.');
  return result.records;
}
