import { describe, expect, it } from 'vitest';
import type { Occasion } from '../db/types';
import { fixtureRecords, NOW, testContext } from '../test/fixture';
import { tripItemFromMaster } from './autofill';
import { occasionItemFromMaster } from './occasions';
import { groupTripItems } from './tripItemGroups';

const { categories, masterItems } = fixtureRecords();
const line = (masterId: string, extra = {}) => {
  const master = masterItems.find((m) => m.id === masterId)!;
  return { ...tripItemFromMaster(master, 'trip-1', testContext()), id: `line-${masterId}`, ...extra };
};

describe('trip items grouped by category', () => {
  it('groups in category order and items in master item order', () => {
    const items = [line('item-passport'), line('item-sunglasses'), line('item-toothbrush'), line('item-tshirt')];
    const groups = groupTripItems(categories, items, masterItems);
    expect(groups.map((g) => g.category.name)).toEqual(['Clothes', 'Wash bag', 'Documents']);
    expect(groups[0].items.map((i) => i.name)).toEqual(['T-shirt', 'Sunglasses']);
  });

  it('puts one-off items at the end of a category, in alphabetical order', () => {
    const oneOff = (name: string) => ({ ...line('item-tshirt'), id: name, masterItemId: null, name });
    const items = [oneOff('Zip bag'), line('item-swimsuit'), oneOff('Beach tent'), line('item-tshirt')];
    const clothes = groupTripItems(categories, items, masterItems)[0];
    expect(clothes.items.map((i) => i.name)).toEqual(['T-shirt', 'Swimsuit', 'Beach tent', 'Zip bag']);
  });

  it('uses the category stored on the trip item (rule 2), not the master item', () => {
    const moved = line('item-tshirt', { categoryId: 'cat-docs' });
    const groups = groupTripItems(categories, [moved], masterItems);
    expect(groups.map((g) => g.category.id)).toEqual(['cat-docs']);
  });

  it('leaves out deleted items and empty categories', () => {
    const items = [line('item-tshirt', { deletedAt: NOW }), line('item-passport')];
    expect(groupTripItems(categories, items, masterItems).map((g) => g.category.id)).toEqual(['cat-docs']);
  });

  it('keeps an item whose category has gone in a final "No category" group', () => {
    const gone = categories.map((c) => (c.id === 'cat-wash' ? { ...c, deletedAt: NOW } : c));
    const groups = groupTripItems(gone, [line('item-toothbrush'), line('item-tshirt')], masterItems);
    expect(groups.at(-1)?.category.name).toBe('No category');
    expect(groups.at(-1)?.items.map((i) => i.name)).toEqual(['Toothbrush']);
  });
});

describe('trip items grouped by category, with occasion items', () => {
  const occasion = (id: string, name: string, date: string, time: string | null = null): Occasion => ({
    id, name, date, time, tripId: 'trip-1', note: '', createdAt: NOW, updatedAt: NOW, deletedAt: null,
  });
  const wedding = occasion('occ-wedding', 'Wedding', '2027-07-03', '15:00');
  const dinner = occasion('occ-dinner', 'Dinner', '2027-07-04');
  const master = (id: string) => masterItems.find((m) => m.id === id)!;
  const forOccasion = (occ: Occasion, description: string, id: string) => ({
    ...occasionItemFromMaster(master('item-tshirt'), occ, description, testContext()),
    id,
  });
  const order = (items: ReturnType<typeof forOccasion>[], occasions: Occasion[]) =>
    groupTripItems(categories, items, masterItems, occasions)[0].items.map((i) => i.id);

  it('puts the generic line first, then occasion lines by occasion date and time, then by description', () => {
    const items = [forOccasion(dinner, 'Cream', 'dinner'), forOccasion(wedding, 'White', 'wedding-white'), line('item-tshirt'), forOccasion(wedding, 'Navy', 'wedding-navy')];
    expect(order(items, [dinner, wedding])).toEqual(['line-item-tshirt', 'wedding-navy', 'wedding-white', 'dinner']);
  });

  it('gives the same order whatever order the lines arrive in', () => {
    const items = [forOccasion(dinner, 'Cream', 'dinner'), forOccasion(wedding, 'Navy', 'wedding-navy'), line('item-tshirt')];
    expect(order([...items].reverse(), [wedding, dinner])).toEqual(order(items, [dinner, wedding]));
  });

  it('still orders by master item before anything else', () => {
    const socks = { ...line('item-ski-socks'), occasionId: 'occ-wedding' };
    const items = [socks, forOccasion(dinner, 'Cream', 'dinner'), line('item-tshirt')];
    expect(order(items, [wedding, dinner])).toEqual(['line-item-tshirt', 'dinner', 'line-item-ski-socks']);
  });

  it('puts occasion lines whose occasion is unknown after those with a known one, and does not fail', () => {
    const items = [forOccasion(occasion('occ-unknown', 'Mystery', '2027-01-01'), 'Odd', 'unknown'), forOccasion(wedding, 'Navy', 'wedding-navy')];
    expect(order(items, [wedding])).toEqual(['wedding-navy', 'unknown']);
  });

  it('works without the occasions list, falling back to description then id', () => {
    const items = [forOccasion(dinner, 'B', 'x2'), forOccasion(wedding, 'A', 'x1'), line('item-tshirt')];
    expect(order(items, [])).toEqual(['line-item-tshirt', 'x1', 'x2']);
  });
});
