import { describe, expect, it } from 'vitest';
import { fixtureRecords, NOW, testContext } from '../test/fixture';
import { tripItemFromMaster } from './autofill';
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
