import { describe, expect, it } from 'vitest';
import type { Bag, Occasion, TripItem, TripTask } from '../db/types';
import { categoryRecords } from '../test/categoryFixture';
import { fixtureRecords, LATER, makeTrip, NOW, testContext } from '../test/fixture';
import { tripItemFromMaster } from './autofill';
import { duplicateTrip } from './duplicate';

const records = fixtureRecords();
const master = (id: string) => records.masterItems.find((m) => m.id === id)!;
const stamp = { createdAt: NOW, updatedAt: NOW, deletedAt: null };

const source = makeTrip({
  id: 'trip-src',
  name: 'Summer',
  startDate: '2027-06-28',
  endDate: '2027-07-12',
  flying: true,
  crossingBorders: true,
  activeTagIds: ['tag-beach'],
});

const bags: Bag[] = [
  { ...stamp, id: 'bag-on-me', tripId: 'trip-src', name: 'On me', kind: 'other', isOnMe: true, order: 1 },
  { ...stamp, id: 'bag-case', tripId: 'trip-src', name: 'Suitcase', kind: 'hold', isOnMe: false, order: 2 },
  { ...stamp, id: 'bag-gone', tripId: 'trip-src', name: 'Deleted bag', kind: 'other', isOnMe: false, order: 3, deletedAt: NOW },
];

const occasions: Occasion[] = [
  { ...stamp, id: 'occ-wedding', tripId: 'trip-src', name: 'Wedding', date: '2027-07-03', time: '15:00', note: 'Garden' },
];

function line(masterId: string, id: string, extra: Partial<TripItem> = {}): TripItem {
  return { ...tripItemFromMaster(master(masterId), 'trip-src', testContext()), id, ...extra };
}

const tripItems: TripItem[] = [
  line('item-swimsuit', 'i-swim', { quantity: 3, bagId: 'bag-case', packed: true, toBuy: true, touched: true, note: 'Both blue ones' }),
  line('item-passport', 'i-passport', { bagId: 'bag-on-me', packed: true, touched: true }),
  line('item-tshirt', 'i-shirt-occasion', { occasionId: 'occ-wedding', occasionDescription: 'White linen', bagId: 'bag-gone' }),
  line('item-sunglasses', 'i-removed', { deletedAt: NOW, removedByUser: true }),
  line('item-toothbrush', 'i-archived-later'),
  { ...line('item-tshirt', 'i-one-off'), masterItemId: null, name: 'Beach tent', toBuy: true },
];

const tripTasks: TripTask[] = [
  // Added by auto-fill, then ticked, so touched but not added by hand.
  { ...stamp, id: 't-check-in', tripId: 'trip-src', templateId: 'task-check-in', name: 'Check in online', done: true, order: 2, touched: true, removedByUser: false, addedByHand: false },
  // Added by hand through Add task: one from the library, one a one-off.
  { ...stamp, id: 't-wax', tripId: 'trip-src', templateId: 'task-wax-skis', name: 'Wax the skis', done: true, order: 4, touched: true, removedByUser: false, addedByHand: true },
  { ...stamp, id: 't-one-off', tripId: 'trip-src', templateId: null, name: 'Book the taxi', done: false, order: 9, touched: true, removedByUser: false, addedByHand: true },
];

// The toothbrush was archived in the masterfile after the source trip was packed.
const masterItems = records.masterItems.map((m) => (m.id === 'item-toothbrush' ? { ...m, archived: true } : m));

function duplicate(newStartDate: string, newEndDate: string) {
  return duplicateTrip({
    trip: source,
    bags,
    tripItems,
    occasions,
    tripTasks,
    masterItems,
    newStartDate,
    newEndDate,
    ctx: testContext(LATER),
  });
}

