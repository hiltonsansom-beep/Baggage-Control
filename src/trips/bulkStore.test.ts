import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { replaceAllData } from '../backup/importBackup';
import { BaggageControlDB } from '../db/db';
import type { Trip, TripItem } from '../db/types';
import { addableMasterItems } from '../rules/addToTrip';
import type { RuleContext } from '../rules/context';
import { packedCount } from '../rules/progress';
import { LATER, NOW } from '../test/fixture';
import { packingRecords } from '../test/packingFixture';
import { moveLinesToBagInDb, removeCategoryInDb, removeLinesInDb, undoBulk } from './bulkStore';
import { emptyTripDraft, type TripDraft } from './draft';
import { addItemsToTrip, saveItemDetails, setItemPacked } from './itemStore';
import { addOccasion, addOccasionItem } from './occasionStore';
import { createTrip, editTrip } from './store';

let n = 0;
let db: BaggageControlDB;
async function freshDb() {
  db = new BaggageControlDB(`bulk-store-test-${++n}`);
  await replaceAllData(db, packingRecords());
  return db;
}
afterEach(async () => {
  await db?.delete();
});

/** The time a bulk action happens at: later than everything done to set the trip up, so updatedAt visibly changes. */
const ACTION = '2027-03-05T12:00:00.000Z';

/** Predictable, unique ids across a whole test: <prefix>-1, <prefix>-2, ... */
function ids(prefix: string, now: string = NOW): RuleContext {
  let i = 0;
  return { now, newId: () => `${prefix}-${++i}` };
}
let tripsMade = 0;
let ctxMade = 0;
const fresh = (now: string = LATER) => ids(`c${++ctxMade}`, now);

// All four items: Power bank has no tags, Ski goggles the Ski tag, Swim shorts the Beach tag, Passport Crossing borders.
const everything: TripDraft = {
  ...emptyTripDraft('2027-03-01'),
  name: 'Ski and beach week',
  flying: true,
  crossingBorders: true,
  activeTagIds: ['tag-ski', 'tag-beach'],
};
const beachOnly: TripDraft = { ...emptyTripDraft('2027-03-01'), name: 'Beach week', activeTagIds: ['tag-beach'] };

async function tripWith(draft: TripDraft): Promise<Trip> {
  return (await createTrip(db, draft, ids(`trip${++tripsMade}`))).trip;
}
const sortById = (list: TripItem[]) => [...list].sort((a, b) => a.id.localeCompare(b.id));
const itemsOf = async (tripId: string) => sortById(await db.tripItems.where('tripId').equals(tripId).toArray());
const liveOf = async (tripId: string) => (await itemsOf(tripId)).filter((i) => i.deletedAt === null);
const liveNames = async (tripId: string) => (await liveOf(tripId)).map((i) => i.name).sort();
/** The generic line for an item. An occasion item with the same name is not it. */
const generic = async (tripId: string, name: string) => (await itemsOf(tripId)).find((i) => i.name === name && i.occasionId === null)!;
const bagNamed = async (tripId: string, name: string) => (await db.bags.where('tripId').equals(tripId).toArray()).find((b) => b.name === name)!;
const set = (...list: string[]) => new Set(list);

/**
 * A trip in a varied state, so Undo has real fields to restore:
 * - Power bank: ticked (so touched), no bag
 * - Ski goggles: untouched, no bag, pack last
 * - Swim shorts: quantity 2, a note, to buy, in the Suitcase
 * - Passport: in the Cabin bag
 * - a Power bank occasion item for a wedding, described "Black"
 */
async function variedTrip() {
  const trip = await tripWith(everything);
  const cabin = await bagNamed(trip.id, 'Cabin bag');
  const suitcase = await bagNamed(trip.id, 'Suitcase');
  await setItemPacked(db, (await generic(trip.id, 'Power bank')).id, true, LATER);
  await saveItemDetails(db, (await generic(trip.id, 'Swim shorts')).id, { quantity: 2, bagId: suitcase.id, toBuy: true, note: 'Navy' }, LATER);
  await saveItemDetails(db, (await generic(trip.id, 'Passport')).id, { quantity: 1, bagId: cabin.id, toBuy: false, note: '' }, LATER);
  const occasion = await addOccasion(db, trip.id, { name: 'Wedding', date: '2027-03-03', time: '', note: '' }, fresh());
  const occasionItem = await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-power-bank', description: 'Black' }, fresh());
  return { trip, cabin, suitcase, occasionItem };
}

