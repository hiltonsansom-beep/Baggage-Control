import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { replaceAllData } from '../backup/importBackup';
import { BaggageControlDB } from '../db/db';
import type { Trip } from '../db/types';
import { addableMasterItems } from '../rules/addToTrip';
import { packedCount } from '../rules/progress';
import type { RuleContext } from '../rules/context';
import { fixtureRecords, LATER, NOW } from '../test/fixture';
import { emptyTripDraft, type TripDraft } from './draft';
import { addItemsToTrip, removeItemFromTrip, saveItemDetails, saveOneOffToMasterfile, setItemPacked } from './itemStore';
import { createTrip, editTrip } from './store';
import { emptyDraft } from '../masterfile/edit';

let n = 0;
let db: BaggageControlDB;
async function freshDb() {
  db = new BaggageControlDB(`item-store-test-${++n}`);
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

const flyingSki: TripDraft = {
  ...emptyTripDraft('2027-03-01'),
  name: 'Ski week',
  flying: true,
  crossingBorders: true,
  activeTagIds: ['tag-ski'],
};
const beach: TripDraft = { ...emptyTripDraft('2027-07-01'), name: 'Beach week', activeTagIds: ['tag-beach'] };

const itemsOf = (tripId: string) => db.tripItems.where('tripId').equals(tripId).toArray();
const byName = async (tripId: string, name: string) => (await itemsOf(tripId)).find((i) => i.name === name)!;
const liveNames = async (tripId: string) => (await itemsOf(tripId)).filter((i) => i.deletedAt === null).map((i) => i.name).sort();

// Each trip gets its own id prefix, so two trips in one test never share ids.
let tripsMade = 0;
async function tripWith(draft: TripDraft): Promise<Trip> {
  return (await createTrip(db, draft, ids(`trip${++tripsMade}`))).trip;
}

describe('ticking (rule 3)', () => {
  it('ticking marks the line packed and touched', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const before = await byName(trip.id, 'Swimsuit');
    expect(before).toMatchObject({ packed: false, touched: false });

    await setItemPacked(db, before.id, true, LATER);
    expect(await db.tripItems.get(before.id)).toMatchObject({ packed: true, touched: true, updatedAt: LATER });
  });

  it('unticking undoes the tick but leaves the line touched', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const line = await byName(trip.id, 'Swimsuit');
    await setItemPacked(db, line.id, true, LATER);
    await setItemPacked(db, line.id, false, LATER);
    expect(await db.tripItems.get(line.id)).toMatchObject({ packed: false, touched: true });
  });

  it('ticking an already ticked line changes nothing', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const line = await byName(trip.id, 'Swimsuit');
    await setItemPacked(db, line.id, true, LATER);
    await setItemPacked(db, line.id, true, '2027-03-01T00:00:00.000Z');
    expect((await db.tripItems.get(line.id))!.updatedAt).toBe(LATER);
  });

  it('one tick per line whatever the quantity (rule 6)', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const line = await byName(trip.id, 'Swimsuit');
    await saveItemDetails(db, line.id, { quantity: 4, bagId: null, toBuy: false, note: '' }, LATER);
    await setItemPacked(db, line.id, true, LATER);
    expect(await db.tripItems.get(line.id)).toMatchObject({ packed: true, quantity: 4 });
    expect((await itemsOf(trip.id)).filter((i) => i.packed)).toHaveLength(1);
  });

  it('a ticked line survives turning its tag off, while untouched lines go (rule 4)', async () => {
    await freshDb();
    const trip = await tripWith(flyingSki);
    expect(await liveNames(trip.id)).toEqual(expect.arrayContaining(['Boarding pass', 'Ski socks']));
    await setItemPacked(db, (await byName(trip.id, 'Boarding pass')).id, true, LATER);

    await editTrip(db, trip.id, { ...flyingSki, flying: false, activeTagIds: [] }, ids('edit', LATER));
    const names = await liveNames(trip.id);
    expect(names).toContain('Boarding pass'); // ticked, so touched, so kept
    expect(names).not.toContain('Ski socks'); // untouched, so removed
  });

  it('refuses a line that has been removed from the trip', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const line = await byName(trip.id, 'Swimsuit');
    await removeItemFromTrip(db, line.id, LATER);
    await expect(setItemPacked(db, line.id, true, LATER)).rejects.toThrow('no longer on the trip');
    await expect(setItemPacked(db, 'missing', true, LATER)).rejects.toThrow('no longer on the trip');
  });
});