describe('rule 8: duplicate a trip', () => {
  const copy = duplicate('2028-07-29', '2028-08-12');

  it('copies the trip settings with the new dates and a new id', () => {
    expect(copy.trip).toMatchObject({
      name: 'Summer',
      destination: source.destination,
      flying: true,
      crossingBorders: true,
      activeTagIds: ['tag-beach'],
      startDate: '2028-07-29',
      endDate: '2028-08-12',
      createdAt: LATER,
      deletedAt: null,
    });
    expect(copy.trip.id).not.toBe('trip-src');
  });

  it('copies live bags with new ids', () => {
    expect(copy.bags.map((b) => b.name)).toEqual(['On me', 'Suitcase']);
    expect(copy.bags.every((b) => b.tripId === copy.trip.id && !b.id.startsWith('bag-'))).toBe(true);
    expect(copy.bags[0].isOnMe).toBe(true);
  });

  it('moves occasion dates by the same number of days as the start date', () => {
    // Start moves 2027-06-28 -> 2028-07-29: 397 days, across a leap day and a month end.
    expect(copy.occasions).toHaveLength(1);
    expect(copy.occasions[0]).toMatchObject({ name: 'Wedding', date: '2028-08-03', time: '15:00', note: 'Garden' });
  });

  it('moves occasions earlier when the new start date is earlier', () => {
    expect(duplicate('2027-06-01', '2027-06-15').occasions[0].date).toBe('2027-06-06');
  });

  it('keeps quantities, notes and bag allocations, and clears ticks and to-buy flags', () => {
    const swim = copy.tripItems.find((i) => i.name === 'Swimsuit')!;
    const suitcase = copy.bags.find((b) => b.name === 'Suitcase')!;
    expect(swim).toMatchObject({ quantity: 3, note: 'Both blue ones', bagId: suitcase.id, packed: false, toBuy: false });
    expect(copy.tripItems.every((i) => !i.packed && !i.toBuy && !i.removedByUser)).toBe(true);
  });

  it('rule 8: every copied line that has a bag is touched, and every other line is not (here none is in another category than its master item)', () => {
    const byName = (name: string) => copy.tripItems.find((i) => i.name === name)!;
    expect(byName('Swimsuit')).toMatchObject({ touched: true }); // in the Suitcase
    expect(byName('Passport')).toMatchObject({ touched: true }); // On me
    expect(byName('Beach tent')).toMatchObject({ bagId: null, touched: false });
    expect(copy.tripItems.every((i) => i.touched === (i.bagId !== null))).toBe(true);
  });

  it('a line whose bag was not copied loses the bag, so it is not touched', () => {
    // The wedding shirt sat in a deleted bag in the source.
    const shirt = copy.tripItems.find((i) => i.occasionDescription === 'White linen')!;
    expect(shirt).toMatchObject({ bagId: null, touched: false });
  });

  it('a line that was untouched in the source is touched in the copy once it has a bag', () => {
    const result = duplicateTrip({
      trip: source,
      bags,
      tripItems: [line('item-swimsuit', 'i-bagged', { bagId: 'bag-case', touched: false }), line('item-sunglasses', 'i-loose', { touched: false })],
      occasions: [],
      tripTasks: [],
      masterItems,
      newStartDate: '2028-07-29',
      newEndDate: '2028-08-12',
      ctx: testContext(LATER),
    });
    expect(result.tripItems.map((i) => [i.name, i.touched])).toEqual([
      ['Swimsuit', true],
      ['Sunglasses', false],
    ]);
  });

  it('a line that was touched in the source but has no bag is not touched in the copy', () => {
    const result = duplicateTrip({
      trip: source,
      bags,
      tripItems: [line('item-swimsuit', 'i-touched', { touched: true, packed: true, quantity: 2 })],
      occasions: [],
      tripTasks: [],
      masterItems,
      newStartDate: '2028-07-29',
      newEndDate: '2028-08-12',
      ctx: testContext(LATER),
    });
    expect(result.tripItems[0]).toMatchObject({ touched: false, packed: false, quantity: 2 });
  });

  it('links occasion items to the copied occasion, and drops links to bags that were not copied', () => {
    const shirt = copy.tripItems.find((i) => i.occasionDescription === 'White linen')!;
    expect(shirt.occasionId).toBe(copy.occasions[0].id);
    expect(shirt.bagId).toBeNull();
  });

  it('leaves out items whose master item is now archived, and items removed from the source', () => {
    const copied = copy.tripItems.map((i) => i.name).sort();
    expect(copied).toEqual(['Beach tent', 'Passport', 'Swimsuit', 'T-shirt']);
  });

  it('copies one-off items', () => {
    expect(copy.tripItems.find((i) => i.name === 'Beach tent')?.masterItemId).toBeNull();
  });

  it('copies every live task with its tick cleared', () => {
    expect(copy.tripTasks.map((t) => t.name)).toEqual(['Check in online', 'Wax the skis', 'Book the taxi']);
    expect(copy.tripTasks.every((t) => !t.done && !t.removedByUser && t.tripId === copy.trip.id)).toBe(true);
  });

  it('rule 8: a task added by hand keeps addedByHand and stays touched, from the library or as a one-off', () => {
    const byName = (name: string) => copy.tripTasks.find((t) => t.name === name)!;
    expect(byName('Wax the skis')).toMatchObject({ addedByHand: true, touched: true, templateId: 'task-wax-skis' });
    expect(byName('Book the taxi')).toMatchObject({ addedByHand: true, touched: true, templateId: null });
  });

  it('rule 8: every other task has touched reset, even one that was ticked in the source', () => {
    expect(copy.tripTasks.find((t) => t.name === 'Check in online')).toMatchObject({ addedByHand: false, touched: false });
    expect(copy.tripTasks.every((t) => t.touched === t.addedByHand)).toBe(true);
  });

  it('a task stored without addedByHand is treated as not added by hand', () => {
    const { addedByHand: _dropped, ...older } = tripTasks[1];
    const result = duplicateTrip({
      trip: source,
      bags: [],
      tripItems: [],
      occasions: [],
      tripTasks: [older as TripTask],
      masterItems,
      newStartDate: '2028-07-29',
      newEndDate: '2028-08-12',
      ctx: testContext(LATER),
    });
    expect(result.tripTasks[0]).toMatchObject({ name: 'Wax the skis', addedByHand: false, touched: false });
  });

  it('gives every copied record a new id and leaves the source untouched', () => {
    const ids = [copy.trip, ...copy.bags, ...copy.tripItems, ...copy.occasions, ...copy.tripTasks].map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(tripItems[0].packed).toBe(true);
    expect(occasions[0].date).toBe('2027-07-03');
  });
});

