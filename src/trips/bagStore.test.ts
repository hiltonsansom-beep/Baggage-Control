import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { replaceAllData } from '../backup/importBackup';
import { BaggageControlDB } from '../db/db';
import type { Bag, Trip } from '../db/types';
import type { RuleContext } from '../rules/context';
import { describeFlyingOffer } from '../rules/flyingBags';
import { fixtureRecords, LATER, NOW } from '../test/fixture';
import { addBag, addFlyingBags, deleteBag, offerAfterSave, removeFlyingBags, saveBag } from './bagStore';
import { emptyTripDraft, type TripDraft } from './draft';
import { removeItemFromTrip, saveItemDetails } from './itemStore';
import { createTrip, editTrip } from './store';

let n = 0;
let db: BaggageControlDB;
async function freshDb() {
  db = new BaggageControlDB(`bag-store-test-${++n}`);
  await replaceAllData(db, fixtureRecords());
  return db;
}
afterEach(async () => {
  await db?.delete();
});

function ids(prefix: string, now: string = NOW): RuleContext {
  let i = 0;
  return { now, newId: () => `${prefix}-${++i}` };
}

const flyingTrip: TripDraft = { ...emptyTripDraft('2027-03-01'), name: 'Ski week', flying: true, activeTagIds: ['tag-ski'] };
const drivingTrip: TripDraft = { ...emptyTripDraft('2027-07-01'), name: 'Beach week', flying: false, activeTagIds: ['tag-beach'] };

let tripsMade = 0;
async function tripWith(draft: TripDraft): Promise<Trip> {
  return (await createTrip(db, draft, ids(`trip${++tripsMade}`))).trip;
}
const bagsOf = async (tripId: string) => (await db.bags.where('tripId').equals(tripId).sortBy('order')) as Bag[];
const liveBagNames = async (tripId: string) => (await bagsOf(tripId)).filter((b) => b.deletedAt === null).map((b) => b.name);
const itemsOf = (tripId: string) => db.tripItems.where('tripId').equals(tripId).toArray();
const lineNamed = async (tripId: string, name: string) => (await itemsOf(tripId)).find((i) => i.name === name)!;
const placeIn = (itemId: string, bagId: string | null) =>
  db.tripItems.get(itemId).then((i) => saveItemDetails(db, itemId, { quantity: i!.quantity, bagId, toBuy: i!.toBuy, note: i!.note }, LATER));

describe('adding, renaming and changing the kind of a bag', () => {
  it('a new bag goes at the end of the trip and is not built in', async () => {
    await freshDb();
    const trip = await tripWith(flyingTrip);
    const bag = await addBag(db, trip.id, { name: ' Day bag ', kind: 'other' }, ids('bag', LATER));
    expect(await db.bags.get(bag.id)).toMatchObject({ name: 'Day bag', kind: 'other', isOnMe: false, order: 4, tripId: trip.id, deletedAt: null });
    expect(await liveBagNames(trip.id)).toEqual(['On me', 'Cabin bag', 'Suitcase', 'Day bag']);
  });

  it('refuses an empty or over-long name, and a trip that has been deleted', async () => {
    await freshDb();
    const trip = await tripWith(flyingTrip);
    await expect(addBag(db, trip.id, { name: '  ', kind: 'other' }, ids('b'))).rejects.toThrow('Give the bag a name.');
    await expect(addBag(db, trip.id, { name: 'x'.repeat(41), kind: 'other' }, ids('b'))).rejects.toThrow(/40 characters/);
    await db.trips.update(trip.id, { deletedAt: LATER });
    await expect(addBag(db, trip.id, { name: 'Bag', kind: 'other' }, ids('b'))).rejects.toThrow('This trip no longer exists.');
    expect(await bagsOf(trip.id)).toHaveLength(3);
  });

  it('renames a bag and changes its kind', async () => {
    await freshDb();
    const trip = await tripWith(flyingTrip);
    const [, cabin] = await bagsOf(trip.id);
    const saved = await saveBag(db, cabin.id, { name: 'Carry-on', kind: 'hold' }, LATER);
    expect(saved).toMatchObject({ name: 'Carry-on', kind: 'hold', updatedAt: LATER });
    expect(await db.bags.get(cabin.id)).toEqual(saved);
  });

  it('does not write when nothing changed', async () => {
    await freshDb();
    const trip = await tripWith(flyingTrip);
    const [, cabin] = await bagsOf(trip.id);
    await saveBag(db, cabin.id, { name: 'Cabin bag', kind: 'cabin' }, LATER);
    expect(await db.bags.get(cabin.id)).toEqual(cabin);
  });

  it('On me can be renamed, and stays built in', async () => {
    await freshDb();
    const trip = await tripWith(flyingTrip);
    const [onMe] = await bagsOf(trip.id);
    await saveBag(db, onMe.id, { name: 'Pockets', kind: 'other' }, LATER);
    expect(await db.bags.get(onMe.id)).toMatchObject({ name: 'Pockets', isOnMe: true });
  });

  it('refuses an invalid name and a bag that is gone', async () => {
    await freshDb();
    const trip = await tripWith(flyingTrip);
    const [, cabin] = await bagsOf(trip.id);
    await expect(saveBag(db, cabin.id, { name: '', kind: 'cabin' }, LATER)).rejects.toThrow('Give the bag a name.');
    await expect(saveBag(db, 'nowhere', { name: 'X', kind: 'cabin' }, LATER)).rejects.toThrow('no longer on the trip');
  });
});

