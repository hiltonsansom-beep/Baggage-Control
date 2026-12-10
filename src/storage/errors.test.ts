import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { BaggageControlDB } from '../db/db';
import { NOW } from '../test/fixture';
import {
  exportFailureMessage,
  importFailureMessage,
  isStorageFull,
  SAVE_FAILED,
  saveFailureMessage,
  STORAGE_FULL_SAVE,
} from './errors';

const quota = () => new DOMException('The quota has been exceeded.', 'QuotaExceededError');

/** What the messages must never contain: raw error names, brackets with technical text, or JavaScript leftovers. */
const technical = /Error|Exception|undefined|\[object|\(.*\)|at \w+\.|DOMException/;

describe('recognising a full phone', () => {
  it('knows the browser’s quota error and Dexie’s own', () => {
    expect(isStorageFull(quota())).toBe(true);
    expect(isStorageFull(new Dexie.QuotaExceededError('full'))).toBe(true);
    expect(isStorageFull({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true); // older Firefox
  });

  it('finds it inside an error Dexie wrapped it in', () => {
    expect(isStorageFull(Object.assign(new Dexie.AbortError('Transaction aborted'), { inner: quota() }))).toBe(true);
  });

  it('finds it among the failures of a bulk write', () => {
    expect(isStorageFull(new Dexie.BulkError('bulk', [new Error('x'), new Dexie.QuotaExceededError('full')]))).toBe(true);
    expect(isStorageFull(new Dexie.BulkError('bulk', [new Error('x')]))).toBe(false);
  });

  it('is not fooled by other errors or by things that are not errors', () => {
    for (const other of [new Error('QuotaExceededError'), new DOMException('x', 'ConstraintError'), new TypeError('x'), 'QuotaExceededError', null, undefined, 42, {}]) {
      expect(isStorageFull(other)).toBe(false);
    }
  });

  it('copes with an error that points back at itself', () => {
    const loop: { name: string; inner?: unknown } = { name: 'AbortError' };
    loop.inner = loop;
    expect(isStorageFull(loop)).toBe(false);
  });
});

describe('a save that fails', () => {
  it('says storage is full, that nothing was changed, and suggests exporting a backup', () => {
    for (const error of [quota(), new Dexie.QuotaExceededError('full')]) {
      const message = saveFailureMessage(error);
      expect(message).toBe(STORAGE_FULL_SAVE);
      expect(message).toMatch(/storage is full/);
      expect(message).toMatch(/nothing was changed/);
      expect(message).toMatch(/Export a backup/);
      expect(message).not.toMatch(technical);
    }
  });

  it('shows a message we wrote for a known problem exactly as it is', () => {
    expect(saveFailureMessage(new Error('This trip no longer exists.'))).toBe('This trip no longer exists.');
    expect(saveFailureMessage(new Error('Give the item a name.'))).toBe('Give the item a name.');
  });

  it('shows nothing technical for any other failure, only that something went wrong and nothing was changed', () => {
    const others: unknown[] = [
      new DOMException('Key already exists in the object store.', 'ConstraintError'),
      new DOMException('boom', 'UnknownError'),
      new Dexie.DatabaseClosedError(),
      new TypeError('Cannot read properties of undefined'),
      new Error('   '),
      'a string',
      42,
      undefined,
      null,
    ];
    for (const error of others) {
      const message = saveFailureMessage(error);
      expect(message).toBe(SAVE_FAILED);
      expect(message).toMatch(/Nothing was changed/);
      expect(message).not.toMatch(technical);
    }
  });

  describe('against a real database', () => {
    let db: BaggageControlDB;
    afterEach(async () => {
      await db?.delete();
    });

    it('turns the database’s own error for a clashing record into plain words', async () => {
      db = new BaggageControlDB('errors-test-1');
      const category = { id: 'cat-1', createdAt: NOW, updatedAt: NOW, deletedAt: null, name: 'Clothes', order: 1, archived: false };
      await db.categories.add(category);
      const error = await db.categories.add(category).catch((e: unknown) => e);
      expect(String(error)).toMatch(/ConstraintError/); // the raw error is technical…
      expect(saveFailureMessage(error)).toBe(SAVE_FAILED); // …and what the user sees is not
      expect(await db.categories.count()).toBe(1);
    });
  });
});

describe('an import that fails', () => {
  it('says the data on the phone is unchanged, in plain words', () => {
    const message = importFailureMessage(new DOMException('x', 'ConstraintError'));
    expect(message).toMatch(/^The import did not complete, and the data on this phone is unchanged\./);
    expect(message).not.toMatch(technical);
  });

  it('says storage is full when it is, and suggests exporting a backup first', () => {
    const message = importFailureMessage(quota());
    expect(message).toMatch(/the data on this phone is unchanged/);
    expect(message).toMatch(/storage is full/);
    expect(message).toMatch(/export a backup/);
    expect(message).not.toMatch(technical);
  });
});

describe('an export that fails', () => {
  it('says nothing on the phone was changed, in plain words', () => {
    const message = exportFailureMessage(new TypeError('x'));
    expect(message).toMatch(/^The export did not complete\./);
    expect(message).toMatch(/Nothing on the phone was changed/);
    expect(message).not.toMatch(technical);
  });

  it('says storage is full when it is, and asks for space rather than another backup, since the backup is what failed', () => {
    const message = exportFailureMessage(quota());
    expect(message).toMatch(/storage is full/);
    expect(message).toMatch(/Free up some space/);
    expect(message).not.toMatch(/export a backup/i);
    expect(message).not.toMatch(technical);
  });
});
