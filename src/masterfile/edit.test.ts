import { describe, expect, it } from 'vitest';
import { fixtureRecords, LATER, NOW, testContext } from '../test/fixture';
import { autoFillMasterItems, tripItemFromMaster } from '../rules/autofill';
import { duplicateTrip } from '../rules/duplicate';
import { tripActiveTagIds } from '../rules/tags';
import { makeTrip } from '../test/fixture';
import { activeItems } from './filter';
import {
  archiveItem,
  createMasterItem,
  draftFromItem,
  emptyDraft,
  MAX_NAME_LENGTH,
  nextOrder,
  restoreItem,
  updateMasterItem,
  validateDraft,
  validateItemName,
} from './edit';
import { validateOneOff } from '../rules/addToTrip';

const { masterItems, categories } = fixtureRecords();
const categoryIds = categories.map((c) => c.id);
const item = (id: string) => masterItems.find((m) => m.id === id)!;

describe('adding a master item', () => {
  it('starts with sensible defaults: default on, nothing else set', () => {
    expect(emptyDraft('cat-wash')).toEqual({
      name: '',
      categoryId: 'cat-wash',
      tagIds: [],
      defaultOn: true,
      packLast: false,
      keepInCabin: false,
    });
  });

  it('creates a record with a UUID-style id from the context, timestamps, and not archived', () => {
    const created = createMasterItem(
      { ...emptyDraft('cat-wash'), name: '  Razor ', tagIds: ['tag-ski', 'tag-ski'], packLast: true },
      masterItems,
      testContext(),
    );
    expect(created).toMatchObject({
      id: 'new-1',
      name: 'Razor',
      categoryId: 'cat-wash',
      tagIds: ['tag-ski'],
      defaultOn: true,
      packLast: true,
      keepInCabin: false,
      archived: false,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
    });
  });

  it('places the new item at the end of its category, counting archived items', () => {
    expect(nextOrder(masterItems, 'cat-clothes')).toBe(7); // Old hat (archived) is 6
    expect(nextOrder(masterItems, 'cat-docs')).toBe(3);
    expect(nextOrder([], 'cat-clothes')).toBe(1);
    const created = createMasterItem({ ...emptyDraft('cat-docs'), name: 'Visa' }, masterItems, testContext());
    expect(created.order).toBe(3);
  });

  it('uses a real UUID when made with the live context', async () => {
    const { liveContext } = await import('../rules/context');
    const created = createMasterItem({ ...emptyDraft('cat-docs'), name: 'Visa' }, masterItems, liveContext());
    expect(created.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});

describe('validating an item', () => {
  it('needs a name, a known category, and a name of sensible length', () => {
    expect(validateDraft({ ...emptyDraft('cat-docs'), name: 'Visa' }, categoryIds)).toBeNull();
    expect(validateDraft({ ...emptyDraft('cat-docs'), name: '   ' }, categoryIds)).toMatch(/name/);
    expect(validateDraft({ ...emptyDraft('cat-gone'), name: 'Visa' }, categoryIds)).toMatch(/category/);
    expect(validateDraft({ ...emptyDraft('cat-docs'), name: 'x'.repeat(MAX_NAME_LENGTH + 1) }, categoryIds)).toMatch(/characters/);
  });
});

describe('the one name check (rule 25: a one-off line’s name follows the same rules)', () => {
  it('needs a name that is not empty or blank, and at most 60 characters once trimmed', () => {
    expect(validateItemName('Visa')).toBeNull();
    expect(validateItemName('  Visa  ')).toBeNull();
    expect(validateItemName('x'.repeat(MAX_NAME_LENGTH))).toBeNull();
    expect(validateItemName(`  ${'x'.repeat(MAX_NAME_LENGTH)}  `)).toBeNull();
    expect(validateItemName('')).toBe('Give the item a name.');
    expect(validateItemName('   ')).toBe('Give the item a name.');
    expect(validateItemName('x'.repeat(MAX_NAME_LENGTH + 1))).toBe(`Keep the name to ${MAX_NAME_LENGTH} characters or fewer.`);
  });

  it('is the check validateDraft makes, and the check a one-off line from Add to trip gets, so none can drift apart', () => {
    for (const name of ['', '   ', 'Visa', 'x'.repeat(MAX_NAME_LENGTH + 1)]) {
      const problem = validateItemName(name);
      expect(validateDraft({ ...emptyDraft('cat-docs'), name }, ['cat-docs'])).toBe(problem);
      expect(validateOneOff(name, 'cat-docs', ['cat-docs'])).toBe(problem);
    }
  });

  it('is checked before the category, as it always was', () => {
    expect(validateDraft({ ...emptyDraft('cat-gone'), name: '' }, ['cat-docs'])).toBe('Give the item a name.');
    expect(validateDraft({ ...emptyDraft('cat-gone'), name: 'Visa' }, ['cat-docs'])).toBe('Choose a category.');
  });
});

describe('editing a master item', () => {
  it('changes name, tags and the three flags', () => {
    const before = item('item-sunglasses');
    const after = updateMasterItem(
      before,
      { ...draftFromItem(before), name: ' Polarised sunglasses', tagIds: ['tag-beach'], defaultOn: false, packLast: true, keepInCabin: true },
      masterItems,
      LATER,
    );
    expect(after).toMatchObject({
      name: 'Polarised sunglasses',
      tagIds: ['tag-beach'],
      defaultOn: false,
      packLast: true,
      keepInCabin: true,
      updatedAt: LATER,
      order: before.order,
      id: before.id,
    });
  });

  it('moves an item to the end of its new category when the category changes', () => {
    const before = item('item-tshirt');
    const after = updateMasterItem(before, { ...draftFromItem(before), categoryId: 'cat-docs' }, masterItems, LATER);
    expect(after.categoryId).toBe('cat-docs');
    expect(after.order).toBe(3);
  });

  it('returns the same object when nothing changed, whatever the tag order', () => {
    const before = item('item-sunglasses'); // tags: ski, beach
    expect(updateMasterItem(before, draftFromItem(before), masterItems, LATER)).toBe(before);
    expect(updateMasterItem(before, { ...draftFromItem(before), tagIds: ['tag-beach', 'tag-ski'] }, masterItems, LATER)).toBe(before);
  });

  it('does not change a trip item already made from it (rule 2)', () => {
    const before = item('item-toothbrush');
    const onTrip = tripItemFromMaster(before, 'trip-1', testContext());
    updateMasterItem(before, { ...draftFromItem(before), name: 'Electric toothbrush', categoryId: 'cat-docs', packLast: false }, masterItems, LATER);
    expect(onTrip).toMatchObject({ name: 'Toothbrush', categoryId: 'cat-wash', packLast: true });
  });
});

describe('rule 13: archiving and restoring', () => {
  it('archives without deleting, and leaves the item out of the masterfile list', () => {
    const archived = archiveItem(item('item-swimsuit'), LATER);
    expect(archived).toMatchObject({ archived: true, deletedAt: null, updatedAt: LATER });
    const list = masterItems.map((m) => (m.id === archived.id ? archived : m));
    expect(activeItems(list).map((i) => i.name)).not.toContain('Swimsuit');
  });

  it('leaves an archived item out of auto-fill', () => {
    const archived = archiveItem(item('item-tshirt'), LATER);
    const list = masterItems.map((m) => (m.id === archived.id ? archived : m));
    const names = autoFillMasterItems(list, tripActiveTagIds(makeTrip())).map((i) => i.name);
    expect(names).not.toContain('T-shirt');
  });

  it('keeps an archived item on an existing trip, and leaves it out of a duplicate', () => {
    const tshirt = item('item-tshirt');
    const line = tripItemFromMaster(tshirt, 'trip-1', testContext());
    const archived = archiveItem(tshirt, LATER);
    const list = masterItems.map((m) => (m.id === archived.id ? archived : m));
    // The trip item is a snapshot: archiving does not touch it.
    expect(line).toMatchObject({ name: 'T-shirt', deletedAt: null });
    const copy = duplicateTrip({
      trip: makeTrip(),
      bags: [],
      tripItems: [line],
      occasions: [],
      tripTasks: [],
      masterItems: list,
      newStartDate: '2027-04-01',
      newEndDate: '2027-04-08',
      ctx: testContext(LATER),
    });
    expect(copy.tripItems).toEqual([]);
  });

  it('restores with every setting as it was, and back in the lists', () => {
    const before = item('item-old-hat'); // archived in the fixture
    const restored = restoreItem(before, LATER);
    expect(restored).toMatchObject({ archived: false, updatedAt: LATER, name: 'Old hat', order: before.order, tagIds: before.tagIds });
    const list = masterItems.map((m) => (m.id === restored.id ? restored : m));
    expect(activeItems(list).map((i) => i.name)).toContain('Old hat');
  });

  it('archive then restore gives back the original item apart from updatedAt', () => {
    const original = item('item-sunglasses');
    const roundTrip = restoreItem(archiveItem(original, LATER), LATER);
    expect({ ...roundTrip, updatedAt: original.updatedAt }).toEqual(original);
  });

  it('is harmless to archive an archived item or restore an active one', () => {
    const archived = item('item-old-hat');
    const active = item('item-tshirt');
    expect(archiveItem(archived, LATER)).toBe(archived);
    expect(restoreItem(active, LATER)).toBe(active);
  });
});
