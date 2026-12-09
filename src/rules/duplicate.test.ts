import { describe, expect, it } from 'vitest';
import type { Bag, Occasion, TripItem, TripTask } from '../db/types';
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
  { ...stamp, id: 't-check-in', tripId: 'trip-src', templateId: 'task-check-in', name: 'Check in online', done: true, order: 2, touched: true, removedByUser: false },
  { ...stamp, id: 't-one-off', tripId: 'trip-src', templateId: null, name: 'Book the taxi', done: false, order: 9, touched: false, removedByUser: false },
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

  it('keeps quantities, notes and bag allocations, and clears ticks, to-buy and touched', () => {
    const swim = copy.tripItems.find((i) => i.name === 'Swimsuit')!;
    const suitcase = copy.bags.find((b) => b.name === 'Suitcase')!;
    expect(swim).toMatchObject({ quantity: 3, note: 'Both blue ones', bagId: suitcase.id, packed: false, toBuy: false, touched: false });
    expect(copy.tripItems.every((i) => !i.packed && !i.toBuy && !i.touched && !i.removedByUser)).toBe(true);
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

  it('copies tasks with ticks and touched cleared', () => {
    expect(copy.tripTasks.map((t) => t.name)).toEqual(['Check in online', 'Book the taxi']);
    expect(copy.tripTasks.every((t) => !t.done && !t.touched && t.tripId === copy.trip.id)).toBe(true);
  });

  it('gives every copied record a new id and leaves the source untouched', () => {
    const ids = [copy.trip, ...copy.bags, ...copy.tripItems, ...copy.occasions, ...copy.tripTasks].map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(tripItems[0].packed).toBe(true);
    expect(occasions[0].date).toBe('2027-07-03');
  });
});
