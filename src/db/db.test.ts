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
    expect(db.verno).toBe(2);
    db.close();
  });
});