describe('the item sheet', () => {
  it.each([
    ['quantity', { quantity: 3, bagId: null, toBuy: false, note: '' }],
    ['to buy', { quantity: 1, bagId: null, toBuy: true, note: '' }],
    ['note', { quantity: 1, bagId: null, toBuy: false, note: 'The blue one' }],
  ])('changing the %s marks the line touched', async (_label, details) => {
    await freshDb();
    const trip = await tripWith(beach);
    const line = await byName(trip.id, 'Swimsuit');
    const saved = await saveItemDetails(db, line.id, details, LATER);
    expect(saved).toMatchObject({ ...details, touched: true, updatedAt: LATER });
    expect(await db.tripItems.get(line.id)).toEqual(saved);
  });

  it('changing the bag marks the line touched, and the bag can be cleared again', async () => {
    await freshDb();
    const trip = await tripWith(flyingSki);
    const [, , suitcase] = (await db.bags.where('tripId').equals(trip.id).sortBy('order'));
    const line = await byName(trip.id, 'Passport');

    const placed = await saveItemDetails(db, line.id, { quantity: 1, bagId: suitcase.id, toBuy: false, note: '' }, LATER);
    expect(placed).toMatchObject({ bagId: suitcase.id, touched: true });
    const cleared = await saveItemDetails(db, line.id, { quantity: 1, bagId: null, toBuy: false, note: '' }, LATER);
    expect(cleared.bagId).toBeNull();
  });

  it('saving without changing anything leaves the line untouched and unwritten', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const line = await byName(trip.id, 'Swimsuit');
    await saveItemDetails(db, line.id, { quantity: 1, bagId: null, toBuy: false, note: '   ' }, LATER);
    expect(await db.tripItems.get(line.id)).toEqual(line);
  });

  it('trims the note', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const line = await byName(trip.id, 'Swimsuit');
    const saved = await saveItemDetails(db, line.id, { quantity: 1, bagId: null, toBuy: false, note: '  Navy  ' }, LATER);
    expect(saved.note).toBe('Navy');
  });

  it.each([0, -2, 1.5, 1000, Number.NaN])('rejects quantity %s and writes nothing', async (quantity) => {
    await freshDb();
    const trip = await tripWith(beach);
    const line = await byName(trip.id, 'Swimsuit');
    await expect(saveItemDetails(db, line.id, { quantity, bagId: null, toBuy: true, note: 'x' }, LATER)).rejects.toThrow(/whole number from 1 to 999/);
    expect(await db.tripItems.get(line.id)).toEqual(line);
  });

  it('rejects a bag from another trip, a bag that does not exist and a bag that was deleted', async () => {
    await freshDb();
    const trip = await tripWith(flyingSki);
    const other = await tripWith({ ...flyingSki, name: 'Other trip' });
    const line = await byName(trip.id, 'Passport');
    const [otherBag] = await db.bags.where('tripId').equals(other.id).toArray();
    const [bag] = await db.bags.where('tripId').equals(trip.id).toArray();
    await db.bags.update(bag.id, { deletedAt: NOW });

    for (const bagId of [otherBag.id, 'nowhere', bag.id]) {
      await expect(saveItemDetails(db, line.id, { quantity: 1, bagId, toBuy: false, note: '' }, LATER)).rejects.toThrow('That bag is no longer on this trip.');
    }
    expect(await db.tripItems.get(line.id)).toEqual(line);
  });
});

