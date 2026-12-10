import { describe, expect, it } from 'vitest';
import type { TripItem } from '../db/types';
import { fixtureRecords, LATER, NOW, testContext } from '../test/fixture';
import { addableMasterItems, addMasterItemsToTrip, addToTripGroups, linkToMasterItem, oneOffTripItem, validateOneOff } from './addToTrip';
import { tripItemFromMaster } from './autofill';

const { categories, masterItems } = fixtureRecords();
const master = (id: string) => masterItems.find((m) => m.id === id)!;
const line = (masterId: string, extra: Partial<TripItem> = {}): TripItem => ({
  ...tripItemFromMaster(master(masterId), 'trip-1', testContext()),
  id: `line-${masterId}`,
  ...extra,
});
const removedByUser = (masterId: string, extra: Partial<TripItem> = {}) =>
  line(masterId, { deletedAt: NOW, removedByUser: true, ...extra });
const idsOf = (items: { master: { id: string } }[]) => items.map((a) => a.master.id);

describe('master items that can be added to a trip', () => {
  it('lists live, non-archived master items that are not on the trip', () => {
    const onTrip = [line('item-tshirt'), line('item-passport')];
    const ids = idsOf(addableMasterItems(masterItems, onTrip));
    expect(ids).not.toContain('item-tshirt');
    expect(ids).not.toContain('item-passport');
    expect(ids).toContain('item-swimsuit');
  });

  it('includes default-off items and items whose tags do not match the trip', () => {
    const ids = idsOf(addableMasterItems(masterItems, []));
    expect(ids).toContain('item-umbrella'); // default off, tagged City
    expect(ids).toContain('item-boarding-pass'); // tagged Flying
  });

  it('leaves out archived and deleted master items (rule 13)', () => {
    const withDeleted = masterItems.map((m) => (m.id === 'item-swimsuit' ? { ...m, deletedAt: NOW } : m));
    const ids = idsOf(addableMasterItems(withDeleted, []));
    expect(ids).not.toContain('item-old-hat'); // archived
    expect(ids).not.toContain('item-swimsuit'); // deleted
  });

  it('includes items removed earlier and marks them, whether the user removed them or a tag turned off', () => {
    const lines = [removedByUser('item-ski-socks'), line('item-sunglasses', { deletedAt: NOW, removedByUser: false })];
    const addable = addableMasterItems(masterItems, lines);
    expect(addable.find((a) => a.master.id === 'item-ski-socks')?.removedEarlier).toBe(true);
    expect(addable.find((a) => a.master.id === 'item-sunglasses')?.removedEarlier).toBe(true);
    expect(addable.find((a) => a.master.id === 'item-swimsuit')?.removedEarlier).toBe(false);
  });

  it('does not list an item that is on the trip, even if an older line for it was removed', () => {
    const lines = [removedByUser('item-tshirt', { id: 'old' }), line('item-tshirt', { id: 'new' })];
    expect(idsOf(addableMasterItems(masterItems, lines))).not.toContain('item-tshirt');
  });

  it('an occasion item of the same type does not stop the generic line being added', () => {
    const occasionLine = line('item-tshirt', { occasionId: 'occ-1' });
    expect(idsOf(addableMasterItems(masterItems, [occasionLine]))).toContain('item-tshirt');
  });
});

describe('the Add to trip list', () => {
  it('groups by category in category order, alphabetical inside (rule 23), and leaves out empty categories', () => {
    const groups = addToTripGroups(categories, masterItems, [line('item-tshirt'), line('item-ski-socks'), line('item-sunglasses'), line('item-swimsuit'), line('item-umbrella')], '');
    // Everything in Clothes is on the trip already (the archived hat is never listed), so Clothes is gone.
    expect(groups.map((g) => g.category.name)).toEqual(['Wash bag', 'Documents']);
    expect(groups[1].items.map((a) => a.master.name)).toEqual(['Boarding pass', 'Passport']);
  });

  it('filters by search, ignoring case and accents, and needs every word', () => {
    const groups = addToTripGroups(categories, masterItems, [], 'PASS board');
    expect(groups.map((g) => g.items.map((a) => a.master.name))).toEqual([['Boarding pass']]);
    expect(addToTripGroups(categories, masterItems, [], 'zzz')).toEqual([]);
  });

  it('carries the removed-earlier mark into the groups', () => {
    const groups = addToTripGroups(categories, masterItems, [removedByUser('item-umbrella')], 'umbrella');
    expect(groups[0].items).toEqual([{ master: master('item-umbrella'), removedEarlier: true }]);
  });
});

