import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { replaceAllData } from '../backup/importBackup';
import { BaggageControlDB } from '../db/db';
import type { Occasion, TripItem } from '../db/types';
import type { RuleContext } from '../rules/context';
import { updateTripItem } from '../rules/touched';
import { splitTrips } from '../rules/tripList';
import { fixtureRecords, LATER, NOW } from '../test/fixture';
import { emptyTripDraft, type TripDraft } from './draft';
import { describeTripChange } from './format';
import { createTrip, deleteTripInDb, duplicateTripInDb, editTrip } from './store';

let n = 0;
let db: BaggageControlDB;
async function freshDb() {
  db = new BaggageControlDB(`trips-test-${++n}`);
  await replaceAllData(db, fixtureRecords());
  return db;
}
afterEach(async () => {
  await db?.delete();
});

/** Predictable, unique ids across a whole test: <prefix>-1, <prefix>-2, ... */
function ids(prefix: string, now: string = NOW): RuleContext {
  let i = 0;
  return { now, newId: () => `${prefix}-${++i}` };
}

const skiDraft: TripDraft = {
  ...emptyTripDraft('2027-03-01'),
  name: 'Ski week',
  destination: 'Austria',
  flying: true,
  crossingBorders: true,
  activeTagIds: ['tag-ski'],
};
const beachDraft: TripDraft = {
  ...emptyTripDraft('2027-07-01'),
  name: 'Beach week',
  destination: 'Portugal',
  flying: false,
  crossingBorders: false,
  activeTagIds: ['tag-beach'],
};

const names = (records: { name: string }[]) => records.map((r) => r.name).sort();
const live = <T extends { deletedAt: string | null }>(records: T[]) => records.filter((r) => r.deletedAt === null);
const itemsOf = (tripId: string) => db.tripItems.where('tripId').equals(tripId).toArray();
const tasksOf = (tripId: string) => db.tripTasks.where('tripId').equals(tripId).toArray();
const bagsOf = (tripId: string) => db.bags.where('tripId').equals(tripId).toArray();

describe('New trip: written to the database', () => {
  it('with flying and crossing borders: trip, three starter bags, auto-filled items and tasks', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, skiDraft, ids('ski'));

    expect(await db.trips.get(trip.id)).toMatchObject({
      name: 'Ski week',
      destination: 'Austria',
      startDate: '2027-03-01',
      endDate: '2027-03-08',
      flying: true,
      crossingBorders: true,
      activeTagIds: ['tag-ski'],
      deletedAt: null,
    });
    expect((await bagsOf(trip.id)).sort((a, b) => a.order - b.order).map((b) => [b.name, b.kind, b.isOnMe])).toEqual([
      ['On me', 'other', true],
      ['Cabin bag', 'cabin', false],
      ['Suitcase', 'hold', false],
    ]);
    // Untagged items, the two system-tag items, and the ski items. Default-off and archived items stay out.
    expect(names(await itemsOf(trip.id))).toEqual(['Boarding pass', 'Passport', 'Ski socks', 'Sunglasses', 'T-shirt', 'Toothbrush']);
    expect(names(await tasksOf(trip.id))).toEqual(['Check in online', 'Check travel insurance', 'Water the plants', 'Wax the skis']);
  });

  it('without flying: two starter bags, and none of the flying items or tasks', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, beachDraft, ids('beach'));
    expect((await bagsOf(trip.id)).sort((a, b) => a.order - b.order).map((b) => [b.name, b.kind, b.isOnMe])).toEqual([
      ['On me', 'other', true],
      ['Bag', 'other', false],
    ]);
    expect(names(await itemsOf(trip.id))).toEqual(['Sunglasses', 'Swimsuit', 'T-shirt', 'Toothbrush']);
    expect(names(await tasksOf(trip.id))).toEqual(['Water the plants']);
  });

  it('starts every item unpacked, untouched, quantity 1, with no bag, snapshotted from its master item', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, skiDraft, ids('ski'));
    const items = await itemsOf(trip.id);
    expect(items.every((i) => !i.packed && !i.toBuy && !i.touched && i.quantity === 1 && i.bagId === null && i.occasionId === null)).toBe(true);
    expect(items.find((i) => i.name === 'Passport')).toMatchObject({ masterItemId: 'item-passport', categoryId: 'cat-docs', keepInCabin: true });
    expect(items.find((i) => i.name === 'Toothbrush')).toMatchObject({ packLast: true });
    expect((await tasksOf(trip.id)).every((t) => !t.done && !t.touched)).toBe(true);
  });

  it('two trips side by side do not share bags or items', async () => {
    const db = await freshDb();
    const ski = await createTrip(db, skiDraft, ids('ski'));
    const beach = await createTrip(db, beachDraft, ids('beach'));
    expect(await db.trips.count()).toBe(2);
    expect(await bagsOf(ski.trip.id)).toHaveLength(3);
    expect(await bagsOf(beach.trip.id)).toHaveLength(2);
    expect((await itemsOf(ski.trip.id)).length).toBe(6);
    expect((await itemsOf(beach.trip.id)).length).toBe(4);
  });

  it('is one transaction: if any write fails, nothing is kept', async () => {
    const db = await freshDb();
    const sameId: RuleContext = { now: NOW, newId: () => 'clash' }; // every record gets the same id
    await expect(createTrip(db, skiDraft, sameId)).rejects.toThrow();
    expect(await db.trips.count()).toBe(0);
    expect(await db.bags.count()).toBe(0);
    expect(await db.tripItems.count()).toBe(0);
    expect(await db.tripTasks.count()).toBe(0);
  });

  it('refuses an end date before the start date, and writes nothing', async () => {
    const db = await freshDb();
    await expect(createTrip(db, { ...skiDraft, startDate: '2027-03-08', endDate: '2027-03-01' }, ids('x'))).rejects.toThrow(/on or after/);
    await expect(createTrip(db, { ...skiDraft, name: ' ' }, ids('x'))).rejects.toThrow(/name/);
    expect(await db.trips.count()).toBe(0);
  });
});