describe('select mode: the lines asked for, on this trip', () => {
  it('removes only the lines it is given, and never a line on another trip', async () => {
    await freshDb();
    const here = await tripWith(beachOnly);
    const elsewhere = await tripWith(beachOnly);
    const swimHere = await generic(here.id, 'Swim shorts');
    const swimElsewhere = await generic(elsewhere.id, 'Swim shorts');

    const outcome = await removeLinesInDb(db, here.id, set(swimHere.id, swimElsewhere.id), ACTION);
    expect(outcome.changed).toBe(1);
    expect(await liveNames(here.id)).toEqual(['Power bank']);
    expect(await liveNames(elsewhere.id)).toEqual(['Power bank', 'Swim shorts']);
  });

  it('leaves a line that was already removed exactly as it was', async () => {
    await freshDb();
    const trip = await tripWith(beachOnly);
    const swim = await generic(trip.id, 'Swim shorts');
    await removeLinesInDb(db, trip.id, set(swim.id), LATER);

    const again = await removeLinesInDb(db, trip.id, set(swim.id), ACTION);
    expect(again).toEqual({ changed: 0, before: [] });
    expect(await db.tripItems.get(swim.id)).toMatchObject({ deletedAt: LATER, updatedAt: LATER });
  });
});

describe('Remove (rule 5)', () => {
  it('sets deletedAt and removedByUser, and keeps quantity, note, bag, tick and touched', async () => {
    await freshDb();
    const { trip, suitcase } = await variedTrip();
    const swim = await generic(trip.id, 'Swim shorts');
    const powerBank = await generic(trip.id, 'Power bank');

    const outcome = await removeLinesInDb(db, trip.id, set(swim.id, powerBank.id), ACTION);
    expect(outcome.changed).toBe(2);
    expect(await db.tripItems.get(swim.id)).toEqual({ ...swim, deletedAt: ACTION, removedByUser: true, updatedAt: ACTION });
    expect(await db.tripItems.get(swim.id)).toMatchObject({ quantity: 2, note: 'Navy', bagId: suitcase.id, toBuy: true, touched: true });
    expect(await db.tripItems.get(powerBank.id)).toMatchObject({ packed: true, touched: true, deletedAt: ACTION, removedByUser: true });
    expect(await liveNames(trip.id)).toEqual(['Passport', 'Power bank', 'Ski goggles']); // the occasion Power bank is still there
  });

  it('takes the removed lines out of the counts (rule 9), and they stay out of the live list', async () => {
    await freshDb();
    const { trip } = await variedTrip();
    expect(packedCount(await liveOf(trip.id))).toEqual({ packed: 1, total: 5 });
    const powerBank = await generic(trip.id, 'Power bank');
    const goggles = await generic(trip.id, 'Ski goggles');
    await removeLinesInDb(db, trip.id, set(powerBank.id, goggles.id), ACTION);
    expect(packedCount(await liveOf(trip.id))).toEqual({ packed: 0, total: 3 });
  });
});