describe('removing a line and adding it back (rule 5)', () => {
  it('Remove from trip sets deletedAt and removedByUser, and keeps the rest of the line', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const line = await byName(trip.id, 'Swimsuit');
    await removeItemFromTrip(db, line.id, LATER);
    expect(await db.tripItems.get(line.id)).toEqual({ ...line, deletedAt: LATER, removedByUser: true, updatedAt: LATER });
    expect(await liveNames(trip.id)).not.toContain('Swimsuit');
  });

  it('a line removed by the user is not put back when its tag is turned on again (rule 4)', async () => {
    await freshDb();
    const trip = await tripWith(beach); // Sunglasses are tagged Ski and Beach
    await removeItemFromTrip(db, (await byName(trip.id, 'Sunglasses')).id, LATER);
    await editTrip(db, trip.id, { ...beach, activeTagIds: ['tag-beach', 'tag-ski'] }, ids('edit', LATER));
    expect(await liveNames(trip.id)).not.toContain('Sunglasses');
  });

  it('shows up in Add to trip as removed earlier, and Add to trip brings back the same line with both flags cleared', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const line = await byName(trip.id, 'Swimsuit');
    await saveItemDetails(db, line.id, { quantity: 2, bagId: null, toBuy: false, note: 'Red' }, LATER);
    await removeItemFromTrip(db, line.id, LATER);

    const masterItems = await db.masterItems.toArray();
    const addable = addableMasterItems(masterItems, await itemsOf(trip.id));
    expect(addable.find((a) => a.master.name === 'Swimsuit')?.removedEarlier).toBe(true);

    const counts = await addItemsToTrip(db, trip.id, { masterIds: [line.masterItemId!] }, ids('add', '2027-04-01T00:00:00.000Z'));
    expect(counts).toEqual({ added: 0, revived: 1, oneOffs: 0 });
    // No second line was made for the item: the removed one came back.
    expect((await itemsOf(trip.id)).filter((i) => i.masterItemId === line.masterItemId)).toHaveLength(1);
    expect(await db.tripItems.get(line.id)).toMatchObject({
      deletedAt: null,
      removedByUser: false,
      touched: true,
      quantity: 2,
      note: 'Red',
      updatedAt: '2027-04-01T00:00:00.000Z',
    });
    expect(await liveNames(trip.id)).toContain('Swimsuit');
  });

  it('rule 5: a ticked line that is removed and added back returns unticked, with quantity and note kept, and the trip count agrees', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const line = await byName(trip.id, 'Swimsuit');
    await saveItemDetails(db, line.id, { quantity: 2, bagId: null, toBuy: true, note: 'Red' }, LATER);
    await setItemPacked(db, line.id, true, LATER);
    const liveLines = async () => (await itemsOf(trip.id)).filter((i) => i.deletedAt === null);
    const total = (await liveLines()).length;
    expect(packedCount(await liveLines())).toEqual({ packed: 1, total });

    await removeItemFromTrip(db, line.id, LATER);
    expect(packedCount(await liveLines())).toEqual({ packed: 0, total: total - 1 });

    await addItemsToTrip(db, trip.id, { masterIds: [line.masterItemId!] }, ids('add', '2027-04-01T00:00:00.000Z'));
    expect(await db.tripItems.get(line.id)).toMatchObject({ packed: false, deletedAt: null, removedByUser: false, quantity: 2, note: 'Red', toBuy: true, touched: true });
    expect(packedCount(await liveLines())).toEqual({ packed: 0, total }); // back in the total, and needs packing again
  });

  it('the returned line is touched, so turning its tag off afterwards keeps it', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const line = await byName(trip.id, 'Swimsuit');
    await removeItemFromTrip(db, line.id, LATER);
    await addItemsToTrip(db, trip.id, { masterIds: [line.masterItemId!] }, ids('add', LATER));
    await editTrip(db, trip.id, { ...beach, activeTagIds: [] }, ids('edit', LATER));
    expect(await liveNames(trip.id)).toContain('Swimsuit');
  });

  it('a line a tag switch removed comes back through Add to trip too', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    await editTrip(db, trip.id, { ...beach, activeTagIds: [] }, ids('edit', LATER)); // Swimsuit is untouched, so it goes
    const line = await byName(trip.id, 'Swimsuit');
    expect(line).toMatchObject({ deletedAt: LATER, removedByUser: false });
    await addItemsToTrip(db, trip.id, { masterIds: [line.masterItemId!] }, ids('add', LATER));
    expect(await db.tripItems.get(line.id)).toMatchObject({ deletedAt: null, touched: true });
  });

  it('refuses to remove a line twice', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const line = await byName(trip.id, 'Swimsuit');
    await removeItemFromTrip(db, line.id, LATER);
    await expect(removeItemFromTrip(db, line.id, LATER)).rejects.toThrow('no longer on the trip');
  });
});

