// Plain-words messages for things that go wrong when saving, exporting or
// importing (SPEC.md, "Restoring, last exported, empty states and errors in
// phase 8"). No message shows raw technical text. Pure, so it can be tested
// without a phone.
//
// A plain `Error` is one of our own messages for a known problem, such as "This
// trip no longer exists.", and is shown as it is. The errors the database and
// the browser throw have other names (QuotaExceededError, AbortError and so on),
// so they never reach the screen as they are.

/** True when the phone has run out of storage. Dexie wraps the browser's error, so look inside it too. */
export function isStorageFull(error: unknown, depth = 0): boolean {
  if (typeof error !== 'object' || error === null || depth > 4) return false;
  const { name, inner, failures } = error as { name?: unknown; inner?: unknown; failures?: unknown };
  // The second name is the one older Firefox gives.
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') return true;
  if (isStorageFull(inner, depth + 1)) return true;
  // A bulk write that fails reports each record that failed.
  return Array.isArray(failures) && failures.some((f) => isStorageFull(f, depth + 1));
}

/** A message we wrote ourselves: a plain Error with some text. */
function ownMessage(error: unknown): string | null {
  return error instanceof Error && error.name === 'Error' && error.message.trim() !== '' ? error.message : null;
}

export const STORAGE_FULL_SAVE =
  'This phone’s storage is full, so that was not saved and nothing was changed. Export a backup, free up some space, then try again.';

export const SAVE_FAILED = 'Something went wrong, so that was not saved. Nothing was changed. Please try again.';

/** Why a save failed (a write to the database). The data is unchanged: every save is one transaction. */
export function saveFailureMessage(error: unknown): string {
  if (isStorageFull(error)) return STORAGE_FULL_SAVE;
  return ownMessage(error) ?? SAVE_FAILED;
}

const IMPORT_UNCHANGED = 'The import did not complete, and the data on this phone is unchanged.';

/** Why an import failed. The import is one transaction, so the phone's data is unchanged. */
export function importFailureMessage(error: unknown): string {
  if (isStorageFull(error)) {
    return `${IMPORT_UNCHANGED} This phone’s storage is full. Free up some space and try again, and export a backup of what is on the phone first.`;
  }
  return `${IMPORT_UNCHANGED} Something went wrong while saving the file’s contents. Please try again.`;
}

/**
 * Why an export failed. Nothing on the phone changes. A full phone is the one
 * case where exporting a backup is not the advice, since the export is what failed.
 */
export function exportFailureMessage(error: unknown): string {
  if (isStorageFull(error)) {
    return 'The export did not complete because this phone’s storage is full. Free up some space and try again.';
  }
  return 'The export did not complete. Nothing on the phone was changed. Please try again.';
}
