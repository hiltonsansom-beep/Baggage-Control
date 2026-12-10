// The "last exported" line in Settings (SPEC.md, "Restoring, last exported,
// empty states and errors in phase 8"). The date and time of the last successful
// export are kept on the phone, outside the database, so they are never part of
// a backup file or of the Backup file layout, and an import does not change them.
//
// The storage is passed in, so this can be tested without a browser.

export const LAST_EXPORTED_KEY = 'baggage-control-last-exported';

/** The line shows in the warning colour when the last export is older than this. */
export const STALE_AFTER_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The part of localStorage this uses. */
export interface DateStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The phone's localStorage, or null where the browser will not give it (some private modes). */
export function browserDateStore(): DateStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** When the last successful export finished, or null if there has never been one. */
export function readLastExported(store: DateStore | null = browserDateStore()): Date | null {
  try {
    const text = store?.getItem(LAST_EXPORTED_KEY);
    if (!text) return null;
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? null : date;
  } catch {
    return null;
  }
}

/**
 * Records that an export has just finished. A phone that will not keep the date
 * must not turn a good export into an error, so a failure here returns false and
 * the line simply does not change.
 */
export function recordExport(now: Date = new Date(), store: DateStore | null = browserDateStore()): boolean {
  try {
    if (!store) return false;
    store.setItem(LAST_EXPORTED_KEY, now.toISOString());
    return true;
  } catch {
    return false;
  }
}

export interface LastExportedLine {
  text: string;
  /** True when the line shows in the warning colour. */
  warn: boolean;
}

/**
 * What Settings shows. "Never exported", or "Last exported: 9 Dec 2026, 14:32" in
 * the phone's own time (`timeZone` is for tests). It warns when there has never
 * been an export, or the last was more than 30 days ago, while the phone holds
 * data. With nothing on the phone there is nothing to lose, so it never warns.
 */
export function lastExportedLine(
  last: Date | null,
  phoneHasData: boolean,
  now: Date = new Date(),
  timeZone?: string,
): LastExportedLine {
  if (last === null) return { text: 'Never exported', warn: phoneHasData };
  const when = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(last);
  return { text: `Last exported: ${when}`, warn: phoneHasData && now.getTime() - last.getTime() > STALE_AFTER_DAYS * DAY_MS };
}