describe('Move to bag (rule 3)', () => {
  it('moves each line to the bag and marks it touched', async () => {
    await freshDb();
    const trip = await tripWith(everything);
    const cabin = await bagNamed(trip.id, 'Cabin bag');
    const goggles = await generic(trip.id, 'Ski goggles');
    const swim = await generic(trip.id, 'Swim shorts');
    expect([goggles.touched, swim.touched]).toEqual([false, false]);

    const outcome = await moveLinesToBagInDb(db, trip.id, set(goggles.id, swim.id), cabin.id, ACTION);
    expect(outcome.changed).toBe(2);
    for (const id of [goggles.id, swim.id]) {
      expect(await db.tripItems.get(id)).toMatchObject({ bagId: cabin.id, touched: true, updatedAt: ACTION, deletedAt: null });
    }
    // A line that was not selected is left alone.
    expect(await generic(trip.id, 'Passport')).toMatchObject({ bagId: null, touched: false });
  });

  it('can move lines to On me', async () => {
    await freshDb();
    const trip = await tripWith(everything);
    const onMe = (await db.bags.where('tripId').equals(trip.id).toArray()).find((b) => b.isOnMe)!;
    const passport = await generic(trip.id, 'Passport');
    await moveLinesToBagInDb(db, trip.id, set(passport.id), onMe.id, ACTION);
    expect(await db.tripItems.get(passport.id)).toMatchObject({ bagId: onMe.id, touched: true });
  });

  it('leaves a line that is already in the bag as it is, and does not count it', async () => {
    await freshDb();
    const { trip, cabin } = await variedTrip();
    const passport = await generic(trip.id, 'Passport'); // already in the Cabin bag
    const goggles = await generic(trip.id, 'Ski goggles');
    const outcome = await moveLinesToBagInDb(db, trip.id, set(passport.id, goggles.id), cabin.id, ACTION);
    expect(outcome.changed).toBe(1);
    expect(outcome.before.map((l) => l.name)).toEqual(['Ski goggles']);
    expect(await db.tripItems.get(passport.id)).toEqual(passport);
  });

  it('refuses a bag from another trip, or one that was deleted, and writes nothing', async () => {
    await freshDb();
    const trip = await tripWith(everything);
    const other = await tripWith(everything);
    const otherBag = await bagNamed(other.id, 'Cabin bag');
    const goggles = await generic(trip.id, 'Ski goggles');
    await expect(moveLinesToBagInDb(db, trip.id, set(goggles.id), otherBag.id, ACTION)).rejects.toThrow('no longer on this trip');

    const cabin = await bagNamed(trip.id, 'Cabin bag');
    await db.bags.put({ ...cabin, deletedAt: LATER });
    await expect(moveLinesToBagInDb(db, trip.id, set(goggles.id), cabin.id, ACTION)).rejects.toThrow('no longer on this trip');
    await expect(moveLinesToBagInDb(db, trip.id, set(goggles.id), 'nowhere', ACTION)).rejects.toThrow('no longer on this trip');
    expect(await db.tripItems.get(goggles.id)).toEqual(goggles);
  });

  it('a moved line survives its tag being turned off (it is touched), while an untouched one goes (rule 4)', async () => {
    await freshDb();
    const trip = await tripWith(everything);
    const cabin = await bagNamed(trip.id, 'Cabin bag');
    await moveLinesToBagInDb(db, trip.id, set((await generic(trip.id, 'Ski goggles')).id), cabin.id, ACTION);

    await editTrip(db, trip.id, { ...everything, activeTagIds: [] }, fresh());
    const names = await liveNames(trip.id);
    expect(names).toContain('Ski goggles'); // moved, so touched, so kept
    expect(names).not.toContain('Swim shorts'); // untouched, so removed
  });
});

describe('removing a whole category group (rule 5)', () => {
  it('removes every generic line in the category, ticked or not, pack last included, and nothing from other categories', async () => {
    await freshDb();
    const { trip } = await variedTrip();
    // Power bank is ticked and Ski goggles is pack last: both are in Peptides and injection kit.
    const outcome = await removeCategoryInDb(db, trip.id, 'cat-peptides', ACTION);
    expect(outcome.changed).toBe(2);
    expect(outcome.before.map((l) => l.name).sort()).toEqual(['Power bank', 'Ski goggles']);
    for (const name of ['Power bank', 'Ski goggles']) {
      expect(await generic(trip.id, name)).toMatchObject({ deletedAt: ACTION, removedByUser: true, updatedAt: ACTION });
    }
    expect(await generic(trip.id, 'Swim shorts')).toMatchObject({ deletedAt: null });
    expect(await generic(trip.id, 'Passport')).toMatchObject({ deletedAt: null });
  });

  it('leaves an occasion item in place, and says how many', async () => {
    await freshDb();
    const { trip, occasionItem } = await variedTrip();
    const outcome = await removeCategoryInDb(db, trip.id, 'cat-peptides', ACTION);
    expect(outcome.leftInPlace).toBe(1);
    expect(await db.tripItems.get(occasionItem.id)).toEqual(occasionItem);
    expect(outcome.before.some((l) => l.id === occasionItem.id)).toBe(false);
    expect((await liveOf(trip.id)).filter((i) => i.categoryId === 'cat-peptides').map((i) => i.occasionId !== null)).toEqual([true]);
  });

  it('with nothing but occasion items left in the category, changes nothing', async () => {
    await freshDb();
    const { trip } = await variedTrip();
    await removeCategoryInDb(db, trip.id, 'cat-peptides', LATER);
    const again = await removeCategoryInDb(db, trip.id, 'cat-peptides', ACTION);
    expect(again).toMatchObject({ changed: 0, before: [], leftInPlace: 1 });
  });

  it('ignores another trip with the same category', async () => {
    await freshDb();
    const trip = await tripWith(everything);
    const other = await tripWith(everything);
    await removeCategoryInDb(db, trip.id, 'cat-peptides', ACTION);
    expect(await liveNames(other.id)).toEqual(['Passport', 'Power bank', 'Ski goggles', 'Swim shorts']);
  });
});