describe('deleting a bag', () => {
  it('deletes an empty bag, and nothing else changes', async () => {
    await freshDb();
    const trip = await tripWith(flyingTrip);
    const itemsBefore = await itemsOf(trip.id);
    const [, cabin] = await bagsOf(trip.id);
    expect(await deleteBag(db, cabin.id, LATER)).toEqual({ unassigned: 0 });
    expect(await db.bags.get(cabin.id)).toMatchObject({ deletedAt: LATER, updatedAt: LATER });
    expect(await liveBagNames(trip.id)).toEqual(['On me', 'Suitcase']);
    expect(await itemsOf(trip.id)).toEqual(itemsBefore);
  });

  it('deleting a bag that has items leaves those items unassigned, touched, and still on the trip', async () => {
    await freshDb();
    const trip = await tripWith(flyingTrip);
    const [, cabin, suitcase] = await bagsOf(trip.id);
    for (const name of ['Sunglasses', 'Ski socks']) await placeIn((await lineNamed(trip.id, name)).id, suitcase.id);
    await placeIn((await lineNamed(trip.id, 'Boarding pass')).id, cabin.id);
    const untouched = await lineNamed(trip.id, 'T-shirt');

    expect(await deleteBag(db, suitcase.id, LATER)).toEqual({ unassigned: 2 });

    expect(await db.bags.get(suitcase.id)).toMatchObject({ deletedAt: LATER });
    for (const name of ['Sunglasses', 'Ski socks']) {
      expect(await lineNamed(trip.id, name)).toMatchObject({ bagId: null, deletedAt: null, touched: true });
    }
    expect((await lineNamed(trip.id, 'Boarding pass')).bagId).toBe(cabin.id); // another bag, untouched
    expect(await lineNamed(trip.id, 'T-shirt')).toEqual(untouched);
    expect((await itemsOf(trip.id)).filter((i) => i.deletedAt === null && i.name === 'Sunglasses')).toHaveLength(1);
  });

  it('clears the bag from lines already removed from the trip, so a line added back never points at a deleted bag', async () => {
    await freshDb();
    const trip = await tripWith(flyingTrip);
    const [, , suitcase] = await bagsOf(trip.id);
    const socks = await lineNamed(trip.id, 'Ski socks');
    await placeIn(socks.id, suitcase.id);
    await removeItemFromTrip(db, socks.id, LATER);
    await deleteBag(db, suitcase.id, LATER);
    expect(await db.tripItems.get(socks.id)).toMatchObject({ bagId: null, deletedAt: LATER, removedByUser: true });
  });

  it('refuses to delete On me and changes nothing', async () => {
    await freshDb();
    const trip = await tripWith(flyingTrip);
    const [onMe] = await bagsOf(trip.id);
    await placeIn((await lineNamed(trip.id, 'Sunglasses')).id, onMe.id);
    const bagsBefore = await bagsOf(trip.id);
    const itemsBefore = await itemsOf(trip.id);
    await expect(deleteBag(db, onMe.id, LATER)).rejects.toThrow('On me is built in and cannot be deleted.');
    expect(await bagsOf(trip.id)).toEqual(bagsBefore);
    expect(await itemsOf(trip.id)).toEqual(itemsBefore);
  });

  it('does not touch bags or lines on another trip', async () => {
    await freshDb();
    const trip = await tripWith(flyingTrip);
    const other = await tripWith({ ...flyingTrip, name: 'Other' });
    const [, , otherSuitcase] = await bagsOf(other.id);
    const [, , suitcase] = await bagsOf(trip.id);
    await placeIn((await lineNamed(other.id, 'Sunglasses')).id, otherSuitcase.id);
    await deleteBag(db, suitcase.id, LATER);
    expect((await lineNamed(other.id, 'Sunglasses')).bagId).toBe(otherSuitcase.id);
    expect((await db.bags.get(otherSuitcase.id))!.deletedAt).toBeNull();
  });
});

