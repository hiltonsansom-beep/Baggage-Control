import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { BaggageControlDB } from '../db/db';
import { replaceAllData } from '../backup/importBackup';
import { fixtureRecords, LATER, testContext } from '../test/fixture';
import { addTagToItems } from './bulk';
import { archiveItem, createMasterItem, emptyDraft, restoreItem } from './edit';
import { activeItems, archivedItems } from './filter';
import { saveMasterItems, saveTag } from './store';
import { archiveTag, createActivityTag } from './tagManagement';

let n = 0;
let db: BaggageControlDB;
async function freshDb() {
  db = new BaggageControlDB(`masterfile-test-${++n}`);
  await replaceAllData(db, fixtureRecords());
  return db;
}
afterEach(async () => {
  await db?.delete();
});

describe('Masterfile writes to the database', () => {
  it('stores a new item with its id and keeps it after reopening', async () => {
    const db = await freshDb();
    const created = createMasterItem({ ...emptyDraft('cat-docs'), name: 'Visa' }, await db.masterItems.toArray(), testContext(LATER));
    await saveMasterItems(db, [created]);
    db.close();
    const reopened = new BaggageControlDB(db.name);
    expect((await reopened.masterItems.get('new-1'))?.name).toBe('Visa');
    expect(await reopened.masterItems.count()).toBe(10);
    reopened.close();
  });

  it('archives, then restores, and the lists follow', async () => {
    const db = await freshDb();
    const swimsuit = (await db.masterItems.get('item-swimsuit'))!;
    await saveMasterItems(db, [archiveItem(swimsuit, LATER)]);
    let all = await db.masterItems.toArray();
    expect(activeItems(all).map((i) => i.name)).not.toContain('Swimsuit');
    expect(archivedItems(all).map((i) => i.name).sort()).toEqual(['Old hat', 'Swimsuit']);
    expect(await db.masterItems.count()).toBe(9); // nothing erased
    await saveMasterItems(db, [restoreItem((await db.masterItems.get('item-swimsuit'))!, LATER)]);
    all = await db.masterItems.toArray();
    expect(activeItems(all).map((i) => i.name)).toContain('Swimsuit');
  });

  it('writes only the items a bulk edit changed', async () => {
    const db = await freshDb();
    const all = await db.masterItems.toArray();
    const changed = addTagToItems(all, new Set(['item-tshirt', 'item-ski-socks']), 'tag-ski', LATER);
    await saveMasterItems(db, changed);
    expect((await db.masterItems.get('item-tshirt'))?.tagIds).toEqual(['tag-ski']);
    expect((await db.masterItems.get('item-ski-socks'))?.updatedAt).not.toBe(LATER); // already had it
    expect((await db.masterItems.get('item-passport'))?.tagIds).toEqual(['tag-borders']);
    await saveMasterItems(db, []); // no changes: nothing to do, no error
  });

  it('saves a new activity tag and an archived one', async () => {
    const db = await freshDb();
    await saveTag(db, createActivityTag('Hiking', testContext(LATER)));
    await saveTag(db, archiveTag((await db.tags.get('tag-city'))!, LATER));
    expect((await db.tags.get('new-1'))?.kind).toBe('activity');
    expect((await db.tags.get('tag-city'))?.archived).toBe(true);
    expect(await db.tags.count()).toBe(6);
  });
});