describe('Add to trip', () => {
  it('adds chosen master items as new lines that are touched from the start, including default-off ones', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    expect(await liveNames(trip.id)).not.toContain('Umbrella');

    const counts = await addItemsToTrip(db, trip.id, { masterIds: ['item-umbrella', 'item-passport'] }, ids('add', LATER));
    expect(counts).toEqual({ added: 2, revived: 0, oneOffs: 0 });
    for (const name of ['Umbrella', 'Passport']) {
      expect(await byName(trip.id, name)).toMatchObject({ touched: true, packed: false, quantity: 1, bagId: null, deletedAt: null, createdAt: LATER });
    }
  });

  it('a line added by hand survives its tag being switched off (rule 3), where an auto-filled one does not', async () => {
    await freshDb();
    const trip = await tripWith({ ...beach, activeTagIds: [] });
    await addItemsToTrip(db, trip.id, { masterIds: ['item-ski-socks'] }, ids('add', LATER));
    await editTrip(db, trip.id, { ...beach, activeTagIds: ['tag-ski'] }, ids('on', LATER));
    await editTrip(db, trip.id, { ...beach, activeTagIds: [] }, ids('off', LATER));
    expect(await liveNames(trip.id)).toContain('Ski socks');
  });

  it('skips archived items and items already on the trip', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const before = (await itemsOf(trip.id)).length;
    const counts = await addItemsToTrip(db, trip.id, { masterIds: ['item-old-hat', 'item-swimsuit'] }, ids('add', LATER));
    expect(counts).toEqual({ added: 0, revived: 0, oneOffs: 0 });
    expect(await itemsOf(trip.id)).toHaveLength(before);
  });

  it('adds a one-off line with a name and a category, touched from the start', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const counts = await addItemsToTrip(db, trip.id, { masterIds: [], oneOffs: [{ name: ' Beach tent ', categoryId: 'cat-clothes' }] }, ids('add', LATER));
    expect(counts).toEqual({ added: 0, revived: 0, oneOffs: 1 });
    expect(await byName(trip.id, 'Beach tent')).toMatchObject({
      masterItemId: null,
      categoryId: 'cat-clothes',
      quantity: 1,
      touched: true,
      packLast: false,
      keepInCabin: false,
      deletedAt: null,
    });
  });

  it('adds master items and one-offs in one go', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const counts = await addItemsToTrip(
      db,
      trip.id,
      { masterIds: ['item-umbrella'], oneOffs: [{ name: 'Beach tent', categoryId: 'cat-clothes' }, { name: 'Cool box', categoryId: 'cat-wash' }] },
      ids('add', LATER),
    );
    expect(counts).toEqual({ added: 1, revived: 0, oneOffs: 2 });
  });

  it('writes nothing at all when a one-off is not valid', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const before = await itemsOf(trip.id);
    await expect(addItemsToTrip(db, trip.id, { masterIds: ['item-umbrella'], oneOffs: [{ name: '  ', categoryId: 'cat-clothes' }] }, ids('add', LATER))).rejects.toThrow('Give the item a name.');
    await expect(addItemsToTrip(db, trip.id, { masterIds: ['item-umbrella'], oneOffs: [{ name: 'Tent', categoryId: 'cat-gone' }] }, ids('add', LATER))).rejects.toThrow('Choose a category.');
    expect(await itemsOf(trip.id)).toEqual(before);
  });

  it('refuses a trip that has been deleted', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    await db.trips.update(trip.id, { deletedAt: LATER });
    await expect(addItemsToTrip(db, trip.id, { masterIds: ['item-umbrella'] }, ids('add', LATER))).rejects.toThrow('This trip no longer exists.');
  });
});

