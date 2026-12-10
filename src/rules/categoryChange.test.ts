// Rule 22 (SPEC.md): the trip item sheet's Category chooser, and when the
// Masterfile question is asked. Rule 3: a category change marks the line touched.
import { describe, expect, it } from 'vitest';
import type { Category, MasterItem, TripItem } from '../db/types';
import { editorCategories } from '../masterfile/categoryManagement';
import { categoryRecords } from '../test/categoryFixture';
import { LATER, NOW, testContext } from '../test/fixture';
import { oneOffTripItem } from './addToTrip';
import { tripItemFromMaster } from './autofill';
import { lineCategoryChoices, masterItemToOfferMove } from './categoryChange';
import { occasionItemFromMaster } from './occasions';
import { updateTripItem } from './touched';

const { categories, masterItems } = categoryRecords();
const master = (id: string): MasterItem => masterItems.find((m) => m.id === id)!;
const withArchived = (...ids: string[]): Category[] => categories.map((c) => (ids.includes(c.id) ? { ...c, archived: true } : c));
const namesOf = (list: { name: string }[]) => list.map((c) => c.name);

describe('the Category chooser on the trip item sheet', () => {
  it('lists every category that is not archived, in category order', () => {
    expect(namesOf(lineCategoryChoices(categories, 'cat-tech'))).toEqual([
      'Peptides and injection kit',
      'Documents and essentials',
      'Tech and chargers',
      'Ski gear',
    ]);
  });

  it('does not offer an archived category', () => {
    const list = withArchived('cat-peptides', 'cat-ski');
    expect(namesOf(lineCategoryChoices(list, 'cat-tech'))).toEqual(['Documents and essentials', 'Tech and chargers']);
    expect(lineCategoryChoices(list, 'cat-docs').map((c) => c.id)).not.toContain('cat-ski');
  });

  it('does not offer a category that has been deleted', () => {
    const list = categories.map((c) => (c.id === 'cat-ski' ? { ...c, deletedAt: NOW } : c));
    expect(lineCategoryChoices(list, 'cat-tech').map((c) => c.id)).not.toContain('cat-ski');
  });

  it('shows a line’s own category when it is archived, marked as such, and no other archived one (rule 20)', () => {
    const list = withArchived('cat-peptides', 'cat-ski');
    expect(namesOf(lineCategoryChoices(list, 'cat-ski'))).toEqual([
      'Documents and essentials',
      'Tech and chargers',
      'Ski gear (archived)',
    ]);
  });

  it('shows a line whose category no longer exists as No category, so the chooser never holds a value it cannot show', () => {
    const choices = lineCategoryChoices(categories, 'cat-that-was-lost');
    expect(choices[0]).toEqual({ id: 'cat-that-was-lost', name: 'No category' });
    expect(choices).toHaveLength(5);
  });

  it('is the item editor’s own choice of categories, not a second list', () => {
    for (const list of [categories, withArchived('cat-ski'), withArchived('cat-docs', 'cat-tech')]) {
      for (const current of ['cat-docs', 'cat-ski', 'cat-peptides']) {
        expect(lineCategoryChoices(list, current)).toEqual(editorCategories(list, current));
      }
    }
  });
});

describe('when the Masterfile question is asked', () => {
  const ctx = () => testContext(LATER);
  const ordinary = (): TripItem => tripItemFromMaster(master('item-power-bank'), 'trip-1', ctx());
  const oneOff = (): TripItem => oneOffTripItem('trip-1', 'Power bank', 'cat-tech', ctx());
  const occasion = { id: 'occ-1', tripId: 'trip-1', name: 'Wedding', date: '2027-07-03', time: null, note: '', createdAt: NOW, updatedAt: NOW, deletedAt: null };
  const occasionItem = (): TripItem => occasionItemFromMaster(master('item-power-bank'), occasion, 'Spare', ctx());

  it('is asked for an ordinary line whose master item is not archived, and returns that master item', () => {
    expect(masterItemToOfferMove(ordinary(), master('item-power-bank'), 'cat-docs')).toEqual(master('item-power-bank'));
  });

  it('is never asked for a one-off line', () => {
    expect(masterItemToOfferMove(oneOff(), master('item-power-bank'), 'cat-docs')).toBeNull();
    expect(masterItemToOfferMove(oneOff(), undefined, 'cat-docs')).toBeNull();
  });

  it('is never asked for an occasion item, even one made from a master item', () => {
    const item = occasionItem();
    expect(item.masterItemId).toBe('item-power-bank');
    expect(masterItemToOfferMove(item, master('item-power-bank'), 'cat-docs')).toBeNull();
  });

  it('is not asked when the master item is archived', () => {
    expect(masterItemToOfferMove(ordinary(), { ...master('item-power-bank'), archived: true }, 'cat-docs')).toBeNull();
  });

  it('is not asked when the master item has been deleted or cannot be found', () => {
    expect(masterItemToOfferMove(ordinary(), { ...master('item-power-bank'), deletedAt: NOW }, 'cat-docs')).toBeNull();
    expect(masterItemToOfferMove(ordinary(), undefined, 'cat-docs')).toBeNull();
  });

  it('is not asked when the master item is some other item', () => {
    expect(masterItemToOfferMove(ordinary(), master('item-passport'), 'cat-tech')).toBeNull();
  });

  it('is not asked when the master item is already in the new category, since nothing would change', () => {
    expect(masterItemToOfferMove(ordinary(), master('item-power-bank'), 'cat-tech')).toBeNull();
  });

  it('is asked for a one-off line once it has been saved to the masterfile, as it is then an ordinary line', () => {
    const linked = { ...oneOff(), masterItemId: 'item-power-bank' };
    expect(masterItemToOfferMove(linked, master('item-power-bank'), 'cat-docs')).not.toBeNull();
  });
});

describe('rule 3: a category change marks the line touched', () => {
  const fresh = () => tripItemFromMaster(master('item-power-bank'), 'trip-1', testContext());

  it('touches an untouched line when its category changes', () => {
    const before = fresh();
    expect(before.touched).toBe(false);
    const after = updateTripItem(before, { categoryId: 'cat-docs' }, LATER);
    expect(after).toMatchObject({ categoryId: 'cat-docs', touched: true, updatedAt: LATER });
  });

  it('does not touch it, or rewrite it, when the category is set to what it already is', () => {
    const before = fresh();
    expect(updateTripItem(before, { categoryId: before.categoryId }, LATER)).toBe(before);
  });

  it('keeps the line touched if the category is changed back', () => {
    const moved = updateTripItem(fresh(), { categoryId: 'cat-docs' }, LATER);
    const back = updateTripItem(moved, { categoryId: 'cat-tech' }, LATER);
    expect(back).toMatchObject({ categoryId: 'cat-tech', touched: true });
  });

  it('changes nothing else about the line', () => {
    const before = fresh();
    const after = updateTripItem(before, { categoryId: 'cat-docs' }, LATER);
    expect({ ...after, categoryId: before.categoryId, touched: before.touched, updatedAt: before.updatedAt }).toEqual(before);
  });
});
