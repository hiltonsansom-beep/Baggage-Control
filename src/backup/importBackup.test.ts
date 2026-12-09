import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { BaggageControlDB } from '../db/db';
import { fixtureRecords } from '../test/fixture';
import { replaceAllData } from './importBackup';

let n = 0;
let db: BaggageControlDB;
function freshDb() {
  db = new BaggageControlDB(`test-${++n}`);
  return db;
}
afterEach(async () => {
  await db?.delete();
});

describe('import: writing to the Dexie database', () => {
  it('starts empty, then holds every imported record', async () => {
    const db = freshDb();
    expect(await db.isEmpty()).toBe(true);
    await replaceAllData(db, fixtureRecords());
    expect(await db.isEmpty()).toBe(false);
    expect(await db.masterItems.count()).toBe(9);
    expect(await db.categories.count()).toBe(3);
    expect(await db.tags.get('tag-flying')).toMatchObject({ kind: 'system', archived: false, deletedAt: null });
  });

  it('keeps the data after the database is closed and opened again', async () => {
    const name = `test-${++n}`;
    const first = new BaggageControlDB(name);
    await replaceAllData(first, fixtureRecords());
    first.close();
    db = new BaggageControlDB(name);
    expect(await db.masterItems.count()).toBe(9);
    expect((await db.masterItems.get('item-swimsuit'))?.name).toBe('Swimsuit');
  });

  it('indexes tags so items can be found by tag', async () => {
    const db = freshDb();
    await replaceAllData(db, fixtureRecords());
    const ski = await db.masterItems.where('tagIds').equals('tag-ski').toArray();
    expect(ski.map((m) => m.id).sort()).toEqual(['item-ski-socks', 'item-sunglasses']);
  });

  it('replaces all existing data rather than merging', async () => {
    const db = freshDb();
    await replaceAllData(db, fixtureRecords());
    const smaller = fixtureRecords();
    smaller.masterItems = smaller.masterItems.slice(0, 2);
    await replaceAllData(db, smaller);
    expect(await db.masterItems.count()).toBe(2);
  });

  it('leaves existing data untouched if the import fails part-way', async () => {
    const db = freshDb();
    await replaceAllData(db, fixtureRecords());
    const broken = fixtureRecords();
    broken.taskTemplates = [broken.taskTemplates[0], broken.taskTemplates[0]]; // duplicate key
    await expect(replaceAllData(db, broken)).rejects.toThrow();
    expect(await db.masterItems.count()).toBe(9);
    expect(await db.taskTemplates.count()).toBe(5);
  });
});