describe('rule 15: the flying offer after Edit trip', () => {
  /** What the Edit trip screen does: save, then work out the offer from the records as they now are. */
  async function saveAndOffer(trip: Trip, draft: TripDraft, now = LATER) {
    await editTrip(db, trip.id, draft, ids(`edit${++tripsMade}`, now));
    return offerAfterSave(db, trip.id, trip.flying, draft.flying);
  }

  describe('flying turned on', () => {
    it('offers a Cabin bag and a Suitcase, and accepting adds them at the end with the right kinds', async () => {
      await freshDb();
      const trip = await tripWith(drivingTrip);
      expect(await liveBagNames(trip.id)).toEqual(['On me', 'Bag']);

      const offer = await saveAndOffer(trip, { ...drivingTrip, flying: true });
      expect(offer).toMatchObject({ direction: 'add' });
      expect(offer?.bags.map((b) => b.name)).toEqual(['Cabin bag', 'Suitcase']);

      const made = await addFlyingBags(db, trip.id, ids('fly', LATER));
      expect(made.map((b) => [b.name, b.kind, b.order])).toEqual([['Cabin bag', 'cabin', 3], ['Suitcase', 'hold', 4]]);
      expect(await liveBagNames(trip.id)).toEqual(['On me', 'Bag', 'Cabin bag', 'Suitcase']);
      expect(describeFlyingOffer('add', made.map((b) => b.name))).toBe('Added Cabin bag and Suitcase.');
    });

    it('declining leaves the bags exactly as they were, even though flying is now on', async () => {
      await freshDb();
      const trip = await tripWith(drivingTrip);
      const before = await bagsOf(trip.id);
      const offer = await saveAndOffer(trip, { ...drivingTrip, flying: true });
      expect(offer).not.toBeNull(); // the offer was made; the user simply does not accept it
      expect(await bagsOf(trip.id)).toEqual(before);
      expect((await db.trips.get(trip.id))!.flying).toBe(true);
    });

    it('adds only the kind the trip is missing', async () => {
      await freshDb();
      const trip = await tripWith(drivingTrip);
      await addBag(db, trip.id, { name: 'Big case', kind: 'hold' }, ids('b', LATER));
      const offer = await saveAndOffer(trip, { ...drivingTrip, flying: true });
      expect(offer?.bags.map((b) => b.kind)).toEqual(['cabin']);
      await addFlyingBags(db, trip.id, ids('fly', LATER));
      expect(await liveBagNames(trip.id)).toEqual(['On me', 'Bag', 'Big case', 'Cabin bag']);
    });

    it('makes no offer when the trip already has both kinds', async () => {
      await freshDb();
      const trip = await tripWith(drivingTrip);
      await addBag(db, trip.id, { name: 'Carry-on', kind: 'cabin' }, ids('b1', LATER));
      await addBag(db, trip.id, { name: 'Big case', kind: 'hold' }, ids('b2', LATER));
      expect(await saveAndOffer(trip, { ...drivingTrip, flying: true })).toBeNull();
    });

    it('accepting twice never adds the bags twice', async () => {
      await freshDb();
      const trip = await tripWith(drivingTrip);
      await saveAndOffer(trip, { ...drivingTrip, flying: true });
      await addFlyingBags(db, trip.id, ids('fly1', LATER));
      expect(await addFlyingBags(db, trip.id, ids('fly2', LATER))).toEqual([]);
      expect(await liveBagNames(trip.id)).toEqual(['On me', 'Bag', 'Cabin bag', 'Suitcase']);
    });

    it('does nothing for a trip that is not flying', async () => {
      await freshDb();
      const trip = await tripWith(drivingTrip);
      expect(await addFlyingBags(db, trip.id, ids('fly', LATER))).toEqual([]);
      expect(await liveBagNames(trip.id)).toEqual(['On me', 'Bag']);
    });
  });

  describe('flying turned off', () => {
    it('offers to remove empty cabin and hold bags, and accepting removes them but never On me', async () => {
      await freshDb();
      const trip = await tripWith(flyingTrip);
      const offer = await saveAndOffer(trip, { ...flyingTrip, flying: false });
      expect(offer).toMatchObject({ direction: 'remove' });
      expect(offer?.bags.map((b) => b.name)).toEqual(['Cabin bag', 'Suitcase']);

      const removed = await removeFlyingBags(db, trip.id, LATER);
      expect(removed.map((b) => b.name)).toEqual(['Cabin bag', 'Suitcase']);
      expect(await liveBagNames(trip.id)).toEqual(['On me']);
      expect((await bagsOf(trip.id)).filter((b) => b.deletedAt === LATER)).toHaveLength(2); // deleted, not erased
    });

    it('never removes a bag that has items, and the items stay where they are', async () => {
      await freshDb();
      const trip = await tripWith(flyingTrip);
      const [, , suitcase] = await bagsOf(trip.id);
      const socks = await lineNamed(trip.id, 'T-shirt');
      await placeIn(socks.id, suitcase.id);

      const offer = await saveAndOffer(trip, { ...flyingTrip, flying: false });
      expect(offer?.bags.map((b) => b.name)).toEqual(['Cabin bag']);
      await removeFlyingBags(db, trip.id, LATER);
      expect(await liveBagNames(trip.id)).toEqual(['On me', 'Suitcase']);
      expect((await db.tripItems.get(socks.id))!.bagId).toBe(suitcase.id);
    });

    it('makes no offer when every cabin and hold bag has items', async () => {
      await freshDb();
      const trip = await tripWith(flyingTrip);
      const [, cabin, suitcase] = await bagsOf(trip.id);
      await placeIn((await lineNamed(trip.id, 'T-shirt')).id, cabin.id);
      await placeIn((await lineNamed(trip.id, 'Toothbrush')).id, suitcase.id);
      expect(await saveAndOffer(trip, { ...flyingTrip, flying: false })).toBeNull();
      expect(await removeFlyingBags(db, trip.id, LATER)).toEqual([]);
    });

    it('declining leaves every bag in place', async () => {
      await freshDb();
      const trip = await tripWith(flyingTrip);
      const before = await bagsOf(trip.id);
      expect(await saveAndOffer(trip, { ...flyingTrip, flying: false })).not.toBeNull();
      expect(await bagsOf(trip.id)).toEqual(before);
    });

    it('works out the offer after saving: a bag whose only items the save removed is offered', async () => {
      await freshDb();
      const trip = await tripWith(flyingTrip);
      const [, cabin] = await bagsOf(trip.id);
      // An untouched flying-only line sitting in the Cabin bag, as after Duplicate (which keeps bags but clears touched).
      const boardingPass = await lineNamed(trip.id, 'Boarding pass');
      await db.tripItems.update(boardingPass.id, { bagId: cabin.id });
      expect((await db.tripItems.get(boardingPass.id))!.touched).toBe(false);

      // Before saving, the Cabin bag has an item. Saving turns flying off and removes the untouched boarding pass.
      const offer = await saveAndOffer(trip, { ...flyingTrip, flying: false });
      expect((await db.tripItems.get(boardingPass.id))!.deletedAt).not.toBeNull();
      expect(offer?.bags.map((b) => b.name)).toEqual(['Cabin bag', 'Suitcase']);
    });

    it('a touched line that stays keeps its bag in place', async () => {
      await freshDb();
      const trip = await tripWith(flyingTrip);
      const [, cabin] = await bagsOf(trip.id);
      const boardingPass = await lineNamed(trip.id, 'Boarding pass');
      await placeIn(boardingPass.id, cabin.id); // touched by rule 3

      const offer = await saveAndOffer(trip, { ...flyingTrip, flying: false });
      expect((await db.tripItems.get(boardingPass.id))!.deletedAt).toBeNull();
      expect(offer?.bags.map((b) => b.name)).toEqual(['Suitcase']);
    });

    it('does nothing while the trip is flying', async () => {
      await freshDb();
      const trip = await tripWith(flyingTrip);
      expect(await removeFlyingBags(db, trip.id, LATER)).toEqual([]);
      expect(await liveBagNames(trip.id)).toEqual(['On me', 'Cabin bag', 'Suitcase']);
    });
  });

  it('saving a trip without changing the flying switch makes no offer and never changes bags', async () => {
    await freshDb();
    const trip = await tripWith(flyingTrip);
    const before = await bagsOf(trip.id);
    expect(await saveAndOffer(trip, { ...flyingTrip, name: 'Ski week, renamed', activeTagIds: [] })).toBeNull();
    expect(await bagsOf(trip.id)).toEqual(before);
  });

  it('turning flying off and on again offers the bags back once they were removed', async () => {
    await freshDb();
    const trip = await tripWith(flyingTrip);
    await saveAndOffer(trip, { ...flyingTrip, flying: false });
    await removeFlyingBags(db, trip.id, LATER);
    const off = (await db.trips.get(trip.id))!;
    const offer = await saveAndOffer(off, { ...flyingTrip, flying: true });
    expect(offer?.bags.map((b) => b.name)).toEqual(['Cabin bag', 'Suitcase']);
    await addFlyingBags(db, trip.id, ids('back', LATER));
    expect(await liveBagNames(trip.id)).toEqual(['On me', 'Cabin bag', 'Suitcase']);
  });
});