describe('rule 8: duplicating a trip with occasions and occasion items', () => {
  const stampOcc = { createdAt: NOW, updatedAt: NOW, deletedAt: null };
  const dinner: Occasion = { ...stampOcc, id: 'occ-dinner', tripId: 'trip-src', name: 'Dinner', date: '2027-07-05', time: null, note: '' };
  const goneOccasion: Occasion = { ...stampOcc, id: 'occ-gone', tripId: 'trip-src', name: 'Cancelled', date: '2027-07-06', time: '10:00', note: '', deletedAt: NOW };
  const wedding = occasions[0];

  const occasionLines: TripItem[] = [
    // A generic shirt and two wedding shirts: separate lines.
    line('item-tshirt', 'i-generic-shirt', { quantity: 2 }),
    line('item-tshirt', 'i-wedding-shirt', { occasionId: 'occ-wedding', occasionDescription: 'Navy linen, Hugo Boss', bagId: 'bag-case', packed: true, toBuy: true, touched: true }),
    line('item-tshirt', 'i-dinner-shirt', { occasionId: 'occ-dinner', occasionDescription: 'Cream polo' }),
    // A one-off occasion item.
    { ...line('item-tshirt', 'i-wedding-hat'), masterItemId: null, name: 'Fascinator', occasionId: 'occ-wedding', occasionDescription: 'Sage green', bagId: 'bag-on-me' },
    // An occasion item whose master item was archived later, and one removed from its occasion, and one of a deleted occasion.
    line('item-toothbrush', 'i-archived-occasion', { occasionId: 'occ-wedding', occasionDescription: 'Travel' }),
    line('item-sunglasses', 'i-removed-occasion', { occasionId: 'occ-wedding', occasionDescription: 'Aviators', deletedAt: NOW, removedByUser: true }),
    line('item-swimsuit', 'i-deleted-occasion', { occasionId: 'occ-gone', occasionDescription: 'Red', deletedAt: NOW }),
  ];

  const result = duplicateTrip({
    trip: source,
    bags,
    tripItems: occasionLines,
    occasions: [wedding, dinner, goneOccasion],
    tripTasks: [],
    masterItems,
    newStartDate: '2027-07-05', // a week later: occasions move by 7 days
    newEndDate: '2027-07-19',
    ctx: testContext(LATER),
  });
  const copiedOccasion = (name: string) => result.occasions.find((o) => o.name === name)!;
  const copiedLine = (description: string) => result.tripItems.find((i) => i.occasionDescription === description)!;

  it('copies live occasions with their dates moved by the same number of days as the start date, and leaves out deleted ones', () => {
    expect(result.occasions.map((o) => [o.name, o.date, o.time])).toEqual([
      ['Wedding', '2027-07-10', '15:00'],
      ['Dinner', '2027-07-12', null],
    ]);
  });

  it('copies each occasion item with its description, linked to the copied occasion, not the original', () => {
    const wed = copiedLine('Navy linen, Hugo Boss');
    expect(wed).toMatchObject({ name: 'T-shirt', occasionId: copiedOccasion('Wedding').id });
    expect(wed.occasionId).not.toBe('occ-wedding');
    expect(copiedLine('Cream polo').occasionId).toBe(copiedOccasion('Dinner').id);
  });

  it('copies one-off occasion items too', () => {
    expect(copiedLine('Sage green')).toMatchObject({ name: 'Fascinator', masterItemId: null, occasionId: copiedOccasion('Wedding').id });
  });

  it('keeps the generic line separate from the occasion items, with its own quantity', () => {
    const generic = result.tripItems.filter((i) => i.name === 'T-shirt' && i.occasionId === null);
    expect(generic).toHaveLength(1);
    expect(generic[0].quantity).toBe(2);
    expect(result.tripItems.filter((i) => i.name === 'T-shirt')).toHaveLength(3);
  });

  it('clears ticks and to-buy on occasion items, keeps their bags, and marks the bagged ones touched (rule 8)', () => {
    const wed = copiedLine('Navy linen, Hugo Boss');
    const suitcase = result.bags.find((b) => b.name === 'Suitcase')!;
    expect(wed).toMatchObject({ packed: false, toBuy: false, bagId: suitcase.id, touched: true });
    expect(copiedLine('Sage green')).toMatchObject({ bagId: result.bags.find((b) => b.isOnMe)!.id, touched: true });
    expect(copiedLine('Cream polo')).toMatchObject({ bagId: null, touched: false });
  });

  it('leaves out occasion items whose master item is archived, that were removed, or that belonged to a deleted occasion', () => {
    expect(result.tripItems.map((i) => i.occasionDescription).sort()).toEqual(['', 'Cream polo', 'Navy linen, Hugo Boss', 'Sage green']);
  });

  it('leaves the source occasions and items exactly as they were', () => {
    expect(wedding.date).toBe('2027-07-03');
    expect(occasionLines[1]).toMatchObject({ packed: true, occasionId: 'occ-wedding' });
  });
});

