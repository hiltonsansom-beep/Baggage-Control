import { describe, expect, it } from 'vitest';
import type { Bag, TripItem } from '../db/types';
import { fixtureRecords, LATER, NOW, testContext } from '../test/fixture';
import { tripItemFromMaster } from './autofill';
import { starterBags } from './bags';
import { bagItemCount, deleteBagRecords, MAX_BAG_NAME_LENGTH, newBag, updateBag, validateBagName } from './bagEdit';

const { masterItems } = fixtureRecords();
const [onMe, cabin, suitcase] = starterBags('trip-1', true, testContext());

function line(masterId: string, extra: Partial<TripItem> = {}): TripItem {
  const master = masterItems.find((m) => m.id === masterId)!;
  return { ...tripItemFromMaster(master, 'trip-1', testContext()), id: `line-${masterId}`, ...extra };
}

describe('bag names', () => {
  it('need at least one character that is not a space', () => {
    expect(validateBagName('')).toBe('Give the bag a name.');
    expect(validateBagName('   ')).toBe('Give the bag a name.');
  });

  it('are limited in length', () => {
    expect(validateBagName('x'.repeat(MAX_BAG_NAME_LENGTH))).toBeNull();
    expect(validateBagName('x'.repeat(MAX_BAG_NAME_LENGTH + 1))).toMatch(/characters or fewer/);
  });

  it('need not be unique', () => {
    expect(validateBagName('Suitcase')).toBeNull();
  });
});

describe('adding a bag', () => {
  it('goes at the end of the trip, is not built in, and has the chosen kind', () => {
    const bag = newBag('trip-1', '  Day bag ', 'other', [onMe, cabin, suitcase], testContext());
    expect(bag).toMatchObject({ name: 'Day bag', kind: 'other', isOnMe: false, order: 4, tripId: 'trip-1', deletedAt: null });
  });

  it('is first in the list when the trip has no bags, and ignores bags on other trips and deleted bags', () => {
    expect(newBag('trip-1', 'Bag', 'other', [], testContext()).order).toBe(1);
    const elsewhere: Bag = { ...suitcase, tripId: 'trip-2', order: 9 };
    const deleted: Bag = { ...suitcase, deletedAt: NOW, order: 8 };
    expect(newBag('trip-1', 'Bag', 'other', [onMe, elsewhere, deleted], testContext()).order).toBe(2);
  });
});

describe('renaming a bag and changing its kind', () => {
  it('changes the name and the kind', () => {
    const next = updateBag(suitcase, { name: ' Big case ', kind: 'cabin' }, LATER);
    expect(next).toMatchObject({ name: 'Big case', kind: 'cabin', updatedAt: LATER, isOnMe: false });
  });

  it('returns the same bag when nothing changes, so no write is needed', () => {
    expect(updateBag(suitcase, { name: 'Suitcase', kind: 'hold' }, LATER)).toBe(suitcase);
  });

  it('lets On me be renamed or given another kind, and it stays built in', () => {
    const next = updateBag(onMe, { name: 'Pockets', kind: 'cabin' }, LATER);
    expect(next).toMatchObject({ name: 'Pockets', kind: 'cabin', isOnMe: true });
  });
});

describe('counting a bag’s items', () => {
  it('counts the lines that are still on the trip', () => {
    const items = [
      line('item-tshirt', { bagId: suitcase.id }),
      line('item-ski-socks', { bagId: suitcase.id, packed: true }),
      line('item-sunglasses', { bagId: suitcase.id, deletedAt: NOW }),
      line('item-passport', { bagId: cabin.id }),
      line('item-swimsuit'),
    ];
    expect(bagItemCount(suitcase.id, items)).toBe(2);
    expect(bagItemCount(cabin.id, items)).toBe(1);
    expect(bagItemCount(onMe.id, items)).toBe(0);
  });
});

describe('deleting a bag', () => {
  it('sets deletedAt on the bag and leaves its items unassigned, touched by rule 3', () => {
    const items = [
      line('item-tshirt', { bagId: suitcase.id }),
      line('item-passport', { bagId: cabin.id }),
      line('item-swimsuit'),
    ];
    const result = deleteBagRecords(suitcase, items, LATER);
    expect(result.bag).toMatchObject({ id: suitcase.id, deletedAt: LATER, updatedAt: LATER });
    expect(result.items.map((i) => [i.name, i.bagId, i.touched, i.updatedAt])).toEqual([['T-shirt', null, true, LATER]]);
  });

  it('also clears the bag from lines already removed from the trip, so they never return with a missing bag', () => {
    const removed = line('item-tshirt', { bagId: suitcase.id, deletedAt: NOW, removedByUser: true });
    const result = deleteBagRecords(suitcase, [removed], LATER);
    expect(result.items[0]).toMatchObject({ bagId: null, deletedAt: NOW, removedByUser: true });
  });

  it('does not touch lines on another trip', () => {
    const other = line('item-tshirt', { bagId: suitcase.id, tripId: 'trip-2' });
    expect(deleteBagRecords(suitcase, [other], LATER).items).toEqual([]);
  });

  it('works on an empty bag', () => {
    const result = deleteBagRecords(cabin, [], LATER);
    expect(result.bag.deletedAt).toBe(LATER);
    expect(result.items).toEqual([]);
  });

  it('refuses to delete On me', () => {
    expect(() => deleteBagRecords(onMe, [], LATER)).toThrow('On me is built in and cannot be deleted.');
  });
});
