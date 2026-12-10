// Rule 19 (SPEC.md): restoring removed lines and tasks, through the real stores on
// a database, the way the Add to trip screen and the Add task sheet use them.
//
// Item, tag and category names are the ones the project owner asked for in
// examples (see src/test/packingFixture.ts). The Beach week trip has the Beach tag,
// so Swim shorts and Power bank are on it and Ski goggles are not, which lets a
// one-off line called Ski goggles stand apart from the masterfile item.
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { replaceAllData } from '../backup/importBackup';
import { BaggageControlDB } from '../db/db';
import type { Trip, TripItem, TripTask } from '../db/types';
import { addToTripView } from '../rules/addToTrip';
import type { RuleContext } from '../rules/context';
import { isLive } from '../rules/context';
import { addTaskView } from '../rules/tripTasks';
import { isStorageFull, saveFailureMessage } from '../storage/errors';
import { LATER, NOW } from '../test/fixture';
import { packingRecords } from '../test/packingFixture';
import { moveLinesToBagInDb, removeCategoryInDb, removeLinesInDb, undoBulk } from './bulkStore';
import { emptyTripDraft, type TripDraft } from './draft';
import { addItemsToTrip, removeItemFromTrip, saveItemDetails, setItemPacked } from './itemStore';
import { addOccasion, addOccasionItem, deleteOccasion } from './occasionStore';
import { createTrip, editTrip } from './store';
import { addTasksToTrip, removeTaskFromTrip, renameTask, setTaskDone } from './taskStore';

let n = 0;
let db: BaggageControlDB;
async function freshDb() {
  db = new BaggageControlDB(`restore-store-test-${++n}`);
  await replaceAllData(db, packingRecords());
  return db;
}
afterEach(async () => {
  vi.restoreAllMocks();
  await db?.delete();
});

/** When things are removed, and when they are restored: later than everything done to set the trip up. */
const REMOVED = '2027-03-05T12:00:00.000Z';
const RESTORED = '2027-03-06T08:00:00.000Z';

/** Predictable, unique ids across a whole test: <prefix>-1, <prefix>-2, ... */
function ids(prefix: string, now: string = NOW): RuleContext {
  let i = 0;
  return { now, newId: () => `${prefix}-${++i}` };
}
let ctxMade = 0;
const fresh = (now: string = LATER) => ids(`c${++ctxMade}`, now);

const beachWeek: TripDraft = { ...emptyTripDraft('2027-03-01'), name: 'Beach week', activeTagIds: ['tag-beach'] };
let tripsMade = 0;
async function tripWith(draft: TripDraft = beachWeek): Promise<Trip> {
  return (await createTrip(db, draft, ids(`trip${++tripsMade}`))).trip;
}

const linesOf = (tripId: string) => db.tripItems.where('tripId').equals(tripId).toArray();
const liveNames = async (tripId: string) => (await linesOf(tripId)).filter(isLive).map((i) => i.name).sort();
const set = (...list: string[]) => new Set(list);

/** What Add to trip would show for the trip right now. */
async function viewOf(tripId: string, query = '') {
  const [categories, masterItems, tripItems, occasions] = await Promise.all([
    db.categories.toArray(),
    db.masterItems.toArray(),
    linesOf(tripId),
    db.occasions.where('tripId').equals(tripId).toArray(),
  ]);
  return addToTripView(categories.filter(isLive), masterItems, tripItems, occasions, query);
}

/** A one-off Ski goggles line in Peptides and injection kit, given a quantity, note, bag, to-buy flag and a tick. */
async function oneOffGoggles(trip: Trip): Promise<TripItem> {
  await addItemsToTrip(db, trip.id, { masterIds: [], oneOffs: [{ name: 'Ski goggles', categoryId: 'cat-peptides' }] }, fresh());
  const line = (await linesOf(trip.id)).find((i) => i.masterItemId === null && i.occasionId === null)!;
  const bag = (await db.bags.where('tripId').equals(trip.id).toArray()).find((b) => b.name === 'Bag')!;
  await saveItemDetails(db, line.id, { quantity: 3, bagId: bag.id, toBuy: true, note: 'Mirror lens' }, LATER);
  await setItemPacked(db, line.id, true, LATER);
  return (await db.tripItems.get(line.id))!;
}

