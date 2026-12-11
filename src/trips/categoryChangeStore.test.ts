// Rule 22 (SPEC.md): changing a line's category on a trip, and the Masterfile
// question. Run against a real (fake-indexeddb) database, through the same
// store functions the trip item sheet calls. Uses src/test/categoryFixture.ts,
// whose names are the ones the project owner asked for.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { replaceAllData } from '../backup/importBackup';
import { BaggageControlDB } from '../db/db';
import type { Trip, TripItem } from '../db/types';
import { draftFromItem, updateMasterItem } from '../masterfile/edit';
import { moveMasterItemToCategoryInDb } from '../masterfile/store';
import type { RuleContext } from '../rules/context';
import { buildPackingView, NO_PACKING_FILTER } from '../rules/packingView';
import { categoryRecords } from '../test/categoryFixture';
import { LATER, NOW } from '../test/fixture';
import { draftFromTrip, emptyTripDraft, type TripDraft } from './draft';
import { addItemsToTrip, masterItemToOffer, saveItemDetails } from './itemStore';
import { addOccasion, addOccasionItem } from './occasionStore';
import { createTrip, duplicateTripInDb, editTrip } from './store';

let n = 0;
let db: BaggageControlDB;
async function freshDb() {
  db = new BaggageControlDB(`category-change-test-${++n}`);
  await replaceAllData(db, categoryRecords());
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

// Power bank has no tags, so it joins every trip. Ski goggles has the Ski tag.
const skiWeek: TripDraft = { ...emptyTripDraft('2027-03-01'), name: 'Ski week', activeTagIds: ['tag-ski'] };
const skiWeekTwo: TripDraft = { ...skiWeek, name: 'Second ski week' };

let tripsMade = 0;
async function tripWith(draft: TripDraft): Promise<Trip> {
  return (await createTrip(db, draft, ids(`trip${++tripsMade}`))).trip;
}

const itemsOf = (tripId: string) => db.tripItems.where('tripId').equals(tripId).toArray();
/** The ordinary line for an item: linked to the masterfile and not an occasion item. */
const ordinary = async (tripId: string, name: string): Promise<TripItem> =>
  (await itemsOf(tripId)).find((i) => i.name === name && i.masterItemId !== null && i.occasionId === null)!;
const liveNames = async (tripId: string) => (await itemsOf(tripId)).filter((i) => i.deletedAt === null).map((i) => i.name).sort();
const master = (id: string) => db.masterItems.get(id);
const details = (over: Partial<Parameters<typeof saveItemDetails>[2]> = {}) => ({ quantity: 1, bagId: null, toBuy: false, note: '', ...over });

describe('changing a line’s category on a trip (rule 22)', () => {
  it('changes that line on that trip only: the other trip, the other lines and the masterfile stay as they were', async () => {
    await freshDb();
    const first = await tripWith(skiWeek);
    const second = await tripWith(skiWeekTwo);
    const mastersBefore = await db.masterItems.toArray();
    const secondBefore = await itemsOf(second.id);
    const goggles = await ordinary(first.id, 'Ski goggles');
    const bank = await ordinary(first.id, 'Power bank');
    expect(bank.categoryId).toBe('cat-tech');

    const saved = await saveItemDetails(db, bank.id, details({ categoryId: 'cat-docs' }), LATER);

    expect(saved.categoryId).toBe('cat-docs');
    expect(await db.tripItems.get(bank.id)).toEqual(saved);
    expect(await db.tripItems.get(goggles.id)).toEqual(goggles); // another line on the same trip
    expect(await itemsOf(second.id)).toEqual(secondBefore); // the same item on another trip
    expect((await ordinary(second.id, 'Power bank')).categoryId).toBe('cat-tech');
    expect(await db.masterItems.toArray()).toEqual(mastersBefore); // the masterfile
  });

  it('marks the line touched, but only a real change does', async () => {
    await freshDb();
    const trip = await tripWith(skiWeek);
    const bank = await ordinary(trip.id, 'Power bank');
    const goggles = await ordinary(trip.id, 'Ski goggles');
    expect([bank.touched, goggles.touched]).toEqual([false, false]);

    expect(await saveItemDetails(db, bank.id, details({ categoryId: 'cat-docs' }), LATER)).toMatchObject({ touched: true, updatedAt: LATER });

    // Saving a line with the category it already has changes nothing and does not touch it.
    const same = await saveItemDetails(db, goggles.id, details({ categoryId: goggles.categoryId }), LATER);
    expect(same).toEqual(goggles);
    expect(await db.tripItems.get(goggles.id)).toMatchObject({ touched: false, updatedAt: NOW });
    // And so does a save from a sheet that does not send a category at all.
    expect(await saveItemDetails(db, goggles.id, details(), LATER)).toEqual(goggles);
  });

  it('survives turning the tag off (rule 4), where an unchanged line goes', async () => {
    await freshDb();
    const first = await tripWith(skiWeek);
    const second = await tripWith(skiWeekTwo);
    const changed = await ordinary(first.id, 'Ski goggles');
    await saveItemDetails(db, changed.id, details({ categoryId: 'cat-tech' }), LATER);

    await editTrip(db, first.id, { ...skiWeek, activeTagIds: [] }, ids('off-first', LATER));
    await editTrip(db, second.id, { ...skiWeekTwo, activeTagIds: [] }, ids('off-second', LATER));

    expect(await liveNames(first.id)).toContain('Ski goggles');
    expect(await db.tripItems.get(changed.id)).toMatchObject({ categoryId: 'cat-tech', deletedAt: null });
    // The same item, untouched on the other trip, is removed as rule 4 always did.
    expect(await liveNames(second.id)).not.toContain('Ski goggles');
  });

  it.each([
    ['an archived category', 'cat-docs', { archived: true }],
    ['a deleted category', 'cat-docs', { deletedAt: NOW }],
  ])('does not accept %s, and writes nothing, not even the rest of the sheet', async (_label, categoryId, change) => {
    await freshDb();
    const trip = await tripWith(skiWeek);
    const bank = await ordinary(trip.id, 'Power bank');
    await db.categories.put({ ...(await db.categories.get(categoryId))!, ...change });

    await expect(saveItemDetails(db, bank.id, details({ quantity: 3, note: 'Black', categoryId }), LATER)).rejects.toThrow('Choose a category.');
    expect(await db.tripItems.get(bank.id)).toEqual(bank);
  });

  it('does not accept a category that does not exist', async () => {
    await freshDb();
    const trip = await tripWith(skiWeek);
    const bank = await ordinary(trip.id, 'Power bank');
    await expect(saveItemDetails(db, bank.id, details({ categoryId: 'cat-nowhere' }), LATER)).rejects.toThrow('Choose a category.');
    expect(await db.tripItems.get(bank.id)).toEqual(bank);
  });

  it('lets a line that sits in an archived category be saved while it stays there (rule 20)', async () => {
    await freshDb();
    const trip = await tripWith(skiWeek);
    const bank = await ordinary(trip.id, 'Power bank');
    await db.categories.put({ ...(await db.categories.get('cat-tech'))!, archived: true });

    const saved = await saveItemDetails(db, bank.id, details({ quantity: 2, categoryId: 'cat-tech' }), LATER);
    expect(saved).toMatchObject({ categoryId: 'cat-tech', quantity: 2 });
  });

  it('works for a one-off line and for an occasion item, and each is marked touched', async () => {
    await freshDb();
    const trip = await tripWith(skiWeek);
    await addItemsToTrip(db, trip.id, { masterIds: [], oneOffs: [{ name: 'Power bank', categoryId: 'cat-docs' }] }, ids('one'));
    const oneOff = (await itemsOf(trip.id)).find((i) => i.masterItemId === null)!;
    const occasion = await addOccasion(db, trip.id, { name: 'Wedding', date: '2027-03-02', time: '', note: '' }, ids('occ'));
    const occasionItem = await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-power-bank', description: 'Spare' }, ids('oi'));
    const ordinaryBank = await ordinary(trip.id, 'Power bank');

    const savedOneOff = await saveItemDetails(db, oneOff.id, details({ categoryId: 'cat-ski' }), LATER);
    const savedOccasion = await saveItemDetails(db, occasionItem.id, details({ categoryId: 'cat-docs', description: 'Spare' }), LATER);

    expect(savedOneOff).toMatchObject({ categoryId: 'cat-ski', masterItemId: null, touched: true });
    expect(savedOccasion).toMatchObject({ categoryId: 'cat-docs', occasionId: occasion.id, occasionDescription: 'Spare', touched: true });
    // The ordinary line for the same item is not changed by either.
    expect(await db.tripItems.get(ordinaryBank.id)).toEqual(ordinaryBank);
  });

  it('moves the line into its new category on the Packing tab at once, in its alphabetical place', async () => {
    await freshDb();
    // A beach trip across borders: Passport (Documents and essentials), Power bank (Tech and chargers),
    // Swim shorts (Peptides and injection kit).
    const trip = await tripWith({ ...emptyTripDraft('2027-07-01'), name: 'Beach week', crossingBorders: true, activeTagIds: ['tag-beach'] });
    await saveItemDetails(db, (await ordinary(trip.id, 'Swim shorts')).id, details({ categoryId: 'cat-docs' }), LATER);
    await saveItemDetails(db, (await ordinary(trip.id, 'Power bank')).id, details({ categoryId: 'cat-docs' }), LATER);

    const groups = buildPackingView({
      mode: 'category',
      flying: false,
      categories: await db.categories.toArray(),
      masterItems: await db.masterItems.toArray(),
      bags: [],
      items: await itemsOf(trip.id),
      filter: NO_PACKING_FILTER,
      hideTicked: false,
      lingering: new Set(),
    });
    expect(groups.map((g) => g.title)).toEqual(['Documents and essentials']);
    // Power bank arrived after Swim shorts, but sits between Passport and Swim shorts, not at the end.
    expect(groups[0].lines.map((l) => l.name)).toEqual(['Passport', 'Power bank', 'Swim shorts']);
  });
});

describe('the Masterfile question (rule 22)', () => {
  it('is asked for an ordinary line whose master item is not archived', async () => {
    await freshDb();
    const trip = await tripWith(skiWeek);
    const bank = await ordinary(trip.id, 'Power bank');
    await saveItemDetails(db, bank.id, details({ categoryId: 'cat-docs' }), LATER);
    expect((await masterItemToOffer(db, bank.id, 'cat-docs'))?.id).toBe('item-power-bank');
  });

  it('is never asked for a one-off line or an occasion item', async () => {
    await freshDb();
    const trip = await tripWith(skiWeek);
    await addItemsToTrip(db, trip.id, { masterIds: [], oneOffs: [{ name: 'Power bank', categoryId: 'cat-tech' }] }, ids('one'));
    const oneOff = (await itemsOf(trip.id)).find((i) => i.masterItemId === null)!;
    const occasion = await addOccasion(db, trip.id, { name: 'Wedding', date: '2027-03-02', time: '', note: '' }, ids('occ'));
    const occasionItem = await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-power-bank', description: '' }, ids('oi'));

    expect(await masterItemToOffer(db, oneOff.id, 'cat-docs')).toBeNull();
    expect(await masterItemToOffer(db, occasionItem.id, 'cat-docs')).toBeNull();
  });

  it('is not asked when the master item is archived or deleted, or is already in that category', async () => {
    await freshDb();
    const trip = await tripWith(skiWeek);
    const bank = await ordinary(trip.id, 'Power bank');
    expect(await masterItemToOffer(db, bank.id, 'cat-tech')).toBeNull(); // already there

    const power = (await master('item-power-bank'))!;
    await db.masterItems.put({ ...power, archived: true });
    expect(await masterItemToOffer(db, bank.id, 'cat-docs')).toBeNull();
    await db.masterItems.put({ ...power, deletedAt: NOW });
    expect(await masterItemToOffer(db, bank.id, 'cat-docs')).toBeNull();
    expect(await masterItemToOffer(db, 'no-such-line', 'cat-docs')).toBeNull();
  });

  it('No: changing Power bank to Documents and essentials on one trip leaves the masterfile and every other trip alone', async () => {
    await freshDb();
    const test = await tripWith(skiWeek);
    const other = await tripWith(skiWeekTwo);
    const mastersBefore = await db.masterItems.toArray();
    const otherBefore = await itemsOf(other.id);
    const bank = await ordinary(test.id, 'Power bank');

    await saveItemDetails(db, bank.id, details({ categoryId: 'cat-docs' }), LATER);
    expect(await masterItemToOffer(db, bank.id, 'cat-docs')).not.toBeNull(); // the question is asked...
    // ...and No is simply not calling moveMasterItemToCategoryInDb.

    expect((await db.tripItems.get(bank.id))?.categoryId).toBe('cat-docs');
    expect(await db.masterItems.toArray()).toEqual(mastersBefore);
    expect((await master('item-power-bank'))?.categoryId).toBe('cat-tech');
    expect(await itemsOf(other.id)).toEqual(otherBefore);
    // A new trip still starts with Power bank where the masterfile has it.
    const fresh = await tripWith({ ...skiWeek, name: 'Third ski week' });
    expect((await ordinary(fresh.id, 'Power bank')).categoryId).toBe('cat-tech');
  });

  it('Yes: changing Ski goggles to another category moves the master item too, and no existing trip changes', async () => {
    await freshDb();
    const test = await tripWith(skiWeek);
    const other = await tripWith(skiWeekTwo);
    const otherBefore = await itemsOf(other.id);
    const goggles = await ordinary(test.id, 'Ski goggles');
    expect(goggles.categoryId).toBe('cat-ski');
    const before = (await master('item-ski-goggles'))!;

    await saveItemDetails(db, goggles.id, details({ categoryId: 'cat-tech' }), LATER);
    const offered = await masterItemToOffer(db, goggles.id, 'cat-tech');
    expect(offered?.id).toBe('item-ski-goggles');
    const moved = await moveMasterItemToCategoryInDb(db, offered!.id, 'cat-tech', LATER);

    // The master item is now in the new category, at the end of it, and nothing else about it changed.
    expect(moved).toMatchObject({ categoryId: 'cat-tech', order: 2, updatedAt: LATER });
    expect({ ...moved, categoryId: before.categoryId, order: before.order, updatedAt: before.updatedAt }).toEqual(before);
    expect(await master('item-ski-goggles')).toEqual(moved);
    // This trip's line stays where the user put it. The other trip, made before, is unchanged (rule 2).
    expect((await db.tripItems.get(goggles.id))?.categoryId).toBe('cat-tech');
    expect(await itemsOf(other.id)).toEqual(otherBefore);
    expect((await ordinary(other.id, 'Ski goggles')).categoryId).toBe('cat-ski');
    // A new Ski trip starts with Ski goggles in the new category.
    const fresh = await tripWith({ ...skiWeek, name: 'Third ski week' });
    expect((await ordinary(fresh.id, 'Ski goggles')).categoryId).toBe('cat-tech');
  });

  it('Yes does exactly what editing the item in the Masterfile does, because it uses the same edit code', async () => {
    await freshDb();
    const all = await db.masterItems.toArray();
    const power = all.find((m) => m.id === 'item-power-bank')!;
    const expected = updateMasterItem(power, { ...draftFromItem(power), categoryId: 'cat-docs' }, all, LATER);

    expect(await moveMasterItemToCategoryInDb(db, 'item-power-bank', 'cat-docs', LATER)).toEqual(expected);
    expect(expected.order).toBe(2); // Passport is 1 in Documents and essentials, so it goes at the end
  });

  it('Yes writes nothing when the master item was archived or deleted in the meantime', async () => {
    await freshDb();
    const power = (await master('item-power-bank'))!;
    for (const change of [{ archived: true }, { deletedAt: NOW }]) {
      await db.masterItems.put({ ...power, ...change });
      const before = await db.masterItems.toArray();
      await expect(moveMasterItemToCategoryInDb(db, 'item-power-bank', 'cat-docs', LATER)).rejects.toThrow('That item is no longer in the masterfile.');
      expect(await db.masterItems.toArray()).toEqual(before);
    }
    await expect(moveMasterItemToCategoryInDb(db, 'no-such-item', 'cat-docs', LATER)).rejects.toThrow('That item is no longer in the masterfile.');
  });

  it('Yes writes nothing when the category was archived in the meantime (rule 20)', async () => {
    await freshDb();
    await db.categories.put({ ...(await db.categories.get('cat-docs'))!, archived: true });
    const before = await db.masterItems.toArray();
    await expect(moveMasterItemToCategoryInDb(db, 'item-power-bank', 'cat-docs', LATER)).rejects.toThrow('Choose a category.');
    expect(await db.masterItems.toArray()).toEqual(before);
  });

  it('Yes to a category the master item is already in changes nothing', async () => {
    await freshDb();
    const before = await db.masterItems.toArray();
    const same = await moveMasterItemToCategoryInDb(db, 'item-power-bank', 'cat-tech', LATER);
    expect(same.updatedAt).toBe(NOW);
    expect(await db.masterItems.toArray()).toEqual(before);
  });
});

describe('duplicating a trip with a changed category (rule 8)', () => {
  // Ski goggles (Ski tag) and Swim shorts (Beach tag) both join a trip with the Ski and Beach tags. Power bank has no tag.
  const skiAndBeach: TripDraft = { ...emptyTripDraft('2027-03-01'), name: 'Ski and beach', activeTagIds: ['tag-ski', 'tag-beach'] };
  const copyOptions = { name: 'Ski and beach (copy)', startDate: '2027-08-01', endDate: '2027-08-08' };

  it('the copy keeps the line that was moved to another category when the tag is switched off, and still drops an unchanged one', async () => {
    await freshDb();
    const source = await tripWith(skiAndBeach);
    const goggles = await ordinary(source.id, 'Ski goggles');
    await saveItemDetails(db, goggles.id, details({ categoryId: 'cat-tech' }), LATER);
    // Nothing on the source trip has a bag, so the category is the only thing that sets the moved line apart.
    expect((await itemsOf(source.id)).filter((i) => i.bagId !== null)).toEqual([]);

    const copy = await duplicateTripInDb(db, source.id, copyOptions, ids('dup', LATER));
    const copiedGoggles = await ordinary(copy.id, 'Ski goggles');
    expect(copiedGoggles).toMatchObject({ categoryId: 'cat-tech', touched: true, packed: false, bagId: null });
    // The line that was not moved starts untouched on the copy, as before.
    expect(await ordinary(copy.id, 'Swim shorts')).toMatchObject({ categoryId: 'cat-peptides', touched: false });
    // The masterfile is as it was: only the line moved.
    expect((await master('item-ski-goggles'))?.categoryId).toBe('cat-ski');

    // Switch both tags off on the copy (rule 4): the moved line stays, the unchanged Beach line goes.
    await editTrip(db, copy.id, { ...draftFromTrip(copy), activeTagIds: [] }, ids('off-copy', LATER));
    expect(await liveNames(copy.id)).toEqual(['Power bank', 'Ski goggles']);
    expect(await db.tripItems.get(copiedGoggles.id)).toMatchObject({ categoryId: 'cat-tech', deletedAt: null });
  });

  it('without the category change the same line goes with its tag, so the change is what keeps it', async () => {
    await freshDb();
    const source = await tripWith(skiAndBeach);
    const copy = await duplicateTripInDb(db, source.id, copyOptions, ids('dup', LATER));
    expect((await ordinary(copy.id, 'Ski goggles')).touched).toBe(false);

    await editTrip(db, copy.id, { ...draftFromTrip(copy), activeTagIds: [] }, ids('off-copy', LATER));
    expect(await liveNames(copy.id)).toEqual(['Power bank']);
  });

  it('does not change the source trip, whose own moved line was already touched', async () => {
    await freshDb();
    const source = await tripWith(skiAndBeach);
    await saveItemDetails(db, (await ordinary(source.id, 'Ski goggles')).id, details({ categoryId: 'cat-tech' }), LATER);
    const before = await itemsOf(source.id);

    await duplicateTripInDb(db, source.id, copyOptions, ids('dup', LATER));
    expect(await itemsOf(source.id)).toEqual(before);
  });
});
