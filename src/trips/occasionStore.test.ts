import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { replaceAllData } from '../backup/importBackup';
import { BaggageControlDB } from '../db/db';
import type { Trip, TripItem } from '../db/types';
import { addableMasterItems } from '../rules/addToTrip';
import type { RuleContext } from '../rules/context';
import { emptyOccasionDraft, occasionItemsOf, sortOccasions, type OccasionDraft } from '../rules/occasions';
import { packedCount } from '../rules/progress';
import { fixtureRecords, LATER, NOW } from '../test/fixture';
import { emptyTripDraft, type TripDraft } from './draft';
import { addItemsToTrip, removeItemFromTrip, saveItemDetails, saveOneOffToMasterfile, setItemPacked } from './itemStore';
import { addOccasion, addOccasionItem, deleteOccasion, saveOccasion } from './occasionStore';
import { createTrip, deleteTripInDb, duplicateTripInDb, editTrip } from './store';
import { emptyDraft } from '../masterfile/edit';

let n = 0;
let db: BaggageControlDB;
async function freshDb() {
  db = new BaggageControlDB(`occasion-store-test-${++n}`);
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

const skiTrip: TripDraft = { ...emptyTripDraft('2027-07-01'), name: 'Summer', flying: true, activeTagIds: ['tag-ski'] };
let tripsMade = 0;
let ctxMade = 0;
const fresh = (now: string = LATER) => ids(`c${++ctxMade}`, now);
async function tripWith(draft: TripDraft = skiTrip): Promise<Trip> {
  return (await createTrip(db, draft, ids(`trip${++tripsMade}`))).trip;
}
const weddingDraft: OccasionDraft = { name: 'Wedding', date: '2027-07-03', time: '15:00', note: 'Garden' };
const itemsOf = (tripId: string) => db.tripItems.where('tripId').equals(tripId).toArray();
const liveItemsOf = async (tripId: string) => (await itemsOf(tripId)).filter((i) => i.deletedAt === null);
const occasionsOf = (tripId: string) => db.occasions.where('tripId').equals(tripId).toArray();
const genericShirts = async (tripId: string) => (await liveItemsOf(tripId)).filter((i) => i.name === 'T-shirt' && i.occasionId === null);
const shirtsFor = (occasionId: string, items: TripItem[]) => items.filter((i) => i.name === 'T-shirt' && i.occasionId === occasionId);

describe('adding, editing and listing occasions', () => {
  it('adds an occasion to the trip with its date, time and note', async () => {
    await freshDb();
    const trip = await tripWith();
    const occasion = await addOccasion(db, trip.id, weddingDraft, fresh());
    expect(await db.occasions.get(occasion.id)).toEqual({
      id: occasion.id,
      createdAt: LATER,
      updatedAt: LATER,
      deletedAt: null,
      tripId: trip.id,
      name: 'Wedding',
      date: '2027-07-03',
      time: '15:00',
      note: 'Garden',
    });
  });

  it('stores null for no time, and refuses a bad form without writing anything', async () => {
    await freshDb();
    const trip = await tripWith();
    const noTime = await addOccasion(db, trip.id, { ...weddingDraft, name: 'Dinner', time: '' }, fresh());
    expect(noTime.time).toBeNull();
    await expect(addOccasion(db, trip.id, { ...weddingDraft, name: ' ' }, fresh())).rejects.toThrow('Give the occasion a name.');
    await expect(addOccasion(db, trip.id, { ...weddingDraft, date: '' }, fresh())).rejects.toThrow('Choose a date.');
    await expect(addOccasion(db, trip.id, { ...weddingDraft, time: '25:00' }, fresh())).rejects.toThrow('Choose a time');
    expect(await occasionsOf(trip.id)).toHaveLength(1);
  });

  it('refuses a trip that has been deleted', async () => {
    await freshDb();
    const trip = await tripWith();
    await db.trips.update(trip.id, { deletedAt: LATER });
    await expect(addOccasion(db, trip.id, weddingDraft, fresh())).rejects.toThrow('This trip no longer exists.');
  });

  it('edits an occasion, and does not write when nothing changed', async () => {
    await freshDb();
    const trip = await tripWith();
    const occasion = await addOccasion(db, trip.id, weddingDraft, fresh());
    const saved = await saveOccasion(db, occasion.id, { ...weddingDraft, name: 'Wedding ceremony', time: '', date: '2027-07-04' }, '2027-08-01T00:00:00.000Z');
    expect(await db.occasions.get(occasion.id)).toEqual({ ...occasion, name: 'Wedding ceremony', time: null, date: '2027-07-04', updatedAt: '2027-08-01T00:00:00.000Z' });
    expect(saved.name).toBe('Wedding ceremony');
    await saveOccasion(db, occasion.id, { name: 'Wedding ceremony', date: '2027-07-04', time: '', note: 'Garden' }, '2028-01-01T00:00:00.000Z');
    expect((await db.occasions.get(occasion.id))!.updatedAt).toBe('2027-08-01T00:00:00.000Z');
  });

  it('refuses to edit an occasion that is gone', async () => {
    await freshDb();
    await expect(saveOccasion(db, 'nowhere', weddingDraft, LATER)).rejects.toThrow('no longer on the trip');
  });

  it('lists the trip’s occasions in date order, then time order', async () => {
    await freshDb();
    const trip = await tripWith();
    for (const draft of [
      { ...weddingDraft, name: 'Dinner', date: '2027-07-04', time: '19:00' },
      { ...weddingDraft, name: 'Brunch', date: '2027-07-04', time: '10:00' },
      { ...weddingDraft, name: 'Arrival', date: '2027-07-01', time: '' },
      { ...weddingDraft, name: 'Wedding', date: '2027-07-03', time: '15:00' },
    ]) {
      await addOccasion(db, trip.id, draft, fresh());
    }
    expect(sortOccasions(await occasionsOf(trip.id)).map((o) => o.name)).toEqual(['Arrival', 'Wedding', 'Brunch', 'Dinner']);
  });

  it('keeps one trip’s occasions apart from another’s', async () => {
    await freshDb();
    const a = await tripWith();
    const b = await tripWith({ ...skiTrip, name: 'Other' });
    await addOccasion(db, a.id, weddingDraft, fresh());
    expect(await occasionsOf(b.id)).toEqual([]);
  });
});

describe('rule 7: creating occasion items', () => {
  async function weddingTrip() {
    const trip = await tripWith();
    const occasion = await addOccasion(db, trip.id, weddingDraft, fresh());
    return { trip, occasion };
  }

  it('from a master item: a new line linked to the occasion, with the description', async () => {
    await freshDb();
    const { trip, occasion } = await weddingTrip();
    const item = await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-tshirt', description: ' Navy linen, Hugo Boss ' }, fresh());
    expect(await db.tripItems.get(item.id)).toMatchObject({
      tripId: trip.id,
      masterItemId: 'item-tshirt',
      name: 'T-shirt',
      categoryId: 'cat-clothes',
      occasionId: occasion.id,
      occasionDescription: 'Navy linen, Hugo Boss',
      quantity: 1,
      bagId: null,
      packed: false,
      touched: true,
      deletedAt: null,
      removedByUser: false,
    });
  });

  it('from a master item that is default off, or tagged for something the trip is not doing', async () => {
    await freshDb();
    const { occasion } = await weddingTrip();
    const umbrella = await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-umbrella', description: '' }, fresh());
    const swimsuit = await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-swimsuit', description: 'Red' }, fresh());
    expect([umbrella.name, swimsuit.name]).toEqual(['Umbrella', 'Swimsuit']);
  });

  it('as a one-off: no master item, with its own name, category and description', async () => {
    await freshDb();
    const { occasion } = await weddingTrip();
    const item = await addOccasionItem(db, occasion.id, { kind: 'one-off', name: ' Fascinator ', categoryId: 'cat-clothes', description: 'Sage green' }, fresh());
    expect(await db.tripItems.get(item.id)).toMatchObject({
      masterItemId: null,
      name: 'Fascinator',
      categoryId: 'cat-clothes',
      occasionId: occasion.id,
      occasionDescription: 'Sage green',
      quantity: 1,
      packLast: false,
      keepInCabin: false,
      touched: true,
    });
  });

  it('a one-off needs a name and a real category, and nothing is written when it fails', async () => {
    await freshDb();
    const { trip, occasion } = await weddingTrip();
    const before = (await itemsOf(trip.id)).length;
    await expect(addOccasionItem(db, occasion.id, { kind: 'one-off', name: ' ', categoryId: 'cat-clothes', description: '' }, fresh())).rejects.toThrow('Give the item a name.');
    await expect(addOccasionItem(db, occasion.id, { kind: 'one-off', name: 'Hat', categoryId: 'cat-gone', description: '' }, fresh())).rejects.toThrow('Choose a category.');
    expect(await itemsOf(trip.id)).toHaveLength(before);
  });

  it('refuses an archived or missing master item, and an occasion that is gone', async () => {
    await freshDb();
    const { occasion } = await weddingTrip();
    await expect(addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-old-hat', description: '' }, fresh())).rejects.toThrow('no longer in the masterfile');
    await expect(addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-nowhere', description: '' }, fresh())).rejects.toThrow('no longer in the masterfile');
    await expect(addOccasionItem(db, 'nowhere', { kind: 'master', masterItemId: 'item-tshirt', description: '' }, fresh())).rejects.toThrow('no longer on the trip');
  });

  it('is never counted within a generic quantity: it is its own line, and the generic line is untouched', async () => {
    await freshDb();
    const { trip, occasion } = await weddingTrip();
    const [generic] = await genericShirts(trip.id);
    await saveItemDetails(db, generic.id, { quantity: 3, bagId: null, toBuy: false, note: 'Plain ones' }, LATER);
    const before = await db.tripItems.get(generic.id);
    const total = (await liveItemsOf(trip.id)).length;

    await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-tshirt', description: 'Navy' }, fresh());
    await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-tshirt', description: 'White' }, fresh());

    const live = await liveItemsOf(trip.id);
    expect(live).toHaveLength(total + 2); // two more lines
    expect((await genericShirts(trip.id)).map((i) => [i.quantity, i.occasionId])).toEqual([[3, null]]);
    expect(await db.tripItems.get(generic.id)).toEqual(before); // the generic line was not changed
    expect(shirtsFor(occasion.id, live).map((i) => i.occasionDescription).sort()).toEqual(['Navy', 'White']);
    expect(packedCount(live)).toEqual({ packed: 0, total: total + 2 });
  });

  it('adds to the trip’s packed total, and ticking one occasion item packs only that line', async () => {
    await freshDb();
    const { trip, occasion } = await weddingTrip();
    const a = await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-tshirt', description: 'Navy' }, fresh());
    await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-tshirt', description: 'White' }, fresh());
    const total = (await liveItemsOf(trip.id)).length;
    await setItemPacked(db, a.id, true, LATER);
    expect(packedCount(await liveItemsOf(trip.id))).toEqual({ packed: 1, total });
    expect((await genericShirts(trip.id))[0].packed).toBe(false);
  });

  it('the same master item can be used for two occasions', async () => {
    await freshDb();
    const { trip, occasion } = await weddingTrip();
    const dinner = await addOccasion(db, trip.id, { ...weddingDraft, name: 'Dinner', date: '2027-07-04' }, fresh());
    await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-tshirt', description: 'Navy' }, fresh());
    await addOccasionItem(db, dinner.id, { kind: 'master', masterItemId: 'item-tshirt', description: 'Cream' }, fresh());
    const live = await liveItemsOf(trip.id);
    expect(occasionItemsOf(occasion.id, live).map((i) => i.occasionDescription)).toEqual(['Navy']);
    expect(occasionItemsOf(dinner.id, live).map((i) => i.occasionDescription)).toEqual(['Cream']);
  });

  it('a master item is still offered by Add to trip when only an occasion item uses it', async () => {
    await freshDb();
    const { trip, occasion } = await weddingTrip();
    await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-swimsuit', description: 'Red' }, fresh());
    const addable = addableMasterItems(await db.masterItems.toArray(), await itemsOf(trip.id));
    expect(addable.find((a) => a.master.id === 'item-swimsuit')?.removedEarlier).toBe(false);
    // Adding the generic one works, and gives a second, separate Swimsuit line.
    await addItemsToTrip(db, trip.id, { masterIds: ['item-swimsuit'] }, fresh());
    const swimsuits = (await liveItemsOf(trip.id)).filter((i) => i.name === 'Swimsuit');
    expect(swimsuits.map((i) => i.occasionId === null).sort()).toEqual([false, true]);
  });
});

describe('the item sheet on an occasion item', () => {
  async function shirtForWedding() {
    const trip = await tripWith();
    const occasion = await addOccasion(db, trip.id, weddingDraft, fresh());
    const item = await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-tshirt', description: 'Navy' }, fresh());
    // Pretend it was added by auto-fill so we can see whether editing the description touches it.
    await db.tripItems.update(item.id, { touched: false });
    return { trip, occasion, item: (await db.tripItems.get(item.id))! };
  }

  it('can change the description, and that does not mark the line touched (rule 3)', async () => {
    await freshDb();
    const { item } = await shirtForWedding();
    const saved = await saveItemDetails(db, item.id, { quantity: 1, bagId: null, toBuy: false, note: '', description: '  Navy linen, Hugo Boss ' }, LATER);
    expect(saved).toMatchObject({ occasionDescription: 'Navy linen, Hugo Boss', touched: false, updatedAt: LATER });
  });

  it('still marks the line touched when quantity, bag, to buy or note change', async () => {
    await freshDb();
    const { item } = await shirtForWedding();
    const saved = await saveItemDetails(db, item.id, { quantity: 2, bagId: null, toBuy: false, note: '', description: 'Navy' }, LATER);
    expect(saved).toMatchObject({ quantity: 2, touched: true });
  });

  it('never gives a generic line a description', async () => {
    await freshDb();
    const trip = await tripWith();
    const [generic] = await genericShirts(trip.id);
    const saved = await saveItemDetails(db, generic.id, { quantity: 1, bagId: null, toBuy: false, note: '', description: 'Sneaky' }, LATER);
    expect(saved.occasionDescription).toBe('');
  });

  it('leaves the description alone when none is given', async () => {
    await freshDb();
    const { item } = await shirtForWedding();
    const saved = await saveItemDetails(db, item.id, { quantity: 2, bagId: null, toBuy: false, note: '' }, LATER);
    expect(saved.occasionDescription).toBe('Navy');
  });

  it('can be saved to the masterfile when it is a one-off, and stays an occasion item', async () => {
    await freshDb();
    const trip = await tripWith();
    const occasion = await addOccasion(db, trip.id, weddingDraft, fresh());
    const hat = await addOccasionItem(db, occasion.id, { kind: 'one-off', name: 'Fascinator', categoryId: 'cat-clothes', description: 'Sage green' }, fresh());
    const master = await saveOneOffToMasterfile(db, hat.id, { ...emptyDraft('cat-clothes'), name: 'Fascinator' }, fresh());
    expect(await db.tripItems.get(hat.id)).toMatchObject({ masterItemId: master.id, occasionId: occasion.id, occasionDescription: 'Sage green' });
  });

  it('removing one follows rule 5, and it does not come back through Add to trip', async () => {
    await freshDb();
    const { trip, item } = await shirtForWedding();
    await removeItemFromTrip(db, item.id, LATER);
    expect(await db.tripItems.get(item.id)).toMatchObject({ deletedAt: LATER, removedByUser: true });
    const addable = addableMasterItems(await db.masterItems.toArray(), await itemsOf(trip.id));
    // The generic T-shirt is on the trip, so T-shirt is not offered, and the removed occasion item is not "removed earlier" for anything.
    expect(addable.some((a) => a.master.id === 'item-tshirt')).toBe(false);
    const swim = await addItemsToTrip(db, trip.id, { masterIds: ['item-tshirt'] }, fresh());
    expect(swim).toEqual({ added: 0, revived: 0, oneOffs: 0 });
    expect((await db.tripItems.get(item.id))!.deletedAt).toBe(LATER);
  });
});

describe('rule 4 never adds or removes occasion items', () => {
  it('switching a tag off removes the untouched generic line but keeps the occasion item, and switching it on adds only one generic line', async () => {
    await freshDb();
    const trip = await tripWith(); // ski trip: Ski socks are auto-filled
    const occasion = await addOccasion(db, trip.id, weddingDraft, fresh());
    const forWedding = await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-ski-socks', description: 'Thermal' }, fresh());
    await db.tripItems.update(forWedding.id, { touched: false }); // even when untouched, rule 4 leaves it alone
    const socks = async () => (await liveItemsOf(trip.id)).filter((i) => i.name === 'Ski socks');

    expect(await socks()).toHaveLength(2);
    await editTrip(db, trip.id, { ...skiTrip, activeTagIds: [] }, fresh());
    expect((await socks()).map((i) => i.occasionId)).toEqual([occasion.id]); // only the occasion item is left

    await editTrip(db, trip.id, { ...skiTrip, activeTagIds: ['tag-ski'] }, fresh());
    expect((await socks()).map((i) => i.occasionId === null).sort()).toEqual([false, true]); // the generic line is back, once
  });

  it('the occasion item does not stop the generic line being auto-added when a tag is switched on', async () => {
    await freshDb();
    const trip = await tripWith({ ...skiTrip, activeTagIds: [] });
    const occasion = await addOccasion(db, trip.id, weddingDraft, fresh());
    await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-ski-socks', description: 'Thermal' }, fresh());
    await editTrip(db, trip.id, { ...skiTrip, activeTagIds: ['tag-ski'] }, fresh());
    const socks = (await liveItemsOf(trip.id)).filter((i) => i.name === 'Ski socks');
    expect(socks.filter((i) => i.occasionId === null)).toHaveLength(1);
  });
});

describe('rule 16: deleting an occasion', () => {
  async function weddingWithItems() {
    const trip = await tripWith();
    const wedding = await addOccasion(db, trip.id, weddingDraft, fresh());
    const dinner = await addOccasion(db, trip.id, { ...weddingDraft, name: 'Dinner', date: '2027-07-04' }, fresh());
    const shirt = await addOccasionItem(db, wedding.id, { kind: 'master', masterItemId: 'item-tshirt', description: 'Navy' }, fresh());
    const hat = await addOccasionItem(db, wedding.id, { kind: 'one-off', name: 'Fascinator', categoryId: 'cat-clothes', description: 'Sage' }, fresh());
    const removed = await addOccasionItem(db, wedding.id, { kind: 'master', masterItemId: 'item-sunglasses', description: 'Aviators' }, fresh());
    await removeItemFromTrip(db, removed.id, '2027-05-01T00:00:00.000Z');
    const dinnerShirt = await addOccasionItem(db, dinner.id, { kind: 'master', masterItemId: 'item-tshirt', description: 'Cream' }, fresh());
    return { trip, wedding, dinner, shirt, hat, removed, dinnerShirt };
  }

  it('sets deletedAt on the occasion and on all its occasion items, and erases nothing', async () => {
    await freshDb();
    const { trip, wedding, shirt, hat } = await weddingWithItems();
    const recordsBefore = (await itemsOf(trip.id)).length;
    expect(await deleteOccasion(db, wedding.id, '2027-06-01T00:00:00.000Z')).toEqual({ items: 2 });
    for (const id of [shirt.id, hat.id]) expect(await db.tripItems.get(id)).toMatchObject({ deletedAt: '2027-06-01T00:00:00.000Z', occasionId: wedding.id });
    expect(await db.occasions.get(wedding.id)).toMatchObject({ deletedAt: '2027-06-01T00:00:00.000Z', name: 'Wedding' });
    expect(await itemsOf(trip.id)).toHaveLength(recordsBefore); // still there, just marked
  });

  it('the occasion and its items disappear from the lists, and the trip count', async () => {
    await freshDb();
    const { trip, wedding } = await weddingWithItems();
    const totalBefore = packedCount(await liveItemsOf(trip.id)).total;
    await deleteOccasion(db, wedding.id, LATER);
    expect(sortOccasions(await occasionsOf(trip.id)).map((o) => o.name)).toEqual(['Dinner']);
    expect(occasionItemsOf(wedding.id, await itemsOf(trip.id))).toEqual([]);
    expect(packedCount(await liveItemsOf(trip.id)).total).toBe(totalBefore - 2);
  });

  it('an item removed earlier keeps its original deletedAt', async () => {
    await freshDb();
    const { wedding, removed } = await weddingWithItems();
    await deleteOccasion(db, wedding.id, LATER);
    expect(await db.tripItems.get(removed.id)).toMatchObject({ deletedAt: '2027-05-01T00:00:00.000Z', removedByUser: true });
  });

  it('leaves other occasions, their items and the generic lines alone', async () => {
    await freshDb();
    const { trip, wedding, dinner, dinnerShirt } = await weddingWithItems();
    const generic = await genericShirts(trip.id);
    await deleteOccasion(db, wedding.id, LATER);
    expect((await db.occasions.get(dinner.id))!.deletedAt).toBeNull();
    expect((await db.tripItems.get(dinnerShirt.id))!.deletedAt).toBeNull();
    expect(await genericShirts(trip.id)).toEqual(generic);
  });

  it('works for an occasion with no items, and refuses one that is already gone', async () => {
    await freshDb();
    const trip = await tripWith();
    const empty = await addOccasion(db, trip.id, weddingDraft, fresh());
    expect(await deleteOccasion(db, empty.id, LATER)).toEqual({ items: 0 });
    await expect(deleteOccasion(db, empty.id, LATER)).rejects.toThrow('no longer on the trip');
  });

  it('deleting the whole trip still deletes its occasions and occasion items (rule 14)', async () => {
    await freshDb();
    const { trip, wedding, shirt } = await weddingWithItems();
    await deleteTripInDb(db, trip.id, LATER);
    expect((await db.occasions.get(wedding.id))!.deletedAt).toBe(LATER);
    expect((await db.tripItems.get(shirt.id))!.deletedAt).toBe(LATER);
  });
});

describe('rule 8: duplicating a trip that has occasions and occasion items', () => {
  async function weddingTripPacked() {
    const trip = await tripWith(); // 2027-07-01 to 2027-07-08, ski, flying
    const wedding = await addOccasion(db, trip.id, weddingDraft, fresh()); // 3 July
    const dinner = await addOccasion(db, trip.id, { ...weddingDraft, name: 'Dinner', date: '2027-07-05', time: '', note: '' }, fresh());
    const [suitcase] = (await db.bags.where('tripId').equals(trip.id).toArray()).filter((b) => b.name === 'Suitcase');
    const navy = await addOccasionItem(db, wedding.id, { kind: 'master', masterItemId: 'item-tshirt', description: 'Navy linen, Hugo Boss' }, fresh());
    const fascinator = await addOccasionItem(db, wedding.id, { kind: 'one-off', name: 'Fascinator', categoryId: 'cat-clothes', description: 'Sage green' }, fresh());
    const cream = await addOccasionItem(db, dinner.id, { kind: 'master', masterItemId: 'item-tshirt', description: 'Cream polo' }, fresh());
    await saveItemDetails(db, navy.id, { quantity: 1, bagId: suitcase.id, toBuy: true, note: 'Iron it' }, LATER);
    await setItemPacked(db, navy.id, true, LATER);
    await setItemPacked(db, fascinator.id, true, LATER);
    const cancelled = await addOccasion(db, trip.id, { ...weddingDraft, name: 'Cancelled' }, fresh());
    await addOccasionItem(db, cancelled.id, { kind: 'master', masterItemId: 'item-swimsuit', description: 'Red' }, fresh());
    await deleteOccasion(db, cancelled.id, LATER);
    return { trip, wedding, dinner, navy, fascinator, cream, suitcase };
  }
  const dup = (tripId: string) => duplicateTripInDb(db, tripId, { name: 'Copy', startDate: '2027-07-08', endDate: '2027-07-15' }, fresh());

  it('copies the live occasions with their dates moved by the same number of days as the start date', async () => {
    await freshDb();
    const { trip } = await weddingTripPacked();
    const copy = await dup(trip.id); // the start moves a week later
    const copied = sortOccasions(await occasionsOf(copy.id));
    expect(copied.map((o) => [o.name, o.date, o.time, o.note])).toEqual([
      ['Wedding', '2027-07-10', '15:00', 'Garden'],
      ['Dinner', '2027-07-12', null, ''],
    ]);
  });

  it('copies occasion items to the copied occasions, with their descriptions, and as separate lines from the generic ones', async () => {
    await freshDb();
    const { trip } = await weddingTripPacked();
    const copy = await dup(trip.id);
    const copiedOccasions = await occasionsOf(copy.id);
    const idOf = (name: string) => copiedOccasions.find((o) => o.name === name)!.id;
    const live = await liveItemsOf(copy.id);
    expect(shirtsFor(idOf('Wedding'), live).map((i) => i.occasionDescription)).toEqual(['Navy linen, Hugo Boss']);
    expect(shirtsFor(idOf('Dinner'), live).map((i) => i.occasionDescription)).toEqual(['Cream polo']);
    expect(live.filter((i) => i.occasionId === idOf('Wedding')).map((i) => i.name).sort()).toEqual(['Fascinator', 'T-shirt']);
    expect(await genericShirts(copy.id)).toHaveLength(1);
    expect(live.filter((i) => i.name === 'T-shirt')).toHaveLength(3);
  });

  it('clears ticks and to-buy on occasion items, and marks the ones with a bag touched', async () => {
    await freshDb();
    const { trip } = await weddingTripPacked();
    const copy = await dup(trip.id);
    const live = await liveItemsOf(copy.id);
    const navy = live.find((i) => i.occasionDescription === 'Navy linen, Hugo Boss')!;
    const bags = await db.bags.where('tripId').equals(copy.id).toArray();
    expect(navy).toMatchObject({ packed: false, toBuy: false, note: 'Iron it', bagId: bags.find((b) => b.name === 'Suitcase')!.id, touched: true });
    expect(live.find((i) => i.occasionDescription === 'Sage green')).toMatchObject({ packed: false, bagId: null, touched: false });
  });

  it('leaves out an occasion that was deleted, and its items', async () => {
    await freshDb();
    const { trip } = await weddingTripPacked();
    const copy = await dup(trip.id);
    expect((await occasionsOf(copy.id)).map((o) => o.name).sort()).toEqual(['Dinner', 'Wedding']);
    expect((await itemsOf(copy.id)).some((i) => i.occasionDescription === 'Red')).toBe(false);
  });

  it('leaves the source trip’s occasions and items exactly as they were', async () => {
    await freshDb();
    const { trip } = await weddingTripPacked();
    const before = { occasions: await occasionsOf(trip.id), items: await itemsOf(trip.id) };
    await dup(trip.id);
    expect(await occasionsOf(trip.id)).toEqual(before.occasions);
    expect(await itemsOf(trip.id)).toEqual(before.items);
  });

  it('rule 8: on the copy, switching a tag off keeps a bagged occasion item and leaves occasion items alone', async () => {
    await freshDb();
    const { trip } = await weddingTripPacked();
    const copy = await dup(trip.id);
    await editTrip(db, copy.id, { ...skiTrip, name: 'Copy', startDate: '2027-07-08', endDate: '2027-07-15', activeTagIds: [] }, fresh());
    const live = await liveItemsOf(copy.id);
    expect(live.some((i) => i.occasionDescription === 'Navy linen, Hugo Boss')).toBe(true);
    expect(live.some((i) => i.occasionDescription === 'Cream polo')).toBe(true);
  });

  it('an empty occasion is copied too', async () => {
    await freshDb();
    const trip = await tripWith();
    await addOccasion(db, trip.id, { ...weddingDraft, name: 'Drinks', date: '2027-07-02' }, fresh());
    const copy = await dup(trip.id);
    expect((await occasionsOf(copy.id)).map((o) => [o.name, o.date])).toEqual([['Drinks', '2027-07-09']]);
    expect(await occasionsOf(trip.id)).toHaveLength(1);
  });
});

describe('occasion draft defaults', () => {
  it('the form starts on a given date with nothing else filled in', () => {
    expect(emptyOccasionDraft('2027-07-01')).toEqual({ name: '', date: '2027-07-01', time: '', note: '' });
  });
});