/** A Wedding occasion with a Swim shorts item described Navy, given a quantity, note and a tick. */
async function weddingShorts(trip: Trip) {
  const wedding = await addOccasion(db, trip.id, { name: 'Wedding', date: '2027-03-03', time: '', note: '' }, fresh());
  const added = await addOccasionItem(db, wedding.id, { kind: 'master', masterItemId: 'item-swim-shorts', description: 'Navy' }, fresh());
  await saveItemDetails(db, added.id, { quantity: 2, bagId: null, toBuy: false, note: 'Linen', description: 'Navy blue' }, LATER);
  await setItemPacked(db, added.id, true, LATER);
  return { wedding, item: (await db.tripItems.get(added.id))! };
}

describe('restoring a removed one-off line', () => {
  it('brings back the same record, with deletedAt, removedByUser and the tick cleared and everything else kept', async () => {
    await freshDb();
    const trip = await tripWith();
    const before = await oneOffGoggles(trip);
    expect(before).toMatchObject({ quantity: 3, note: 'Mirror lens', toBuy: true, packed: true, touched: true });

    await removeItemFromTrip(db, before.id, REMOVED);
    expect(await db.tripItems.get(before.id)).toMatchObject({ deletedAt: REMOVED, removedByUser: true });
    const rows = await db.tripItems.count();

    const counts = await addItemsToTrip(db, trip.id, { masterIds: [], lineIds: [before.id] }, ids('restore', RESTORED));
    expect(counts).toEqual({ added: 0, revived: 1, oneOffs: 0 });
    expect(await db.tripItems.count()).toBe(rows); // the same record, not a new one
    expect(await db.tripItems.get(before.id)).toEqual({ ...before, packed: false, updatedAt: RESTORED });
    expect(await db.tripItems.get(before.id)).toMatchObject({ deletedAt: null, removedByUser: false, touched: true, quantity: 3, note: 'Mirror lens', toBuy: true });
  });

  it('is on the trip again, in the counts, and no longer offered', async () => {
    await freshDb();
    const trip = await tripWith();
    const goggles = await oneOffGoggles(trip);
    await removeItemFromTrip(db, goggles.id, REMOVED);
    expect(await liveNames(trip.id)).not.toContain('Ski goggles');
    expect((await viewOf(trip.id)).removed.map((e) => e.id)).toContain(goggles.id);

    await addItemsToTrip(db, trip.id, { masterIds: [], lineIds: [goggles.id] }, ids('restore', RESTORED));
    expect(await liveNames(trip.id)).toContain('Ski goggles');
    expect((await viewOf(trip.id)).removed.map((e) => e.id)).not.toContain(goggles.id);
  });
});

describe('restoring a removed occasion item', () => {
  it('brings back the same record, keeping its occasion, description, quantity and note', async () => {
    await freshDb();
    const trip = await tripWith();
    const { wedding, item: before } = await weddingShorts(trip);
    expect(before).toMatchObject({ occasionId: wedding.id, occasionDescription: 'Navy blue', quantity: 2, note: 'Linen', packed: true });

    await removeItemFromTrip(db, before.id, REMOVED);
    const rows = await db.tripItems.count();
    expect((await viewOf(trip.id)).removed.map((e) => [e.kind, e.id])).toContainEqual(['occasion', before.id]);

    const counts = await addItemsToTrip(db, trip.id, { masterIds: [], lineIds: [before.id] }, ids('restore', RESTORED));
    expect(counts).toEqual({ added: 0, revived: 1, oneOffs: 0 });
    expect(await db.tripItems.count()).toBe(rows);
    expect(await db.tripItems.get(before.id)).toEqual({ ...before, packed: false, updatedAt: RESTORED });
    expect(await db.tripItems.get(before.id)).toMatchObject({
      deletedAt: null,
      removedByUser: false,
      touched: true,
      occasionId: wedding.id,
      occasionDescription: 'Navy blue',
      quantity: 2,
      note: 'Linen',
    });
  });

  it('does not bring back or touch the generic line for the same master item', async () => {
    await freshDb();
    const trip = await tripWith();
    const { item } = await weddingShorts(trip);
    const generic = (await linesOf(trip.id)).find((i) => i.name === 'Swim shorts' && i.occasionId === null)!;
    await removeItemFromTrip(db, item.id, REMOVED);
    await addItemsToTrip(db, trip.id, { masterIds: [], lineIds: [item.id] }, ids('restore', RESTORED));
    expect(await db.tripItems.get(generic.id)).toEqual(generic);
  });
});