describe('Edit trip: rule 4 applied and saved', () => {
  it('switching flying on adds the flying item and task, and reports it', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, beachDraft, ids('beach'));
    const bagsBefore = await bagsOf(trip.id);
    const { counts, trip: saved } = await editTrip(db, trip.id, { ...beachDraft, flying: true }, ids('edit', LATER));

    expect(counts).toEqual({ addedItems: 1, removedItems: 0, addedTasks: 1, removedTasks: 0 });
    expect(describeTripChange(counts)).toBe('Trip saved. Added 1 item and 1 task. Removed 0 items and 0 tasks.');
    expect(saved).toMatchObject({ flying: true, updatedAt: LATER });
    expect(names(live(await itemsOf(trip.id)))).toContain('Boarding pass');
    expect(names(live(await tasksOf(trip.id)))).toContain('Check in online');
    // Switches do not change bags.
    expect(await bagsOf(trip.id)).toEqual(bagsBefore);
  });

  it('switching Ski off on the ski trip removes the untouched ski items and task', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, skiDraft, ids('ski'));
    const { counts } = await editTrip(db, trip.id, { ...skiDraft, activeTagIds: [] }, ids('edit', LATER));

    // Ski socks and Sunglasses (ski and beach, but beach is not on this trip) go, with the waxing task.
    expect(counts).toEqual({ addedItems: 0, removedItems: 2, addedTasks: 0, removedTasks: 1 });
    expect(names(live(await itemsOf(trip.id)))).toEqual(['Boarding pass', 'Passport', 'T-shirt', 'Toothbrush']);
    expect(names(live(await tasksOf(trip.id)))).toEqual(['Check in online', 'Check travel insurance', 'Water the plants']);
    expect(await db.tripItems.count()).toBe(6); // marked deleted, never erased
  });

  it('keeps touched items when a tag is switched off', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, skiDraft, ids('ski'));
    const socks = (await itemsOf(trip.id)).find((i) => i.name === 'Ski socks')!;
    await db.tripItems.put(updateTripItem(socks, { packed: true }, NOW));
    const { counts } = await editTrip(db, trip.id, { ...skiDraft, activeTagIds: [] }, ids('edit', LATER));
    expect(counts.removedItems).toBe(1); // Sunglasses only
    expect(names(live(await itemsOf(trip.id)))).toContain('Ski socks');
  });

  it('does not bring back an item the user removed, when the tag is switched off and on again', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, skiDraft, ids('ski'));
    const socks = (await itemsOf(trip.id)).find((i) => i.name === 'Ski socks')!;
    await db.tripItems.put({ ...socks, deletedAt: NOW, removedByUser: true });
    await editTrip(db, trip.id, { ...skiDraft, activeTagIds: [] }, ids('off', LATER));
    const { counts } = await editTrip(db, trip.id, skiDraft, ids('on', LATER));
    expect(counts.addedItems).toBe(1); // Sunglasses come back, Ski socks do not
    expect(names(live(await itemsOf(trip.id)))).not.toContain('Ski socks');
  });

  it('changing the dates does not move occasions', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, skiDraft, ids('ski'));
    const occasion: Occasion = { id: 'occ-1', createdAt: NOW, updatedAt: NOW, deletedAt: null, tripId: trip.id, name: 'Dinner', date: '2027-03-03', time: '19:30', note: '' };
    await db.occasions.add(occasion);
    const { counts, trip: saved } = await editTrip(db, trip.id, { ...skiDraft, startDate: '2027-04-10', endDate: '2027-04-17' }, ids('edit', LATER));
    expect(saved).toMatchObject({ startDate: '2027-04-10', endDate: '2027-04-17' });
    expect(counts).toEqual({ addedItems: 0, removedItems: 0, addedTasks: 0, removedTasks: 0 });
    expect(await db.occasions.get('occ-1')).toEqual(occasion);
  });

  it('saves a rename on its own and reports nothing added or removed', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, skiDraft, ids('ski'));
    const { counts } = await editTrip(db, trip.id, { ...skiDraft, name: 'Ski fortnight', destination: 'Switzerland' }, ids('edit', LATER));
    expect(counts).toEqual({ addedItems: 0, removedItems: 0, addedTasks: 0, removedTasks: 0 });
    expect(await db.trips.get(trip.id)).toMatchObject({ name: 'Ski fortnight', destination: 'Switzerland' });
  });

  it('refuses bad dates or a missing trip, and changes nothing', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, skiDraft, ids('ski'));
    await expect(editTrip(db, trip.id, { ...skiDraft, startDate: '2027-05-01', endDate: '2027-04-01' }, ids('e'))).rejects.toThrow(/on or after/);
    await expect(editTrip(db, 'no-such-trip', skiDraft, ids('e'))).rejects.toThrow(/no longer exists/);
    expect(await db.trips.get(trip.id)).toMatchObject({ startDate: '2027-03-01' });
  });
});

