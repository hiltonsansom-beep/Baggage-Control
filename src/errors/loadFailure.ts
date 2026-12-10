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

/** How long the app waits for the database to open before showing the error screen (SPEC.md, "Friend-ready"). */
export const DATABASE_OPEN_TIMEOUT_MS = 10_000;

/**
 * Settles with whether `work` finished, or with false if it has not finished
 * within `ms`. The work itself is left to finish or fail on its own. Never throws.
 */
export function finishesWithin(work: Promise<unknown>, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    work.then(
      () => {
        clearTimeout(timer);
        resolve(true);
      },
      () => {
        clearTimeout(timer);
        resolve(false);
      },
    );
  });
}

/**
 * True when the database opens within the time allowed. Checked at launch,
 * because a screen's live query does not fail when the database cannot be
 * opened: Dexie keeps waiting in case it opens later, so the screen would sit
 * empty and the error boundary would never see a failure. A database that is
 * still opening after 10 seconds counts as not opening, so the error screen
 * shows in place of an empty app. Never throws.
 */
export function databaseOpens(db: BaggageControlDB, timeoutMs: number = DATABASE_OPEN_TIMEOUT_MS): Promise<boolean> {
  // Wrapped, so that even an open that throws at once is counted as a failure rather than thrown.
  return finishesWithin((async () => db.open())(), timeoutMs);
}

/**
 * True when every record can still be read, which is when a backup can be made.
 * False when the database will not open, a read fails, or reading has not
 * finished within the time allowed (as when the database never opens). Never throws.
 */
export function canReadData(db: BaggageControlDB, timeoutMs: number = DATABASE_OPEN_TIMEOUT_MS): Promise<boolean> {
  return finishesWithin(readAllData(db), timeoutMs);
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