describe('occasion items deleted along with their occasion are never offered', () => {
  it('is not in the Removed earlier list, and asking for it by id restores nothing', async () => {
    await freshDb();
    const trip = await tripWith();
    const { wedding, item } = await weddingShorts(trip);
    await deleteOccasion(db, wedding.id, REMOVED);
    const gone = (await db.tripItems.get(item.id))!;
    expect(gone).toMatchObject({ deletedAt: REMOVED, removedByUser: false });

    const view = await viewOf(trip.id);
    expect(view.removed.map((e) => e.id)).not.toContain(item.id);
    expect(view.removedTotal).toBe(0);

    const counts = await addItemsToTrip(db, trip.id, { masterIds: [], lineIds: [item.id] }, ids('restore', RESTORED));
    expect(counts).toEqual({ added: 0, revived: 0, oneOffs: 0 });
    expect(await db.tripItems.get(item.id)).toEqual(gone); // untouched
  });

  it('an item the user removed earlier is offered while its occasion exists, and not once the occasion is deleted', async () => {
    await freshDb();
    const trip = await tripWith();
    const { wedding, item } = await weddingShorts(trip);
    await removeItemFromTrip(db, item.id, REMOVED);
    expect((await viewOf(trip.id)).removed.map((e) => e.id)).toContain(item.id);

    await deleteOccasion(db, wedding.id, RESTORED);
    // Rule 16: it was already removed, so it keeps its original deletedAt.
    expect(await db.tripItems.get(item.id)).toMatchObject({ deletedAt: REMOVED, removedByUser: true });
    expect((await viewOf(trip.id)).removed.map((e) => e.id)).not.toContain(item.id);
    const counts = await addItemsToTrip(db, trip.id, { masterIds: [], lineIds: [item.id] }, ids('restore', RESTORED));
    expect(counts.revived).toBe(0);
    expect((await db.tripItems.get(item.id))!.deletedAt).toBe(REMOVED);
  });

  it('another occasion’s removed item is still offered when one occasion is deleted', async () => {
    await freshDb();
    const trip = await tripWith();
    const wedding = await addOccasion(db, trip.id, { name: 'Wedding', date: '2027-03-03', time: '', note: '' }, fresh());
    const dinner = await addOccasion(db, trip.id, { name: 'Dinner', date: '2027-03-04', time: '', note: '' }, fresh());
    const atWedding = await addOccasionItem(db, wedding.id, { kind: 'master', masterItemId: 'item-swim-shorts', description: 'Navy' }, fresh());
    const atDinner = await addOccasionItem(db, dinner.id, { kind: 'one-off', name: 'Ski goggles', categoryId: 'cat-peptides', description: 'Mirror lens' }, fresh());
    await removeItemFromTrip(db, atWedding.id, REMOVED);
    await removeItemFromTrip(db, atDinner.id, REMOVED);
    await deleteOccasion(db, wedding.id, RESTORED);
    expect((await viewOf(trip.id)).removed.map((e) => e.id)).toEqual([atDinner.id]);
  });
});

