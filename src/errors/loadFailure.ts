// The logic behind the load error screen (SPEC.md, "Load errors in Housekeeping"):
// the words it shows, the check for whether a backup can still be made, and what
// Try again does. Kept apart from the screen so it can be tested without a browser.
//
// None of this writes anything, so showing the screen never changes the data.
import { readAllData } from '../backup/exportBackup';
import type { BaggageControlDB } from '../db/db';

/** Plain words only: no error names, no codes (SPEC.md, phase 8 error messages). */
export const LOAD_FAILURE_TEXT = {
  title: 'The app could not load its data',
  explanation: 'Something went wrong while loading, and nothing has been changed.',
  tryAgainHint: 'Try again to reload the app.',
  tryAgain: 'Try again',
  canExport: 'Your data can still be read, so you can save a backup first.',
  cannotExport: 'Your data cannot be read right now, so a backup cannot be made.',
} as const;

/**
 * True when the database opens. Checked at launch, because a screen's live query
 * does not fail when the database cannot be opened: Dexie keeps waiting in case it
 * opens later, so the screen would sit empty and the error boundary would never
 * see a failure. Never throws.
 */
export async function databaseOpens(db: BaggageControlDB): Promise<boolean> {
  try {
    await db.open();
    return true;
  } catch {
    return false;
  }
}

/**
 * True when every record can still be read, which is when a backup can be made.
 * False when the database will not open or a read fails. Never throws.
 */
export async function canReadData(db: BaggageControlDB): Promise<boolean> {
  try {
    await readAllData(db);
    return true;
  } catch {
    return false;
  }
}

/**
 * What the screen shows below Try again, given the result of canReadData: `null`
 * while that is still being checked, otherwise whether the data can be read.
 * The Export a backup button is offered only when it can.
 */
export function backupOffer(readable: boolean | null): { showExport: boolean; note: string | null } {
  if (readable === null) return { showExport: false, note: null };
  return readable
    ? { showExport: true, note: LOAD_FAILURE_TEXT.canExport }
    : { showExport: false, note: LOAD_FAILURE_TEXT.cannotExport };
}

/** Try again: reload the app. */
export function tryAgain(page: { reload(): void }): void {
  page.reload();
}
