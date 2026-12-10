// Category editing in Settings (SPEC.md, "Friend-ready" and rule 20). Uses the
// packing fixture, whose names are the ones the project owner asked for.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { replaceAllData } from '../backup/importBackup';
import { BaggageControlDB } from '../db/db';
import type { Category } from '../db/types';
import type { RuleContext } from '../rules/context';
import { buildPackingView, NO_PACKING_FILTER } from '../rules/packingView';
import { LATER, NOW, testContext } from '../test/fixture';
import { packingRecords } from '../test/packingFixture';
import { emptyTripDraft } from '../trips/draft';
import { addItemsToTrip, saveOneOffToMasterfile } from '../trips/itemStore';
import { addOccasion, addOccasionItem } from '../trips/occasionStore';
import { createTrip } from '../trips/store';
import { moveItemsToCategory } from './bulk';
import {
  activeItemCount,
  archiveBlockedMessage,
  archiveCategory,
  archivedCategories,
  choosableCategories,
  createCategory,
  editorCategories,
  MAX_CATEGORY_NAME_LENGTH,
  renameCategory,
  restoreCategory,
  validateCategoryName,
} from './categoryManagement';
import { emptyDraft } from './edit';
import { groupByCategory } from './filter';
import { archiveCategoryInDb, saveCategory, saveMasterItems } from './store';
import { MAX_TAG_NAME_LENGTH } from './tagManagement';

const { categories, masterItems } = packingRecords();
const category = (id: string) => categories.find((c) => c.id === id)!;
const withArchived = (id: string) => categories.map((c) => (c.id === id ? { ...c, archived: true } : c));

describe('category names follow the rules for tag names', () => {
  it('accepts a new name', () => {
    expect(validateCategoryName('Medicines and first aid', categories)).toBeNull();
  });

  it('needs a name, of no more characters than a tag name', () => {
    expect(MAX_CATEGORY_NAME_LENGTH).toBe(MAX_TAG_NAME_LENGTH);
    expect(validateCategoryName('   ', categories)).toBe('Give the category a name.');
    expect(validateCategoryName('x'.repeat(MAX_CATEGORY_NAME_LENGTH), categories)).toBeNull();
    expect(validateCategoryName('x'.repeat(MAX_CATEGORY_NAME_LENGTH + 1), categories)).toMatch(/30 characters or fewer/);
  });

  it('rejects a name already used, ignoring case, accents and spacing', () => {
    expect(validateCategoryName('peptides and injection kit', categories)).toBe('“Peptides and injection kit” already exists.');
    expect(validateCategoryName('  PEPTIDES   and injection kit ', categories)).toMatch(/already exists/);
    expect(validateCategoryName('Péptides and injéction kit', categories)).toMatch(/already exists/);
  });

  it('rejects a name used by an archived category, and says so', () => {
    expect(validateCategoryName('clothes', withArchived('cat-clothes'))).toBe('“Clothes” already exists in the archived categories.');
  });

  it('ignores deleted categories', () => {
    const deleted = categories.map((c) => (c.id === 'cat-clothes' ? { ...c, deletedAt: NOW } : c));
    expect(validateCategoryName('Clothes', deleted)).toBeNull();
  });

  it('lets a category keep its own name when renamed, for example to change the case', () => {
    expect(validateCategoryName('PEPTIDES AND INJECTION KIT', categories, 'cat-peptides')).toBeNull();
    expect(validateCategoryName('Clothes', categories, 'cat-peptides')).toMatch(/already exists/);
  });
});

describe('adding a category', () => {
  it('creates a live, active category with a new id and a trimmed name', () => {
    expect(createCategory('  Medicines and first aid ', categories, testContext())).toEqual({
      id: 'new-1',
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      name: 'Medicines and first aid',
      order: 4,
      archived: false,
    });
  });

  it('goes to the end of the order, counting archived categories but not deleted ones', () => {
    const list: Category[] = [
      ...withArchived('cat-docs').map((c) => (c.id === 'cat-docs' ? { ...c, order: 7 } : c)),
      { ...category('cat-clothes'), id: 'cat-gone', order: 99, deletedAt: NOW },
    ];
    expect(createCategory('Medicines and first aid', list, testContext()).order).toBe(8);
  });

  it('is first in the order when there are no categories yet', () => {
    expect(createCategory('Medicines and first aid', [], testContext()).order).toBe(1);
  });
});