describe('restored lines are marked touched, and restored tasks marked added by hand', () => {
  it('a restored line is touched, so turning its tag off never removes it (rules 3 and 4)', async () => {
    await freshDb();
    const trip = await tripWith();
    const shorts = (await linesOf(trip.id)).find((i) => i.name === 'Swim shorts')!;
    expect(shorts.touched).toBe(false); // auto-filled and never touched
    await removeItemFromTrip(db, shorts.id, REMOVED);
    await addItemsToTrip(db, trip.id, { masterIds: ['item-swim-shorts'], lineIds: [] }, ids('restore', RESTORED));
    expect(await db.tripItems.get(shorts.id)).toMatchObject({ touched: true, deletedAt: null, removedByUser: false, packed: false });

    const { counts } = await editTrip(db, trip.id, { ...beachWeek, activeTagIds: [] }, fresh());
    expect(counts.removedItems).toBe(0);
    expect((await db.tripItems.get(shorts.id))!.deletedAt).toBeNull();
  });

  it('a restored one-off line and occasion item are touched', async () => {
    await freshDb();
    const trip = await tripWith();
    const goggles = await oneOffGoggles(trip);
    const { item } = await weddingShorts(trip);
    await removeLinesInDb(db, trip.id, set(goggles.id, item.id), REMOVED);
    await addItemsToTrip(db, trip.id, { masterIds: [], lineIds: [goggles.id, item.id] }, ids('restore', RESTORED));
    expect((await db.tripItems.get(goggles.id))!.touched).toBe(true);
    expect((await db.tripItems.get(item.id))!.touched).toBe(true);
  });

  it('a restored one-off task comes back as the same task, added by hand and touched, with its name and order', async () => {
    await freshDb();
    const trip = await tripWith();
    await addTasksToTrip(db, trip.id, { templateIds: [], oneOffs: ['Print the tickets'] }, fresh());
    const added = (await db.tripTasks.where('tripId').equals(trip.id).toArray())[0];
    await renameTask(db, added.id, 'Print the tickets twice', LATER);
    await setTaskDone(db, added.id, true, LATER);
    const before = (await db.tripTasks.get(added.id))!;
    expect(before).toMatchObject({ name: 'Print the tickets twice', done: true, templateId: null });

    await removeTaskFromTrip(db, added.id, REMOVED);
    const rows = await db.tripTasks.count();
    const view = addTaskView(await db.taskTemplates.toArray(), await db.tripTasks.where('tripId').equals(trip.id).toArray());
    expect(view.removed.map((e) => [e.kind, e.id, e.name])).toEqual([['one-off', added.id, 'Print the tickets twice']]);

    const counts = await addTasksToTrip(db, trip.id, { templateIds: [], taskIds: [added.id] }, ids('restore', RESTORED));
    expect(counts).toEqual({ added: 0, revived: 1, oneOffs: 0 });
    expect(await db.tripTasks.count()).toBe(rows);
    expect(await db.tripTasks.get(added.id)).toEqual({
      ...before,
      deletedAt: null,
      removedByUser: false,
      done: false,
      touched: true,
      addedByHand: true,
      updatedAt: RESTORED,
    });
  });

  it('a restored task that rule 4 had left untouched and not added by hand is now both', async () => {
    // A library task, auto-filled (so untouched, addedByHand false), then removed by the user and restored.
    const database = await freshDb();
    await database.taskTemplates.add({
      id: 'task-print',
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
      name: 'Print the tickets',
      tagIds: [],
      order: 1,
      archived: false,
    });
    const trip = await tripWith();
    const made = (await db.tripTasks.where('tripId').equals(trip.id).toArray())[0];
    expect(made).toMatchObject({ templateId: 'task-print', touched: false, addedByHand: false });
    await removeTaskFromTrip(db, made.id, REMOVED);
    await addTasksToTrip(db, trip.id, { templateIds: ['task-print'] }, ids('restore', RESTORED));
    expect(await db.tripTasks.get(made.id)).toMatchObject({ touched: true, addedByHand: true, done: false, deletedAt: null, removedByUser: false });
  });
});

