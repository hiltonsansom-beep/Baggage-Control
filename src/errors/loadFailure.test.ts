import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readAllData } from '../backup/exportBackup';
import { BaggageControlDB } from '../db/db';
import { NOW } from '../test/fixture';
import { backupOffer, canReadData, DATABASE_OPEN_TIMEOUT_MS, databaseOpens, finishesWithin, LOAD_FAILURE_TEXT, tryAgain } from './loadFailure';

const opened: BaggageControlDB[] = [];
const names: string[] = [];
let counter = 0;

function newName(): string {
  const name = `load-failure-test-${counter++}`;
  names.push(name);
  return name;
}

function track(db: BaggageControlDB): BaggageControlDB {
  opened.push(db);
  return db;
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const db of opened.splice(0)) db.close();
  for (const name of names.splice(0)) await Dexie.delete(name);
});

/**
 * A database the browser refuses to open, as some private browsing modes do:
 * indexedDB.open throws. The mock lasts until afterEach restores it.
 */
function unopenableDb(): BaggageControlDB {
  vi.spyOn(indexedDB, 'open').mockImplementation(() => {
    throw new DOMException('The operation is insecure.', 'SecurityError');
  });
  return track(new BaggageControlDB(newName()));
}

async function dbWithData(): Promise<BaggageControlDB> {
  const db = track(new BaggageControlDB(newName()));
  await db.categories.add({ id: 'cat-clothes', createdAt: NOW, updatedAt: NOW, deletedAt: null, name: 'Clothes', order: 1, archived: false });
  return db;
}

describe('a database that fails to open', () => {
  it('really cannot be opened, so the cases below test what they say', async () => {
    const db = unopenableDb();
    await expect(db.open()).rejects.toThrow();
    expect(db.isOpen()).toBe(false);
  });

  it('is not readable, so no backup can be made, and checking never throws', async () => {
    const db = unopenableDb();
    await expect(canReadData(db)).resolves.toBe(false);
  });

  it('is reported as not opening, which shows the error screen', async () => {
    await expect(databaseOpens(unopenableDb())).resolves.toBe(false);
  });

  it('is not reported when the database opens, empty or not', async () => {
    await expect(databaseOpens(track(new BaggageControlDB(newName())))).resolves.toBe(true);
    await expect(databaseOpens(await dbWithData())).resolves.toBe(true);
  });
});