describe('renaming a category', () => {
  it('keeps the id, so items stay in it', () => {
    const renamed = renameCategory(category('cat-peptides'), ' Peptides kit ', LATER);
    expect(renamed).toMatchObject({ id: 'cat-peptides', name: 'Peptides kit', updatedAt: LATER, order: 1, archived: false });
    expect(activeItemCount(renamed.id, masterItems)).toBe(2);
  });

  it('changes nothing when the name is the same', () => {
    expect(renameCategory(category('cat-peptides'), 'Peptides and injection kit', LATER)).toBe(category('cat-peptides'));
  });
});

describe('archiving and restoring a category (rule 20)', () => {
  it('is refused while the category has active items, and says how many', () => {
    expect(archiveCategory(category('cat-peptides'), masterItems, LATER)).toEqual({ ok: false, activeItems: 2 });
  });

  it('the message says how many items there are and suggests bulk Move in the Masterfile', () => {
    const text = archiveBlockedMessage('Peptides and injection kit', 2);
    expect(text).toContain('“Peptides and injection kit” still has 2 items in the Masterfile');
    expect(text).toMatch(/Move them to another category first/);
    expect(text).toMatch(/in the Masterfile, tap Select, choose the items, then Move/);
    expect(archiveBlockedMessage('Clothes', 1)).toMatch(/still has 1 item in the Masterfile.*Move it/);
  });

  it('counts only active items: archived and deleted items do not stop it', () => {
    const quiet = masterItems.map((m) =>
      m.id === 'item-power-bank' ? { ...m, archived: true } : m.id === 'item-ski-goggles' ? { ...m, deletedAt: NOW } : m,
    );
    expect(activeItemCount('cat-peptides', quiet)).toBe(0);
    const result = archiveCategory(category('cat-peptides'), quiet, LATER);
    expect(result).toEqual({ ok: true, category: { ...category('cat-peptides'), archived: true, updatedAt: LATER } });
  });

  it('sets archived, never deletedAt, and restoring puts it back exactly as it was', () => {
    const result = archiveCategory(category('cat-docs'), masterItems.filter((m) => m.categoryId !== 'cat-docs'), LATER);
    if (!result.ok) throw new Error('Expected the empty category to be archived');
    expect(result.category).toMatchObject({ archived: true, deletedAt: null });
    const restored = restoreCategory(result.category, LATER);
    expect({ ...restored, updatedAt: NOW }).toEqual(category('cat-docs'));
  });

  it('is harmless to archive an archived category or restore an active one', () => {
    const archived = { ...category('cat-docs'), archived: true };
    expect(archiveCategory(archived, [], LATER)).toEqual({ ok: true, category: archived });
    expect(restoreCategory(category('cat-docs'), LATER)).toBe(category('cat-docs'));
  });
});

describe('archived categories are missing from every category chooser (rule 20)', () => {
  it('the choosers offer live categories that are not archived, in order', () => {
    const list = withArchived('cat-clothes').map((c) => (c.id === 'cat-docs' ? { ...c, deletedAt: NOW } : c));
    expect(choosableCategories(list).map((c) => c.name)).toEqual(['Peptides and injection kit']);
    expect(choosableCategories([...categories].reverse()).map((c) => c.id)).toEqual(['cat-peptides', 'cat-clothes', 'cat-docs']);
  });

  it('Settings lists the archived ones for restoring', () => {
    expect(archivedCategories(withArchived('cat-clothes')).map((c) => c.name)).toEqual(['Clothes']);
    expect(archivedCategories(categories)).toEqual([]);
  });

  it('the item editor shows an item’s own archived category, marked, and no other archived one', () => {
    const list = withArchived('cat-clothes').map((c) => (c.id === 'cat-docs' ? { ...c, archived: true } : c));
    expect(editorCategories(list, 'cat-clothes').map((c) => c.name)).toEqual(['Peptides and injection kit', 'Clothes (archived)']);
    expect(editorCategories(list, null).map((c) => c.name)).toEqual(['Peptides and injection kit']);
    expect(editorCategories(categories, 'cat-clothes')).toEqual(choosableCategories(categories));
  });

  it('archived items still show under their archived category in the Masterfile’s archived view', () => {
    const archivedItem = { ...masterItems.find((m) => m.id === 'item-swim-shorts')!, archived: true };
    const groups = groupByCategory(withArchived('cat-clothes'), [archivedItem]);
    expect(groups.map((g) => g.category.name)).toEqual(['Clothes']);
  });
});