describe('lines removed in bulk can come back after the Undo message has gone', () => {
  /** Two one-off lines and an occasion item, in Peptides and injection kit and Clothes. */
  async function tripWithOneOffs() {
    const trip = await tripWith();
    await addItemsToTrip(
      db,
      trip.id,
      {
        masterIds: [],
        oneOffs: [
          { name: 'Ski goggles', categoryId: 'cat-peptides' },
          { name: 'Passport', categoryId: 'cat-docs' },
        ],
      },
      fresh(),
    );
    const lines = await linesOf(trip.id);
    return {
      trip,
      goggles: lines.find((i) => i.name === 'Ski goggles' && i.masterItemId === null)!,
      passport: lines.find((i) => i.name === 'Passport')!,
    };
  }

  it('select mode Remove: one-off lines and an occasion item are offered, then restored as they were', async () => {
    await freshDb();
    const { trip, goggles, passport } = await tripWithOneOffs();
    const { item } = await weddingShorts(trip);
    const beforeAll = new Map((await linesOf(trip.id)).map((i) => [i.id, i]));

    const outcome = await removeLinesInDb(db, trip.id, set(goggles.id, passport.id, item.id), REMOVED);
    expect(outcome.changed).toBe(3);
    // The Undo message has gone: undoBulk is never called, and outcome.before is simply dropped.
    expect((await viewOf(trip.id)).removed.map((e) => e.id).sort()).toEqual([goggles.id, item.id, passport.id].sort());

    await addItemsToTrip(db, trip.id, { masterIds: [], lineIds: [goggles.id, passport.id, item.id] }, ids('restore', RESTORED));
    for (const id of [goggles.id, passport.id, item.id]) {
      expect(await db.tripItems.get(id)).toEqual({ ...beforeAll.get(id)!, packed: false, touched: true, updatedAt: RESTORED });
    }
    expect((await viewOf(trip.id)).removed).toEqual([]);
  });

  it('removing a whole category group takes its one-off lines too, and they come back; an occasion item stays put', async () => {
    await freshDb();
    const { trip, goggles } = await tripWithOneOffs();
    const wedding = await addOccasion(db, trip.id, { name: 'Wedding', date: '2027-03-03', time: '', note: '' }, fresh());
    const inKit = await addOccasionItem(db, wedding.id, { kind: 'one-off', name: 'Power bank', categoryId: 'cat-peptides', description: 'White' }, fresh());

    const outcome = await removeCategoryInDb(db, trip.id, 'cat-peptides', REMOVED);
    expect(outcome.leftInPlace).toBe(1);
    expect((await db.tripItems.get(inKit.id))!.deletedAt).toBeNull(); // left in place
    expect((await db.tripItems.get(goggles.id))!).toMatchObject({ deletedAt: REMOVED, removedByUser: true });

    expect((await viewOf(trip.id)).removed.map((e) => e.id)).toContain(goggles.id);
    await addItemsToTrip(db, trip.id, { masterIds: [], lineIds: [goggles.id] }, ids('restore', RESTORED));
    expect((await db.tripItems.get(goggles.id))!.deletedAt).toBeNull();
  });

  it('Undo still works as before, and puts the lines back exactly, and nothing is then offered', async () => {
    await freshDb();
    const { trip, goggles } = await tripWithOneOffs();
    const outcome = await removeLinesInDb(db, trip.id, set(goggles.id), REMOVED);
    await undoBulk(db, outcome.before);
    expect(await db.tripItems.get(goggles.id)).toEqual(goggles);
    expect((await viewOf(trip.id)).removed).toEqual([]);
  });

  it('a bulk move to a bag does not make anything offered', async () => {
    await freshDb();
    const { trip, goggles } = await tripWithOneOffs();
    const bag = (await db.bags.where('tripId').equals(trip.id).toArray()).find((b) => b.name === 'Bag')!;
    await moveLinesToBagInDb(db, trip.id, set(goggles.id), bag.id, REMOVED);
    expect((await viewOf(trip.id)).removedTotal).toBe(0);
  });
});

describe('a failed restore leaves the data unchanged', () => {
  it('adding, restoring a line and making a one-off in one go writes nothing when the save fails', async () => {
    await freshDb();
    const trip = await tripWith();
    const goggles = await oneOffGoggles(trip);
    await removeItemFromTrip(db, goggles.id, REMOVED);
    const snapshot = (await linesOf(trip.id)).sort((a, b) => a.id.localeCompare(b.id));

    vi.spyOn(db.tripItems, 'bulkPut').mockRejectedValue(new Dexie.QuotaExceededError('The quota has been exceeded.'));
    const attempt = addItemsToTrip(
      db,
      trip.id,
      { masterIds: [], lineIds: [goggles.id], oneOffs: [{ name: 'Passport', categoryId: 'cat-docs' }] },
      ids('restore', RESTORED),
    );
    const error = await attempt.catch((e: unknown) => e);
    expect(isStorageFull(error)).toBe(true);
    expect(saveFailureMessage(error)).toMatch(/storage is full/);
    expect(saveFailureMessage(error)).toMatch(/Export a backup/);
    vi.restoreAllMocks();

    // The one-off Passport that was written first was rolled back with it.
    expect((await linesOf(trip.id)).sort((a, b) => a.id.localeCompare(b.id))).toEqual(snapshot);
  });

  it('restoring a task writes nothing when the save fails', async () => {
    await freshDb();
    const trip = await tripWith();
    await addTasksToTrip(db, trip.id, { templateIds: [], oneOffs: ['Print the tickets'] }, fresh());
    const task = (await db.tripTasks.toArray())[0];
    await removeTaskFromTrip(db, task.id, REMOVED);
    const snapshot: TripTask[] = await db.tripTasks.toArray();

    vi.spyOn(db.tripTasks, 'bulkPut').mockRejectedValue(new Dexie.QuotaExceededError('The quota has been exceeded.'));
    const error = await addTasksToTrip(db, trip.id, { templateIds: [], taskIds: [task.id], oneOffs: ['Book the taxi'] }, ids('restore', RESTORED)).catch(
      (e: unknown) => e,
    );
    expect(saveFailureMessage(error)).toMatch(/storage is full/);
    vi.restoreAllMocks();
    expect(await db.tripTasks.toArray()).toEqual(snapshot);
  });
});