describe('saving a one-off to the masterfile (rule 12)', () => {
  const draft = { ...emptyDraft('cat-docs'), name: 'Beach shelter', tagIds: ['tag-beach'], defaultOn: false, packLast: true, keepInCabin: true };

  async function oneOffTent() {
    await freshDb();
    const trip = await tripWith(beach);
    await addItemsToTrip(db, trip.id, { masterIds: [], oneOffs: [{ name: 'Beach tent', categoryId: 'cat-clothes' }] }, ids('oo', LATER));
    return { trip, tent: await byName(trip.id, 'Beach tent') };
  }

  it('creates a master item with the chosen category, tags and flags, at the end of its category', async () => {
    const { tent } = await oneOffTent();
    const master = await saveOneOffToMasterfile(db, tent.id, draft, ids('master', LATER));
    expect(await db.masterItems.get(master.id)).toMatchObject({
      name: 'Beach shelter',
      categoryId: 'cat-docs',
      tagIds: ['tag-beach'],
      defaultOn: false,
      packLast: true,
      keepInCabin: true,
      archived: false,
      deletedAt: null,
      order: 3, // Documents already holds orders 1 and 2
    });
  });

  it('links the trip line to the new master item, and the line takes its name, category and flags', async () => {
    const { tent } = await oneOffTent();
    const master = await saveOneOffToMasterfile(db, tent.id, draft, ids('master', LATER));
    expect(await db.tripItems.get(tent.id)).toMatchObject({
      masterItemId: master.id,
      name: 'Beach shelter',
      categoryId: 'cat-docs',
      packLast: true,
      keepInCabin: true,
      touched: true,
    });
  });

  it('keeps the line’s own quantity, note, bag and tick', async () => {
    const { tent } = await oneOffTent();
    await saveItemDetails(db, tent.id, { quantity: 2, bagId: null, toBuy: true, note: 'Blue' }, LATER);
    await setItemPacked(db, tent.id, true, LATER);
    await saveOneOffToMasterfile(db, tent.id, draft, ids('master', LATER));
    expect(await db.tripItems.get(tent.id)).toMatchObject({ quantity: 2, toBuy: true, note: 'Blue', packed: true });
  });

  it('afterwards the item is part of the masterfile: it is no longer a one-off, and is not offered by Add to trip while it is on the trip', async () => {
    const { trip, tent } = await oneOffTent();
    const master = await saveOneOffToMasterfile(db, tent.id, draft, ids('master', LATER));
    expect(addableMasterItems(await db.masterItems.toArray(), await itemsOf(trip.id)).map((a) => a.master.id)).not.toContain(master.id);
    await expect(saveOneOffToMasterfile(db, tent.id, draft, ids('again', LATER))).rejects.toThrow('already linked to the masterfile');
  });

  it('refuses a line that comes from the masterfile', async () => {
    await freshDb();
    const trip = await tripWith(beach);
    const swimsuit = await byName(trip.id, 'Swimsuit');
    await expect(saveOneOffToMasterfile(db, swimsuit.id, draft, ids('x', LATER))).rejects.toThrow('already linked to the masterfile');
  });

  it('writes nothing when the draft is not valid', async () => {
    const { tent } = await oneOffTent();
    const masters = await db.masterItems.count();
    await expect(saveOneOffToMasterfile(db, tent.id, { ...draft, name: ' ' }, ids('m', LATER))).rejects.toThrow('Give the item a name.');
    await expect(saveOneOffToMasterfile(db, tent.id, { ...draft, categoryId: 'cat-gone' }, ids('m', LATER))).rejects.toThrow('Choose a category.');
    expect(await db.masterItems.count()).toBe(masters);
    expect((await db.tripItems.get(tent.id))!.masterItemId).toBeNull();
  });
});