describe('Undo', () => {
  const actions: [string, (trip: Trip, bagId: string, lineIds: Set<string>) => Promise<{ changed: number; before: TripItem[] }>][] = [
    ['Remove', (trip, _bag, lineIds) => removeLinesInDb(db, trip.id, lineIds, ACTION)],
    ['Move to bag', (trip, bagId, lineIds) => moveLinesToBagInDb(db, trip.id, lineIds, bagId, ACTION)],
    ['removing a whole category group', (trip) => removeCategoryInDb(db, trip.id, 'cat-peptides', ACTION)],
  ];

  it.each(actions)('after %s, Undo puts every line back exactly as it was', async (_label, act) => {
    await freshDb();
    const { trip, cabin } = await variedTrip();
    const everyLine = set(...(await itemsOf(trip.id)).map((l) => l.id));
    const snapshot = await itemsOf(trip.id);

    const outcome = await act(trip, cabin.id, everyLine);
    expect(outcome.changed).toBeGreaterThan(0);
    expect(await itemsOf(trip.id)).not.toEqual(snapshot); // the action really did something

    await undoBulk(db, outcome.before);
    expect(await itemsOf(trip.id)).toEqual(snapshot);
  });

  it('puts back deletedAt, removedByUser, bag, packed and touched on a removed line', async () => {
    await freshDb();
    const { trip, suitcase } = await variedTrip();
    const swim = await generic(trip.id, 'Swim shorts');
    const powerBank = await generic(trip.id, 'Power bank');
    const outcome = await removeLinesInDb(db, trip.id, set(swim.id, powerBank.id), ACTION);
    expect(await db.tripItems.get(swim.id)).toMatchObject({ deletedAt: ACTION, removedByUser: true });

    await undoBulk(db, outcome.before);
    expect(await db.tripItems.get(swim.id)).toMatchObject({ deletedAt: null, removedByUser: false, bagId: suitcase.id, packed: false, touched: true, updatedAt: LATER });
    expect(await db.tripItems.get(powerBank.id)).toMatchObject({ deletedAt: null, removedByUser: false, bagId: null, packed: true, touched: true, updatedAt: LATER });
  });

  it('puts a moved line back in its old bag, and takes back the touched mark it gave', async () => {
    await freshDb();
    const trip = await tripWith(everything);
    const cabin = await bagNamed(trip.id, 'Cabin bag');
    const goggles = await generic(trip.id, 'Ski goggles');
    const outcome = await moveLinesToBagInDb(db, trip.id, set(goggles.id), cabin.id, ACTION);
    expect(await db.tripItems.get(goggles.id)).toMatchObject({ bagId: cabin.id, touched: true });

    await undoBulk(db, outcome.before);
    expect(await db.tripItems.get(goggles.id)).toEqual(goggles); // bagId null and touched false again
    // So turning the tag off removes it again, as it would have before the move.
    await editTrip(db, trip.id, { ...everything, activeTagIds: [] }, fresh());
    expect(await liveNames(trip.id)).not.toContain('Ski goggles');
  });

  it('only the lines an action changed are in its snapshot', async () => {
    await freshDb();
    const { trip } = await variedTrip();
    const outcome = await removeCategoryInDb(db, trip.id, 'cat-peptides', ACTION);
    expect(outcome.before).toHaveLength(2);
    const outcomeMove = await moveLinesToBagInDb(db, trip.id, set(), (await bagNamed(trip.id, 'Cabin bag')).id, ACTION);
    expect(outcomeMove).toEqual({ changed: 0, before: [] });
  });

  it('puts the lines back into the counts', async () => {
    await freshDb();
    const { trip } = await variedTrip();
    const before = packedCount(await liveOf(trip.id));
    const outcome = await removeCategoryInDb(db, trip.id, 'cat-peptides', ACTION);
    expect(packedCount(await liveOf(trip.id))).not.toEqual(before);
    await undoBulk(db, outcome.before);
    expect(packedCount(await liveOf(trip.id))).toEqual(before);
  });

  it('can be done twice without harm', async () => {
    await freshDb();
    const { trip } = await variedTrip();
    const snapshot = await itemsOf(trip.id);
    const outcome = await removeCategoryInDb(db, trip.id, 'cat-peptides', ACTION);
    await undoBulk(db, outcome.before);
    await undoBulk(db, outcome.before);
    expect(await itemsOf(trip.id)).toEqual(snapshot);
  });
});

