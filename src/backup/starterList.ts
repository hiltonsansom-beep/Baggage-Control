// The example list (SPEC.md, "Friend-ready"): a general starter backup in the
// Backup file layout. It holds no personal data. It is a file of its own, loaded
// only when it is needed, so it is not part of the main script. The build caches
// it with the rest of the app, so it still works offline after the first visit.
// It is read as text and goes through the same import code as a backup file
// (parseBackup, then replaceAllData), never any other way.
import type { AllRecords } from '../db/types';
import { parseBackup } from './format';

/**
 * The example list's text. The file is fetched the first time this is called.
 * Nothing imports it any other way: a static import would put it back in the main script.
 */
export async function loadStarterListText(): Promise<string> {
  try {
    return (await import('./starter-list.json?raw')).default;
  } catch {
    throw new Error('The example list could not be loaded. Nothing was changed.');
  }
}

/**
 * The example list as a file for the import screen: the name shown where a file's
 * name would be, and how to get its text when the screen needs it.
 */
export const EXAMPLE_LIST = { fileName: 'Example list', load: loadStarterListText } as const;

/** The example list's records, read through the import check. `now` fills the missing timestamps. */
export async function starterListRecords(now: string): Promise<AllRecords> {
  const result = parseBackup(await loadStarterListText(), now);
  if (!result.ok) throw new Error('The example list could not be read. Nothing was changed.');
  return result.records;
}
