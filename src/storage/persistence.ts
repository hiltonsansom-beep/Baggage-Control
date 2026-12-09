// SPEC.md, Storage: on launch, call navigator.storage.persist() and show the
// result in Settings. Persistent storage means the browser should not clear
// the app's data when the phone is short of space.

export type PersistenceResult = 'granted' | 'denied' | 'unsupported' | 'error';

let request: Promise<PersistenceResult> | null = null;

async function askForPersistence(): Promise<PersistenceResult> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return 'unsupported';
  try {
    return (await navigator.storage.persist()) ? 'granted' : 'denied';
  } catch {
    return 'error';
  }
}

/** Called once on launch. Later calls return the same result. */
export function requestPersistence(): Promise<PersistenceResult> {
  request ??= askForPersistence();
  return request;
}