describe('in the database', () => {
  let db: BaggageControlDB | undefined;
  let n = 0;
  afterEach(async () => {
    await db?.delete();
    db = undefined;
  });

  async function freshDb() {
    db = new BaggageControlDB(`category-test-${++n}`);
    await replaceAllData(db, packingRecords());
    return db;
  }
  const ids = (prefix: string): RuleContext => {
    let i = 0;
    return { now: NOW, newId: () => `${prefix}-${++i}` };
  };

  it('adds, renames and restores through the store', async () => {
    const db = await freshDb();
    const added = createCategory('Medicines and first aid', await db.categories.toArray(), testContext());
    await saveCategory(db, added);
    expect(choosableCategories(await db.categories.toArray()).map((c) => c.name)).toEqual([
      'Peptides and injection kit',
      'Clothes',
      'Documents',
      'Medicines and first aid',
    ]);
    await saveCategory(db, renameCategory(added, 'First aid', LATER));
    expect(await db.categories.get(added.id)).toMatchObject({ name: 'First aid', order: 4, archived: false });
  });

  it('refuses to archive a category with active items, and writes nothing', async () => {
    const db = await freshDb();
    const before = await db.categories.get('cat-peptides');
    expect(await archiveCategoryInDb(db, 'cat-peptides', LATER)).toEqual({ ok: false, activeItems: 2 });
    expect(await db.categories.get('cat-peptides')).toEqual(before);
  });

  it('archives it once bulk Move has emptied it, and existing trips keep it and still show its name', async () => {
    const db = await freshDb();
    // Power bank has no tags, so it joins a new trip, in Peptides and injection kit.
    const { trip } = await createTrip(db, { ...emptyTripDraft('2027-03-01'), name: 'Test trip' }, ids('trip'));
    const line = (await db.tripItems.where('tripId').equals(trip.id).toArray()).find((i) => i.name === 'Power bank')!;
    expect(line.categoryId).toBe('cat-peptides');

    const all = await db.masterItems.toArray();
    await saveMasterItems(db, moveItemsToCategory(all, new Set(['item-power-bank', 'item-ski-goggles']), 'cat-clothes', LATER));
    const result = await archiveCategoryInDb(db, 'cat-peptides', LATER);
    expect(result.ok).toBe(true);
    expect(await db.categories.get('cat-peptides')).toMatchObject({ archived: true, deletedAt: null, updatedAt: LATER });

    // The trip line keeps the category, and the Packing tab still groups it under its name.
    expect((await db.tripItems.get(line.id))?.categoryId).toBe('cat-peptides');
    const groups = buildPackingView({
      mode: 'category',
      flying: false,
      categories: await db.categories.toArray(),
      masterItems: await db.masterItems.toArray(),
      bags: await db.bags.where('tripId').equals(trip.id).toArray(),
      items: await db.tripItems.where('tripId').equals(trip.id).toArray(),
      filter: NO_PACKING_FILTER,
      hideTicked: false,
      lingering: new Set(),
    });
    expect(groups.find((g) => g.categoryId === 'cat-peptides')?.title).toBe('Peptides and injection kit');
  });

  it('will not put a new one-off line, a saved master item or an occasion one-off in an archived category', async () => {
    const db = await freshDb();
    await saveCategory(db, { ...(await db.categories.get('cat-docs'))!, archived: true });
    const { trip } = await createTrip(db, { ...emptyTripDraft('2027-03-01'), name: 'Test trip' }, ids('trip'));

    await expect(addItemsToTrip(db, trip.id, { masterIds: [], oneOffs: [{ name: 'Power bank', categoryId: 'cat-docs' }] }, ids('a'))).rejects.toThrow(
      'Choose a category.',
    );

    await addItemsToTrip(db, trip.id, { masterIds: [], oneOffs: [{ name: 'Power bank', categoryId: 'cat-clothes' }] }, ids('b'));
    const oneOff = (await db.tripItems.where('tripId').equals(trip.id).toArray()).find((i) => i.masterItemId === null)!;
    await expect(saveOneOffToMasterfile(db, oneOff.id, { ...emptyDraft('cat-docs'), name: 'Power bank' }, ids('c'))).rejects.toThrow(
      'Choose a category.',
    );

    const occasion = await addOccasion(db, trip.id, { name: 'Wedding', date: '2027-03-02', time: '', note: '' }, ids('d'));
    await expect(
      addOccasionItem(db, occasion.id, { kind: 'one-off', name: 'Power bank', categoryId: 'cat-docs', description: '' }, ids('e')),
    ).rejects.toThrow('Choose a category.');

    // Restored, it can be chosen again.
    await saveCategory(db, restoreCategory((await db.categories.get('cat-docs'))!, LATER));
    await expect(addItemsToTrip(db, trip.id, { masterIds: [], oneOffs: [{ name: 'Passport', categoryId: 'cat-docs' }] }, ids('f'))).resolves.toMatchObject({
      oneOffs: 1,
    });
  });
});