describe('rule 8: a copied line whose category differs from its master item’s category is touched', () => {
  // Power bank is in Tech and chargers, Ski goggles in Ski gear and Passport in Documents and essentials in the masterfile.
  const { masterItems: catMasters } = categoryRecords();
  const catMaster = (id: string) => catMasters.find((m) => m.id === id)!;
  const catLine = (masterId: string, id: string, extra: Partial<TripItem> = {}): TripItem => ({
    ...tripItemFromMaster(catMaster(masterId), 'trip-src', testContext()),
    id,
    ...extra,
  });
  function copyOf(items: TripItem[], over: { masters?: typeof catMasters; occasions?: Occasion[] } = {}) {
    return duplicateTrip({
      trip: source,
      bags,
      tripItems: items,
      occasions: over.occasions ?? [],
      tripTasks: [],
      masterItems: over.masters ?? catMasters,
      newStartDate: '2028-07-29',
      newEndDate: '2028-08-12',
      ctx: testContext(LATER),
    }).tripItems;
  }

  it('marks a line that was moved to another category on the trip, even with no bag, and keeps it in that category', () => {
    const copied = copyOf([catLine('item-power-bank', 'l-bank', { categoryId: 'cat-docs', touched: true })]);
    expect(copied[0]).toMatchObject({ name: 'Power bank', categoryId: 'cat-docs', bagId: null, touched: true });
  });

  it('does not mark a line that is still in its master item’s category, bag or no bag aside', () => {
    const copied = copyOf([catLine('item-ski-goggles', 'l-goggles', { touched: true, packed: true })]);
    expect(copied[0]).toMatchObject({ name: 'Ski goggles', categoryId: 'cat-ski', touched: false, packed: false });
  });

  it('marks the moved line and leaves its neighbours as they were, in one copy', () => {
    const copied = copyOf([
      catLine('item-power-bank', 'l-bank', { categoryId: 'cat-docs' }), // moved: touched
      catLine('item-ski-goggles', 'l-goggles'), // not moved, no bag: not touched
      catLine('item-passport', 'l-passport', { bagId: 'bag-on-me' }), // not moved, in a bag: touched by the bag
    ]);
    expect(copied.map((i) => [i.name, i.touched])).toEqual([
      ['Power bank', true],
      ['Ski goggles', false],
      ['Passport', true],
    ]);
  });

  it('marks a moved line that also has a bag, once', () => {
    const copied = copyOf([catLine('item-power-bank', 'l-bank', { categoryId: 'cat-docs', bagId: 'bag-case' })]);
    expect(copied[0]).toMatchObject({ touched: true, bagId: expect.stringMatching(/^new-/) });
  });

  it('marks a moved occasion item, which is also linked to a master item', () => {
    const wedding = occasions[0];
    const copied = copyOf([catLine('item-power-bank', 'l-bank-wedding', { categoryId: 'cat-ski', occasionId: 'occ-wedding', occasionDescription: 'Spare' })], {
      occasions: [wedding],
    });
    expect(copied[0]).toMatchObject({ categoryId: 'cat-ski', occasionDescription: 'Spare', touched: true });
  });

  it('never marks a one-off line for its category: it has no master item to differ from', () => {
    const oneOff: TripItem = { ...catLine('item-power-bank', 'l-one-off', { categoryId: 'cat-ski' }), masterItemId: null };
    expect(copyOf([oneOff])[0]).toMatchObject({ masterItemId: null, categoryId: 'cat-ski', touched: false });
  });

  it('compares with the master item as it is when the trip is duplicated', () => {
    // Power bank was in Tech and chargers when the line was made. The masterfile has since moved it to Documents and essentials.
    const moved = catMasters.map((m) => (m.id === 'item-power-bank' ? { ...m, categoryId: 'cat-docs' } : m));
    const copied = copyOf([catLine('item-power-bank', 'l-bank')], { masters: moved });
    expect(copied[0]).toMatchObject({ categoryId: 'cat-tech', touched: true });
    // And a line that matches the master item as it is now is not marked, even if it once differed.
    expect(copyOf([catLine('item-power-bank', 'l-bank', { categoryId: 'cat-docs' })], { masters: moved })[0].touched).toBe(false);
  });

  it('leaves out a line whose master item is archived, however its category differs', () => {
    const archived = catMasters.map((m) => (m.id === 'item-power-bank' ? { ...m, archived: true } : m));
    expect(copyOf([catLine('item-power-bank', 'l-bank', { categoryId: 'cat-docs' })], { masters: archived })).toEqual([]);
  });

  it('changes nothing else about the line, and leaves the source line alone', () => {
    const source1 = catLine('item-power-bank', 'l-bank', { categoryId: 'cat-docs', quantity: 2, note: 'Black', touched: true, packed: true, toBuy: true });
    const copied = copyOf([source1])[0];
    expect(copied).toMatchObject({ quantity: 2, note: 'Black', packed: false, toBuy: false, removedByUser: false });
    expect(source1).toMatchObject({ touched: true, packed: true, toBuy: true });
  });
});