describe('after a bulk removal', () => {
  it('a removed line stays removed when its tag is switched on (rule 4), while an automatic removal comes back', async () => {
    await freshDb();
    const trip = await tripWith({ ...beachOnly, activeTagIds: ['tag-beach', 'tag-ski'] });
    const swim = await generic(trip.id, 'Swim shorts'); // Beach tag
    await removeLinesInDb(db, trip.id, set(swim.id), ACTION);

    // Both tags off, then on again.
    await editTrip(db, trip.id, { ...beachOnly, activeTagIds: [] }, fresh());
    await editTrip(db, trip.id, { ...beachOnly, activeTagIds: ['tag-beach', 'tag-ski'] }, fresh());

    const names = await liveNames(trip.id);
    expect(names).not.toContain('Swim shorts'); // removed by the user, so it stays removed
    expect(names).toContain('Ski goggles'); // taken off automatically with its tag, so it comes back with it
    expect(await db.tripItems.get(swim.id)).toMatchObject({ deletedAt: ACTION, removedByUser: true });
  });

  it('a line removed with its whole category also stays removed when its tag is switched on', async () => {
    await freshDb();
    const trip = await tripWith(everything);
    await removeCategoryInDb(db, trip.id, 'cat-peptides', ACTION); // Power bank and Ski goggles (Ski tag)
    await editTrip(db, trip.id, { ...everything, activeTagIds: ['tag-beach'] }, fresh()); // Ski off
    await editTrip(db, trip.id, { ...everything, activeTagIds: ['tag-beach', 'tag-ski'] }, fresh()); // Ski on
    expect(await liveNames(trip.id)).toEqual(['Passport', 'Swim shorts']);
  });

  it('a removed line comes back through Add to trip as the same line, needing packing again (rule 5)', async () => {
    await freshDb();
    const trip = await tripWith(beachOnly);
    const swim = await generic(trip.id, 'Swim shorts');
    await saveItemDetails(db, swim.id, { quantity: 2, bagId: null, toBuy: false, note: 'Navy' }, LATER);
    await setItemPacked(db, swim.id, true, LATER);
    await removeLinesInDb(db, trip.id, set(swim.id), ACTION);

    const masterItems = await db.masterItems.toArray();
    const offered = addableMasterItems(masterItems, await itemsOf(trip.id));
    expect(offered.find((a) => a.master.id === 'item-swim-shorts')?.removedEarlier).toBe(true);

    const counts = await addItemsToTrip(db, trip.id, { masterIds: ['item-swim-shorts'] }, ids('back', '2027-03-06T09:00:00.000Z'));
    expect(counts).toEqual({ added: 0, revived: 1, oneOffs: 0 });
    expect(await db.tripItems.get(swim.id)).toMatchObject({
      deletedAt: null,
      removedByUser: false,
      packed: false, // needs packing again
      quantity: 2, // kept
      note: 'Navy', // kept
      touched: true,
    });
    expect(await liveNames(trip.id)).toEqual(['Power bank', 'Swim shorts']);
  });

  it('every line removed with a category group can come back through Add to trip, and the occasion item was never touched', async () => {
    await freshDb();
    const { trip, occasionItem } = await variedTrip();
    await removeCategoryInDb(db, trip.id, 'cat-peptides', ACTION);

    const masterItems = await db.masterItems.toArray();
    const offered = addableMasterItems(masterItems, await itemsOf(trip.id)).filter((a) => a.removedEarlier);
    expect(offered.map((a) => a.master.name).sort()).toEqual(['Power bank', 'Ski goggles']);

    const counts = await addItemsToTrip(db, trip.id, { masterIds: ['item-power-bank', 'item-ski-goggles'] }, fresh());
    expect(counts).toEqual({ added: 0, revived: 2, oneOffs: 0 });
    expect(await liveNames(trip.id)).toEqual(['Passport', 'Power bank', 'Power bank', 'Ski goggles', 'Swim shorts']);
    expect(await db.tripItems.get(occasionItem.id)).toEqual(occasionItem);
  });
});