describe('Duplicate: written to the database', () => {
  async function packedSkiTrip() {
    const { trip } = await createTrip(db, skiDraft, ids('ski'));
    const items = await itemsOf(trip.id);
    const bags = await bagsOf(trip.id);
    const suitcase = bags.find((b) => b.name === 'Suitcase')!;
    const socks = items.find((i) => i.name === 'Ski socks')!;
    await db.tripItems.put(updateTripItem(socks, { packed: true, quantity: 4, bagId: suitcase.id, toBuy: true, note: 'Wool' }, NOW));
    await db.occasions.add({ id: 'occ-1', createdAt: NOW, updatedAt: NOW, deletedAt: null, tripId: trip.id, name: 'Dinner', date: '2027-03-03', time: null, note: '' });
    const tasks = await tasksOf(trip.id);
    await db.tripTasks.put({ ...tasks[0], done: true, touched: true });
    return trip;
  }

  it('saves a new trip with the new name and dates, and returns it', async () => {
    const db = await freshDb();
    const source = await packedSkiTrip();
    const copy = await duplicateTripInDb(db, source.id, { name: '  Ski week again ', startDate: '2028-03-10', endDate: '2028-03-17' }, ids('dup', LATER));
    expect(copy.id).not.toBe(source.id);
    expect(await db.trips.get(copy.id)).toMatchObject({ name: 'Ski week again', startDate: '2028-03-10', endDate: '2028-03-17', flying: true, crossingBorders: true, activeTagIds: ['tag-ski'] });
  });

  it('copies bags, items, quantities, notes, allocations and tasks, and clears ticks and to-buy', async () => {
    const db = await freshDb();
    const source = await packedSkiTrip();
    const copy = await duplicateTripInDb(db, source.id, { name: 'Copy', startDate: '2028-03-10', endDate: '2028-03-17' }, ids('dup', LATER));
    const bags = await bagsOf(copy.id);
    expect(names(bags)).toEqual(['Cabin bag', 'On me', 'Suitcase']);
    const items = await itemsOf(copy.id);
    expect(items).toHaveLength(6);
    const socks = items.find((i) => i.name === 'Ski socks')!;
    // The socks were placed in the Suitcase, so the copy marks them touched (rule 8). Lines with no bag are untouched.
    expect(socks).toMatchObject({ quantity: 4, note: 'Wool', packed: false, toBuy: false, touched: true, bagId: bags.find((b) => b.name === 'Suitcase')!.id });
    expect(items.every((i) => !i.packed && !i.toBuy)).toBe(true);
    expect(items.every((i) => i.touched === (i.bagId !== null))).toBe(true);
    const tasks = await tasksOf(copy.id);
    expect(tasks).toHaveLength(4);
    expect(tasks.every((t) => !t.done && !t.touched)).toBe(true);
  });

  it('rule 8: switching a tag off on the copy keeps an item that was placed in a bag, and removes the untouched ones', async () => {
    const db = await freshDb();
    const source = await packedSkiTrip(); // Ski socks are in the Suitcase. Sunglasses are not in a bag.
    const copy = await duplicateTripInDb(db, source.id, { name: 'Copy', startDate: '2028-03-10', endDate: '2028-03-17' }, ids('dup', LATER));
    const liveNames = async () => (await itemsOf(copy.id)).filter((i) => i.deletedAt === null).map((i) => i.name);
    expect(await liveNames()).toEqual(expect.arrayContaining(['Ski socks', 'Sunglasses']));

    await editTrip(db, copy.id, { ...skiDraft, name: 'Copy', startDate: '2028-03-10', endDate: '2028-03-17', activeTagIds: [] }, ids('off', LATER));

    const after = await liveNames();
    expect(after).toContain('Ski socks'); // bagged, so touched: it stays
    expect(after).not.toContain('Sunglasses'); // loose and untouched: it goes
  });

  it('moves occasion dates by the same number of days as the start date', async () => {
    const db = await freshDb();
    const source = await packedSkiTrip();
    const copy = await duplicateTripInDb(db, source.id, { name: 'Copy', startDate: '2028-03-10', endDate: '2028-03-17' }, ids('dup', LATER));
    // Start moves from 2027-03-01 to 2028-03-10: 375 days. 2027-03-03 + 375 days = 2028-03-12.
    const occasions = await db.occasions.where('tripId').equals(copy.id).toArray();
    expect(occasions.map((o) => [o.name, o.date])).toEqual([['Dinner', '2028-03-12']]);
  });

  it('leaves the source trip exactly as it was', async () => {
    const db = await freshDb();
    const source = await packedSkiTrip();
    const before = { items: await itemsOf(source.id), bags: await bagsOf(source.id), tasks: await tasksOf(source.id), occasions: await db.occasions.toArray() };
    await duplicateTripInDb(db, source.id, { name: 'Copy', startDate: '2028-03-10', endDate: '2028-03-17' }, ids('dup', LATER));
    expect(await itemsOf(source.id)).toEqual(before.items);
    expect(await bagsOf(source.id)).toEqual(before.bags);
    expect(await tasksOf(source.id)).toEqual(before.tasks);
    expect((await db.occasions.toArray()).filter((o) => o.tripId === source.id)).toEqual(before.occasions);
  });

  it('leaves out items whose master item has since been archived', async () => {
    const db = await freshDb();
    const source = await packedSkiTrip();
    const tshirt = (await db.masterItems.get('item-tshirt'))!;
    await db.masterItems.put({ ...tshirt, archived: true });
    const copy = await duplicateTripInDb(db, source.id, { name: 'Copy', startDate: '2028-03-10', endDate: '2028-03-17' }, ids('dup', LATER));
    expect(names(await itemsOf(copy.id))).not.toContain('T-shirt');
    expect(await itemsOf(copy.id)).toHaveLength(5);
    expect(names(await itemsOf(source.id))).toContain('T-shirt'); // still on the original
  });

  it('is one transaction: if any write fails, no new trip is kept', async () => {
    const db = await freshDb();
    const source = await packedSkiTrip();
    const tripsBefore = await db.trips.count();
    await expect(
      duplicateTripInDb(db, source.id, { name: 'Copy', startDate: '2028-03-10', endDate: '2028-03-17' }, { now: LATER, newId: () => 'clash' }),
    ).rejects.toThrow();
    expect(await db.trips.count()).toBe(tripsBefore);
    expect(await db.bags.count()).toBe(3);
  });

  it('asks for a name and sensible dates', async () => {
    const db = await freshDb();
    const source = await packedSkiTrip();
    await expect(duplicateTripInDb(db, source.id, { name: ' ', startDate: '2028-03-10', endDate: '2028-03-17' }, ids('d'))).rejects.toThrow(/name/);
    await expect(duplicateTripInDb(db, source.id, { name: 'Copy', startDate: '2028-03-17', endDate: '2028-03-10' }, ids('d'))).rejects.toThrow(/on or after/);
    expect(await db.trips.count()).toBe(1);
  });
});

