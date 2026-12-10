import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { NOW } from '../test/fixture';
import { BaggageControlDB } from './db';

const names: string[] = [];
afterEach(async () => {
  for (const name of names.splice(0)) await Dexie.delete(name);
});

describe('database version 2: trip tasks gain addedByHand', () => {
  it('a task stored before version 2 is upgraded with addedByHand false, and nothing else changes', async () => {
    const name = 'db-upgrade-test';
    names.push(name);
    // The phone as it was before phase 7: the version 1 schema, a task without addedByHand.
    const before = new Dexie(name);
    before.version(1).stores({ tripTasks: 'id, tripId' });
    const oldTask = {
      id: 'task-old',
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      tripId: 'trip-1',
      templateId: null,
      name: 'Book the taxi',
      done: true,
      order: 3,
      touched: true,
      removedByUser: false,
    };
    await before.table('tripTasks').add(oldTask);
    before.close();

    const db = new BaggageControlDB(name);
    expect(await db.tripTasks.get('task-old')).toEqual({ ...oldTask, addedByHand: false });
    // Opening brings it to the latest version, 3 since the Friend-ready phase.
    expect(db.verno).toBe(3);
    db.close();
  });
});

describe('database version 3: categories gain archived (rule 20)', () => {
  it('a category stored before version 3 is upgraded with archived false, and nothing else changes', async () => {
    const name = 'db-upgrade-test-3';
    names.push(name);
    // The phone as it was before the Friend-ready phase: the version 2 schema, a category without archived.
    const before = new Dexie(name);
    before.version(2).stores({ categories: 'id, order' });
    const oldCategory = { id: 'cat-peptides', createdAt: NOW, updatedAt: NOW, deletedAt: null, name: 'Peptides and injection kit', order: 4 };
    await before.table('categories').add(oldCategory);
    before.close();

    const db = new BaggageControlDB(name);
    expect(await db.categories.get('cat-peptides')).toEqual({ ...oldCategory, archived: false });
    expect(db.verno).toBe(3);
    db.close();
  });

  it('keeps an archived flag that is already there', async () => {
    const name = 'db-upgrade-test-3b';
    names.push(name);
    const before = new Dexie(name);
    before.version(2).stores({ categories: 'id, order' });
    await before.table('categories').add({ id: 'cat-a', createdAt: NOW, updatedAt: NOW, deletedAt: null, name: 'A', order: 1, archived: true });
    before.close();

    const db = new BaggageControlDB(name);
    expect((await db.categories.get('cat-a'))?.archived).toBe(true);
    db.close();
  });
});