describe('a database that has not opened within 10 seconds (SPEC.md, "Friend-ready")', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A database whose open never finishes, as happens when the phone's storage never answers. */
  const neverOpens = () => ({ open: () => new Promise<never>(() => undefined) }) as unknown as BaggageControlDB;
  /** Settles a promise into a value the test can look at without waiting for it. */
  function watch(promise: Promise<boolean>) {
    const seen: { result?: boolean } = {};
    void promise.then((value) => {
      seen.result = value;
    });
    return seen;
  }

  it('waits 10 seconds', () => {
    expect(DATABASE_OPEN_TIMEOUT_MS).toBe(10_000);
  });

  it('is reported as not opening once 10 seconds have passed, and not before, so the error screen shows', async () => {
    vi.useFakeTimers();
    const seen = watch(databaseOpens(neverOpens()));
    await vi.advanceTimersByTimeAsync(9_999);
    expect(seen.result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(seen.result).toBe(false);
  });

  it('with the real database: an IndexedDB that never answers shows the error screen after 10 seconds', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // The browser takes the request and never answers it: no success, no error.
    vi.spyOn(indexedDB, 'open').mockImplementation(() => ({}) as IDBOpenDBRequest);
    const seen = watch(databaseOpens(track(new BaggageControlDB(newName()))));
    await vi.advanceTimersByTimeAsync(9_999);
    expect(seen.result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(seen.result).toBe(false);
  });

  it('a database that opens slowly, but within 10 seconds, is fine', async () => {
    vi.useFakeTimers();
    const slow = { open: () => new Promise<void>((resolve) => setTimeout(resolve, 9_000)) } as unknown as BaggageControlDB;
    const seen = watch(databaseOpens(slow));
    await vi.advanceTimersByTimeAsync(9_000);
    expect(seen.result).toBe(true);
  });

  it('leaves no timer running once the database has opened or failed', async () => {
    vi.useFakeTimers();
    await finishesWithin(Promise.resolve(), DATABASE_OPEN_TIMEOUT_MS);
    await finishesWithin(Promise.reject(new Error('x')), DATABASE_OPEN_TIMEOUT_MS);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('an open that throws at once still counts as not opening, and never throws', async () => {
    const throws = {
      open: () => {
        throw new Error('at once');
      },
    } as unknown as BaggageControlDB;
    await expect(databaseOpens(throws)).resolves.toBe(false);
  });

  it('the error screen then says a backup cannot be made, once its own check has waited 10 seconds', async () => {
    vi.useFakeTimers();
    // Reading waits on the open, so it never finishes either.
    const stuck = { tableFor: () => ({}), transaction: () => new Promise<never>(() => undefined) } as unknown as BaggageControlDB;
    const seen = watch(canReadData(stuck));
    await vi.advanceTimersByTimeAsync(DATABASE_OPEN_TIMEOUT_MS);
    expect(seen.result).toBe(false);
    expect(backupOffer(seen.result!)).toEqual({ showExport: false, note: LOAD_FAILURE_TEXT.cannotExport });
  });
});

describe('a screen that throws while loading, with the database itself fine', () => {
  it('leaves the data readable, so a backup can still be made', async () => {
    const db = await dbWithData();
    await expect(canReadData(db)).resolves.toBe(true);
    // And the backup really has the data in it.
    expect((await readAllData(db)).categories).toHaveLength(1);
  });

  it('counts an empty database as readable too', async () => {
    const db = track(new BaggageControlDB(newName()));
    await expect(canReadData(db)).resolves.toBe(true);
  });

  it('is not readable when a read fails part-way', async () => {
    const db = await dbWithData();
    vi.spyOn(db, 'transaction').mockRejectedValue(new Error('read failed'));
    await expect(canReadData(db)).resolves.toBe(false);
  });

  it('writes nothing: the records are the same after the check', async () => {
    const db = await dbWithData();
    const before = await readAllData(db);
    await canReadData(db);
    expect(await readAllData(db)).toEqual(before);
  });
});

describe('the export option', () => {
  it('is shown only when the data can be read', () => {
    expect(backupOffer(true).showExport).toBe(true);
    expect(backupOffer(false).showExport).toBe(false);
  });

  it('is not shown while the check is still running, and nothing is said about it yet', () => {
    expect(backupOffer(null)).toEqual({ showExport: false, note: null });
  });

  it('says why when there is no backup to offer, and says it can be made when there is', () => {
    expect(backupOffer(true).note).toBe(LOAD_FAILURE_TEXT.canExport);
    expect(backupOffer(false).note).toBe(LOAD_FAILURE_TEXT.cannotExport);
  });

  it('follows the real check: offered for a readable database, not for one that will not open', async () => {
    expect(backupOffer(await canReadData(await dbWithData())).showExport).toBe(true);
    expect(backupOffer(await canReadData(unopenableDb())).showExport).toBe(false);
  });
});

describe('Try again', () => {
  it('reloads the app, once', () => {
    const page = { reload: vi.fn() };
    tryAgain(page);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });
});

describe('the words on the screen', () => {
  const words = Object.values(LOAD_FAILURE_TEXT).join(' ');

  it('say the data could not be loaded and that nothing has been changed', () => {
    expect(LOAD_FAILURE_TEXT.title).toMatch(/could not load its data/);
    expect(LOAD_FAILURE_TEXT.explanation).toMatch(/nothing has been changed/);
  });

  it('name the Try again button', () => {
    expect(LOAD_FAILURE_TEXT.tryAgain).toBe('Try again');
  });

  it('show no raw technical text', () => {
    expect(words).not.toMatch(/Error|Exception|undefined|\[object|\(.*\)|IndexedDB|Dexie|database/);
  });
});