describe('adding master items to a trip', () => {
  const ctx = () => testContext(LATER);
  const add = (masterIds: string[], tripItems: TripItem[] = []) =>
    addMasterItemsToTrip({ tripId: 'trip-1', masterIds, masterItems, tripItems, ctx: ctx() });

  it('makes a new line that is touched from the moment it is added (rule 3), copied from the master item (rule 2)', () => {
    const { added, revived } = add(['item-passport']);
    expect(revived).toEqual([]);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      tripId: 'trip-1',
      masterItemId: 'item-passport',
      name: 'Passport',
      categoryId: 'cat-docs',
      keepInCabin: true,
      quantity: 1,
      bagId: null,
      packed: false,
      toBuy: false,
      touched: true,
      removedByUser: false,
      deletedAt: null,
    });
  });

  it('adds default-off items', () => {
    expect(add(['item-umbrella']).added.map((i) => i.name)).toEqual(['Umbrella']);
  });

  it('brings back an item the user removed as the same line, clearing deletedAt, removedByUser and the tick (rule 5)', () => {
    const removed = removedByUser('item-ski-socks', { quantity: 3, note: 'Wool', bagId: 'bag-1', toBuy: true, packed: true });
    const { added, revived } = add(['item-ski-socks'], [removed]);
    expect(added).toEqual([]);
    expect(revived).toEqual([
      { ...removed, deletedAt: null, removedByUser: false, packed: false, touched: true, updatedAt: LATER },
    ]);
  });

  it('rule 5: a returning item is unticked, and keeps its quantity, note, bag and to-buy flag', () => {
    const removed = removedByUser('item-ski-socks', { quantity: 3, note: 'Wool', bagId: 'bag-1', toBuy: true, packed: true });
    const [back] = add(['item-ski-socks'], [removed]).revived;
    expect(back).toMatchObject({ packed: false, quantity: 3, note: 'Wool', bagId: 'bag-1', toBuy: true });
  });

  it('rule 5: an item that was never ticked stays unticked when it returns', () => {
    const [back] = add(['item-ski-socks'], [removedByUser('item-ski-socks')]).revived;
    expect(back.packed).toBe(false);
  });

  it('rule 5: only the line that comes back is unticked, other lines are not changed', () => {
    const other = line('item-passport', { packed: true });
    const { revived, added } = add(['item-ski-socks'], [other, removedByUser('item-ski-socks', { packed: true })]);
    expect(revived).toHaveLength(1);
    expect(added).toEqual([]);
    expect(other.packed).toBe(true);
  });

  it('also brings back a line a tag switch removed, and makes it touched', () => {
    const autoRemoved = line('item-sunglasses', { deletedAt: NOW, removedByUser: false, touched: false });
    const { revived } = add(['item-sunglasses'], [autoRemoved]);
    expect(revived[0]).toMatchObject({ id: autoRemoved.id, deletedAt: null, removedByUser: false, touched: true });
  });

  it('brings back only the most recently changed line when an item was removed more than once', () => {
    const older = removedByUser('item-tshirt', { id: 'older', updatedAt: NOW });
    const newer = removedByUser('item-tshirt', { id: 'newer', updatedAt: LATER });
    const { revived } = add(['item-tshirt'], [older, newer]);
    expect(revived.map((i) => i.id)).toEqual(['newer']);
  });

  it('skips archived items, items already on the trip, unknown ids and repeats', () => {
    const { added, revived } = add(
      ['item-old-hat', 'item-tshirt', 'nope', 'item-swimsuit', 'item-swimsuit'],
      [line('item-tshirt')],
    );
    expect(added.map((i) => i.name)).toEqual(['Swimsuit']);
    expect(revived).toEqual([]);
  });

  it('ignores lines that belong to another trip', () => {
    const elsewhere = line('item-tshirt', { tripId: 'trip-2' });
    expect(add(['item-tshirt'], [elsewhere]).added.map((i) => i.name)).toEqual(['T-shirt']);
  });

  it('adds several at once, new and returning together', () => {
    const { added, revived } = add(['item-swimsuit', 'item-ski-socks', 'item-umbrella'], [removedByUser('item-ski-socks')]);
    expect(added.map((i) => i.name)).toEqual(['Swimsuit', 'Umbrella']);
    expect(revived.map((i) => i.name)).toEqual(['Ski socks']);
  });
});

describe('one-off lines', () => {
  it('need a name and a category', () => {
    const ids = categories.map((c) => c.id);
    expect(validateOneOff('Beach tent', 'cat-clothes', ids)).toBeNull();
    expect(validateOneOff('   ', 'cat-clothes', ids)).toBe('Give the item a name.');
    expect(validateOneOff('Beach tent', 'cat-nowhere', ids)).toBe('Choose a category.');
    expect(validateOneOff('x'.repeat(61), 'cat-clothes', ids)).toMatch(/60 characters/);
  });

  it('are made with no master item, quantity 1, no flags, and touched from the moment they are added (rule 3)', () => {
    expect(oneOffTripItem('trip-1', '  Beach tent ', 'cat-clothes', testContext(LATER))).toEqual({
      id: 'new-1',
      createdAt: LATER,
      updatedAt: LATER,
      deletedAt: null,
      tripId: 'trip-1',
      masterItemId: null,
      name: 'Beach tent',
      categoryId: 'cat-clothes',
      quantity: 1,
      bagId: null,
      packed: false,
      toBuy: false,
      note: '',
      packLast: false,
      keepInCabin: false,
      occasionId: null,
      occasionDescription: '',
      touched: true,
      removedByUser: false,
    });
  });
});

describe('saving a one-off to the masterfile (rule 12)', () => {
  it('links the line to the new master item and takes the name, category, pack last and keep in cabin the user chose', () => {
    const tent = oneOffTripItem('trip-1', 'Beach tent', 'cat-clothes', testContext());
    const saved = { ...master('item-swimsuit'), id: 'master-new', name: 'Beach shelter', categoryId: 'cat-docs', packLast: true, keepInCabin: true };
    expect(linkToMasterItem({ ...tent, quantity: 2, note: 'Blue', packed: true }, saved, LATER)).toEqual({
      ...tent,
      quantity: 2,
      note: 'Blue',
      packed: true,
      masterItemId: 'master-new',
      name: 'Beach shelter',
      categoryId: 'cat-docs',
      packLast: true,
      keepInCabin: true,
      updatedAt: LATER,
    });
  });
});