describe('Delete trip: every related record is marked, nothing is erased', () => {
  it('marks the trip and all its bags, items, occasions and tasks, and leaves other trips alone', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, skiDraft, ids('ski'));
    const other = await createTrip(db, beachDraft, ids('beach'));
    await db.occasions.add({ id: 'occ-1', createdAt: NOW, updatedAt: NOW, deletedAt: null, tripId: trip.id, name: 'Dinner', date: '2027-03-03', time: null, note: '' });
    const removed: TripItem = { ...(await itemsOf(trip.id))[0], deletedAt: '2027-02-01T00:00:00.000Z', removedByUser: true };
    await db.tripItems.put(removed);
    const countsBefore = [await db.trips.count(), await db.bags.count(), await db.tripItems.count(), await db.occasions.count(), await db.tripTasks.count()];

    await deleteTripInDb(db, trip.id, LATER);

    const related = [await db.trips.get(trip.id), ...(await bagsOf(trip.id)), ...(await itemsOf(trip.id)), ...(await db.occasions.where('tripId').equals(trip.id).toArray()), ...(await tasksOf(trip.id))];
    expect(related).toHaveLength(1 + 3 + 6 + 1 + 4);
    expect(related.every((r) => r!.deletedAt !== null)).toBe(true);
    // A record deleted earlier keeps its original time.
    expect((await db.tripItems.get(removed.id))?.deletedAt).toBe('2027-02-01T00:00:00.000Z');
    // Everything else on the trip was marked at the time of deletion.
    expect((await db.trips.get(trip.id))?.deletedAt).toBe(LATER);
    expect((await bagsOf(trip.id)).every((b) => b.deletedAt === LATER)).toBe(true);
    // Nothing erased.
    expect([await db.trips.count(), await db.bags.count(), await db.tripItems.count(), await db.occasions.count(), await db.tripTasks.count()]).toEqual(countsBefore);
    // The other trip is untouched.
    expect((await db.trips.get(other.trip.id))?.deletedAt).toBeNull();
    expect(live(await bagsOf(other.trip.id))).toHaveLength(2);
    expect(live(await itemsOf(other.trip.id))).toHaveLength(4);
    expect(live(await tasksOf(other.trip.id))).toHaveLength(1);
  });

  it('removes the trip from the Trips lists', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, skiDraft, ids('ski'));
    await createTrip(db, beachDraft, ids('beach'));
    expect(splitTrips(await db.trips.toArray(), '2027-01-01').upcoming).toHaveLength(2);
    await deleteTripInDb(db, trip.id, LATER);
    const lists = splitTrips(await db.trips.toArray(), '2027-01-01');
    expect(lists.upcoming.map((t) => t.name)).toEqual(['Beach week']);
    expect(lists.past).toEqual([]);
  });

  it('cannot delete a trip twice, or one that does not exist', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, skiDraft, ids('ski'));
    await deleteTripInDb(db, trip.id, LATER);
    await expect(deleteTripInDb(db, trip.id, LATER)).rejects.toThrow(/no longer exists/);
    await expect(deleteTripInDb(db, 'nope', LATER)).rejects.toThrow(/no longer exists/);
  });

  it('is one transaction: if the last write fails, nothing is marked deleted', async () => {
    const db = await freshDb();
    const { trip } = await createTrip(db, skiDraft, ids('ski'));
    // The trip, bags, items and occasions are written before the tasks. Fail the tasks write.
    vi.spyOn(db.tripTasks, 'bulkPut').mockRejectedValue(new Error('disk full'));
    await expect(deleteTripInDb(db, trip.id, LATER)).rejects.toThrow('disk full');
    vi.restoreAllMocks();
    expect((await db.trips.get(trip.id))?.deletedAt).toBeNull();
    const rows = [...(await bagsOf(trip.id)), ...(await itemsOf(trip.id)), ...(await tasksOf(trip.id))];
    expect(rows).toHaveLength(3 + 6 + 4);
    expect(rows.every((r) => r.deletedAt === null)).toBe(true);
  });
});
