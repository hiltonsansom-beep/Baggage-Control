// Rule 25 (SPEC.md): renaming a one-off line on a trip, one-off occasion items included. Run against a
// real (fake-indexeddb) database, through the same store functions the trip item sheet calls. Uses
// src/test/categoryFixture.ts, whose names are the ones the project owner asked for. The one-off lines
// here are made only for these tests.
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { replaceAllData } from '../backup/importBackup';
import { BaggageControlDB } from '../db/db';
import type { Trip, TripItem } from '../db/types';
import { choosableCategories } from '../masterfile/categoryManagement';
import { MAX_NAME_LENGTH } from '../masterfile/edit';
import { saveToMasterfileDraft } from '../rules/addToTrip';
import { canRenameLine } from '../rules/itemDetails';
import { occasionItemsOf } from '../rules/occasions';
import type { RuleContext } from '../rules/context';
import { buildPackingView, NO_PACKING_FILTER, type PackingMode } from '../rules/packingView';
import { categoryRecords } from '../test/categoryFixture';
import { LATER, NOW } from '../test/fixture';
import { emptyTripDraft, type TripDraft } from './draft';
import { addItemsToTrip, saveItemDetails, saveOneOffToMasterfile } from './itemStore';
import { addOccasion, addOccasionItem } from './occasionStore';
import { createTrip, duplicateTripInDb } from './store';

let n = 0;
let db: BaggageControlDB;
async function freshDb() {
  db = new BaggageControlDB(`rename-test-${++n}`);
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

let tripsMade = 0;
async function tripWith(draft: TripDraft = skiWeek): Promise<Trip> {
  return (await createTrip(db, draft, ids(`trip${++tripsMade}`))).trip;
}

const itemsOf = (tripId: string) => db.tripItems.where('tripId').equals(tripId).toArray();
const named = async (tripId: string, name: string): Promise<TripItem> => (await itemsOf(tripId)).find((i) => i.name === name && i.deletedAt === null)!;
const details = (over: Partial<Parameters<typeof saveItemDetails>[2]> = {}) => ({ quantity: 1, bagId: null, toBuy: false, note: '', ...over });

/** A one-off line, added by hand as Add to trip does. */
let oneOffsMade = 0;
async function addOneOff(tripId: string, name: string, categoryId = 'cat-tech'): Promise<TripItem> {
  await addItemsToTrip(db, tripId, { masterIds: [], oneOffs: [{ name, categoryId }] }, ids(`one${++oneOffsMade}`));
  return named(tripId, name);
}

async function view(tripId: string, mode: PackingMode) {
  return buildPackingView({
    mode,
    flying: false,
    categories: await db.categories.toArray(),
    masterItems: await db.masterItems.toArray(),
    bags: await db.bags.where('tripId').equals(tripId).toArray(),
    items: await itemsOf(tripId),
    filter: NO_PACKING_FILTER,
    hideTicked: false,
    lingering: new Set(),
  });
}
const linesIn = (groups: Awaited<ReturnType<typeof view>>, title: string) => groups.find((g) => g.title === title)!.lines.map((l) => l.name);

describe('which lines can be renamed', () => {
  it('a one-off line can, and a line linked to a master item cannot', async () => {
    await freshDb();
    const trip = await tripWith();
    const oneOff = await addOneOff(trip.id, 'Test one-off');
    expect(canRenameLine(oneOff)).toBe(true);
    expect(canRenameLine(await named(trip.id, 'Power bank'))).toBe(false);
    expect(canRenameLine(await named(trip.id, 'Ski goggles'))).toBe(false);
  });

  it('a one-off occasion item can, and an occasion item made from a master item cannot', async () => {
    await freshDb();
    const trip = await tripWith();
    const occasion = await addOccasion(db, trip.id, { name: 'Wedding', date: '2027-03-02', time: '', note: '' }, ids('occ'));
    const oneOff = await addOccasionItem(db, occasion.id, { kind: 'one-off', name: 'Test one-off', categoryId: 'cat-tech', description: 'Black' }, ids('oi'));
    const linked = await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-power-bank', description: 'Spare' }, ids('oj'));
    expect(canRenameLine(oneOff)).toBe(true);
    expect(canRenameLine(linked)).toBe(false);
  });
});

describe('renaming a one-off line (rule 25)', () => {
  it('changes that line on that trip only, and the name is trimmed', async () => {
    await freshDb();
    const trip = await tripWith();
    const other = await tripWith({ ...skiWeek, name: 'Second ski week' });
    const oneOff = await addOneOff(trip.id, 'Test one-off');
    const sameNameElsewhere = await addOneOff(other.id, 'Test one-off');
    const mastersBefore = await db.masterItems.toArray();
    const othersOnTrip = (await itemsOf(trip.id)).filter((i) => i.id !== oneOff.id);

    const saved = await saveItemDetails(db, oneOff.id, details({ name: '  Renamed one-off  ' }), LATER);

    expect(saved).toMatchObject({ id: oneOff.id, name: 'Renamed one-off', masterItemId: null, updatedAt: LATER });
    expect(await db.tripItems.get(oneOff.id)).toEqual(saved);
    expect((await itemsOf(trip.id)).filter((i) => i.id !== oneOff.id)).toEqual(othersOnTrip);
    expect(await db.tripItems.get(sameNameElsewhere.id)).toEqual(sameNameElsewhere); // the other trip
    expect(await db.masterItems.toArray()).toEqual(mastersBefore); // the masterfile
  });

  it('marks the line touched (rule 3), even one that was not touched before, as a copied one-off is not', async () => {
    await freshDb();
    const trip = await tripWith();
    await addOneOff(trip.id, 'Test one-off');
    // Rule 8: a copied one-off line that has no bag starts untouched.
    const copy = await duplicateTripInDb(db, trip.id, { name: 'Copy', startDate: '2027-05-01', endDate: '2027-05-08' }, ids('copy'));
    const copied = await named(copy.id, 'Test one-off');
    expect(copied).toMatchObject({ masterItemId: null, touched: false });

    const saved = await saveItemDetails(db, copied.id, details({ name: 'Renamed one-off' }), LATER);
    expect(saved).toMatchObject({ name: 'Renamed one-off', touched: true, updatedAt: LATER });
    expect(await db.tripItems.get(copied.id)).toMatchObject({ touched: true });
  });

  it('a name that is not different changes nothing and does not mark the line touched', async () => {
    await freshDb();
    const trip = await tripWith();
    await addOneOff(trip.id, 'Test one-off');
    const copy = await duplicateTripInDb(db, trip.id, { name: 'Copy', startDate: '2027-05-01', endDate: '2027-05-08' }, ids('copy'));
    const copied = await named(copy.id, 'Test one-off');

    expect(await saveItemDetails(db, copied.id, details({ name: 'Test one-off' }), LATER)).toEqual(copied);
    expect(await saveItemDetails(db, copied.id, details({ name: '  Test one-off ' }), LATER)).toEqual(copied);
    // A sheet that sends no name at all, as for a line with no Name field, changes nothing either.
    expect(await saveItemDetails(db, copied.id, details(), LATER)).toEqual(copied);
    expect(await db.tripItems.get(copied.id)).toMatchObject({ touched: false, updatedAt: NOW });
  });

  it('moves the line to its new alphabetical place at once, in category view and in bag view (rule 23)', async () => {
    await freshDb();
    const trip = await tripWith();
    const late = await addOneOff(trip.id, 'Zebra test one-off');
    // Tech and chargers holds Power bank, then the one-off, which sorts after it.
    expect(linesIn(await view(trip.id, 'category'), 'Tech and chargers')).toEqual(['Power bank', 'Zebra test one-off']);
    // Ski goggles is pack last, so it sits under the Pack last divider and not among these.
    expect(linesIn(await view(trip.id, 'bag'), 'Unassigned')).toEqual(['Power bank', 'Zebra test one-off']);

    await saveItemDetails(db, late.id, details({ name: 'Alpha test one-off' }), LATER);

    expect(linesIn(await view(trip.id, 'category'), 'Tech and chargers')).toEqual(['Alpha test one-off', 'Power bank']);
    expect(linesIn(await view(trip.id, 'bag'), 'Unassigned')).toEqual(['Alpha test one-off', 'Power bank']);
  });

  it('is saved in the same transaction as the rest of the sheet, so a name that is refused saves nothing', async () => {
    await freshDb();
    const trip = await tripWith();
    const oneOff = await addOneOff(trip.id, 'Test one-off');

    await expect(saveItemDetails(db, oneOff.id, details({ quantity: 3, note: 'Black', name: '   ' }), LATER)).rejects.toThrow('Give the item a name.');
    expect(await db.tripItems.get(oneOff.id)).toEqual(oneOff);

    const saved = await saveItemDetails(db, oneOff.id, details({ quantity: 3, note: 'Black', name: 'Renamed one-off' }), LATER);
    expect(saved).toMatchObject({ name: 'Renamed one-off', quantity: 3, note: 'Black', updatedAt: LATER });
  });

  it('can be renamed together with a category change, and the line sits in the new category under the new name', async () => {
    await freshDb();
    const trip = await tripWith();
    const oneOff = await addOneOff(trip.id, 'Test one-off');
    await saveItemDetails(db, oneOff.id, details({ name: 'Alpha test one-off', categoryId: 'cat-docs' }), LATER);
    expect(linesIn(await view(trip.id, 'category'), 'Documents and essentials')).toEqual(['Alpha test one-off']);
  });
});

describe('the one-off name rules (as in Add to trip)', () => {
  it('refuses an empty or blank name', async () => {
    await freshDb();
    const oneOff = await addOneOff((await tripWith()).id, 'Test one-off');
    for (const name of ['', '   ', '\t']) {
      await expect(saveItemDetails(db, oneOff.id, details({ name }), LATER)).rejects.toThrow('Give the item a name.');
    }
    expect(await db.tripItems.get(oneOff.id)).toEqual(oneOff);
  });

  it(`allows a name of ${MAX_NAME_LENGTH} characters, and refuses one longer`, async () => {
    await freshDb();
    const oneOff = await addOneOff((await tripWith()).id, 'Test one-off');
    const longest = 'x'.repeat(MAX_NAME_LENGTH);
    expect((await saveItemDetails(db, oneOff.id, details({ name: longest }), LATER)).name).toBe(longest);
    await expect(saveItemDetails(db, oneOff.id, details({ name: `${longest}x` }), LATER)).rejects.toThrow(`Keep the name to ${MAX_NAME_LENGTH} characters or fewer.`);
    expect((await db.tripItems.get(oneOff.id))!.name).toBe(longest);
  });

  it('counts the length after trimming, like the one-off form does', async () => {
    await freshDb();
    const oneOff = await addOneOff((await tripWith()).id, 'Test one-off');
    const padded = `  ${'x'.repeat(MAX_NAME_LENGTH)}  `;
    expect((await saveItemDetails(db, oneOff.id, details({ name: padded }), LATER)).name).toBe('x'.repeat(MAX_NAME_LENGTH));
  });

  it('does not need a name to be different from every other line: two lines can share a name', async () => {
    await freshDb();
    const trip = await tripWith();
    const oneOff = await addOneOff(trip.id, 'Test one-off');
    expect((await saveItemDetails(db, oneOff.id, details({ name: 'Power bank' }), LATER)).name).toBe('Power bank');
    expect((await itemsOf(trip.id)).filter((i) => i.name === 'Power bank')).toHaveLength(2);
  });

  it('lets a line that sits in an archived category be renamed while it stays there (rule 20)', async () => {
    await freshDb();
    const oneOff = await addOneOff((await tripWith()).id, 'Test one-off', 'cat-tech');
    await db.categories.put({ ...(await db.categories.get('cat-tech'))!, archived: true });
    const saved = await saveItemDetails(db, oneOff.id, details({ name: 'Renamed one-off', categoryId: 'cat-tech' }), LATER);
    expect(saved).toMatchObject({ name: 'Renamed one-off', categoryId: 'cat-tech' });
  });

  it('cannot rename a line that is no longer on the trip', async () => {
    await freshDb();
    const oneOff = await addOneOff((await tripWith()).id, 'Test one-off');
    await db.tripItems.put({ ...oneOff, deletedAt: LATER, removedByUser: true });
    await expect(saveItemDetails(db, oneOff.id, details({ name: 'Renamed one-off' }), LATER)).rejects.toThrow('This line is no longer on the trip.');
  });
});

describe('a line linked to a master item is never renamed (rule 25)', () => {
  it('Power bank keeps its name: a different name is refused, and nothing on the sheet is saved', async () => {
    await freshDb();
    const trip = await tripWith();
    const bank = await named(trip.id, 'Power bank');
    await expect(saveItemDetails(db, bank.id, details({ quantity: 3, name: 'Charger' }), LATER)).rejects.toThrow(
      'This line comes from the Masterfile, so its name can only be changed there.',
    );
    expect(await db.tripItems.get(bank.id)).toEqual(bank);
    expect((await db.masterItems.get('item-power-bank'))!.name).toBe('Power bank');
  });

  it('is still saved normally when the sheet sends no name, which is what it does for such a line', async () => {
    await freshDb();
    const bank = await named((await tripWith()).id, 'Power bank');
    expect(await saveItemDetails(db, bank.id, details({ quantity: 2 }), LATER)).toMatchObject({ name: 'Power bank', quantity: 2, touched: true });
  });

  it('is not touched by a name that matches, so a stray unchanged name does no harm', async () => {
    await freshDb();
    const bank = await named((await tripWith()).id, 'Power bank');
    expect(await saveItemDetails(db, bank.id, details({ name: 'Power bank' }), LATER)).toEqual(bank);
  });

  it('holds for an occasion item made from a master item, whatever its description says', async () => {
    await freshDb();
    const trip = await tripWith();
    const occasion = await addOccasion(db, trip.id, { name: 'Wedding', date: '2027-03-02', time: '', note: '' }, ids('occ'));
    const linked = await addOccasionItem(db, occasion.id, { kind: 'master', masterItemId: 'item-power-bank', description: 'Spare' }, ids('oi'));
    await expect(saveItemDetails(db, linked.id, details({ name: 'Charger', description: 'Black' }), LATER)).rejects.toThrow('can only be changed there');
    expect(await db.tripItems.get(linked.id)).toEqual(linked);
  });
});

describe('a one-off occasion item (rules 7 and 25)', () => {
  it('is renamed like any one-off line: same occasion, same description, touched, in its alphabetical place on the occasion', async () => {
    await freshDb();
    const trip = await tripWith();
    const occasion = await addOccasion(db, trip.id, { name: 'Wedding', date: '2027-03-02', time: '', note: '' }, ids('occ'));
    const late = await addOccasionItem(db, occasion.id, { kind: 'one-off', name: 'Zebra test one-off', categoryId: 'cat-tech', description: 'Black' }, ids('oi'));
    await addOccasionItem(db, occasion.id, { kind: 'one-off', name: 'Middle test one-off', categoryId: 'cat-tech', description: 'Grey' }, ids('oj'));
    expect(occasionItemsOf(occasion.id, await itemsOf(trip.id)).map((i) => i.name)).toEqual(['Middle test one-off', 'Zebra test one-off']);

    const saved = await saveItemDetails(db, late.id, details({ name: 'Alpha test one-off', description: 'Black' }), LATER);

    expect(saved).toMatchObject({ name: 'Alpha test one-off', occasionId: occasion.id, occasionDescription: 'Black', masterItemId: null, touched: true });
    expect(occasionItemsOf(occasion.id, await itemsOf(trip.id)).map((i) => i.name)).toEqual(['Alpha test one-off', 'Middle test one-off']);
    // On the Packing tab it moves to its alphabetical place too, among the ordinary lines.
    expect(linesIn(await view(trip.id, 'category'), 'Tech and chargers')).toEqual(['Alpha test one-off', 'Middle test one-off', 'Power bank']);
  });

  it('keeps its occasion and description when only the name changes, and the ordinary line of the same name is untouched', async () => {
    await freshDb();
    const trip = await tripWith();
    const occasion = await addOccasion(db, trip.id, { name: 'Wedding', date: '2027-03-02', time: '', note: '' }, ids('occ'));
    const oneOff = await addOccasionItem(db, occasion.id, { kind: 'one-off', name: 'Test one-off', categoryId: 'cat-tech', description: 'Black' }, ids('oi'));
    const bank = await named(trip.id, 'Power bank');

    await saveItemDetails(db, oneOff.id, details({ name: 'Power bank', description: 'Black' }), LATER);

    expect(await db.tripItems.get(oneOff.id)).toMatchObject({ name: 'Power bank', occasionDescription: 'Black', masterItemId: null });
    expect(await db.tripItems.get(bank.id)).toEqual(bank);
  });
});

describe('Save to masterfile uses the line’s current name (rules 12 and 25)', () => {
  it('after a rename, the editor starts with the new name and the new master item has it', async () => {
    await freshDb();
    const trip = await tripWith();
    const oneOff = await addOneOff(trip.id, 'Test one-off');
    const renamed = await saveItemDetails(db, oneOff.id, details({ name: 'Renamed one-off' }), LATER);
    const choosable = choosableCategories(await db.categories.toArray()).map((c) => c.id);

    // What the sheet hands the editor: the line as it is now.
    const draft = saveToMasterfileDraft(renamed, renamed.name, choosable);
    expect(draft).toMatchObject({ name: 'Renamed one-off', categoryId: 'cat-tech' });

    const master = await saveOneOffToMasterfile(db, oneOff.id, draft, ids('master'));
    expect(master.name).toBe('Renamed one-off');
    expect(await db.tripItems.get(oneOff.id)).toMatchObject({ masterItemId: master.id, name: 'Renamed one-off' });
    expect((await db.masterItems.toArray()).map((m) => m.name)).not.toContain('Test one-off');
  });

  it('uses the name in the Name field when Save to masterfile is tapped, even before it is saved on the trip', async () => {
    await freshDb();
    const oneOff = await addOneOff((await tripWith()).id, 'Test one-off');
    const choosable = choosableCategories(await db.categories.toArray()).map((c) => c.id);
    const draft = saveToMasterfileDraft(oneOff, 'Typed one-off', choosable);
    expect(draft.name).toBe('Typed one-off');
    const master = await saveOneOffToMasterfile(db, oneOff.id, draft, ids('master'));
    expect(master.name).toBe('Typed one-off');
    expect((await db.tripItems.get(oneOff.id))!.name).toBe('Typed one-off');
  });

  it('starts in the line’s own category, or the first category that is not archived when that is archived', async () => {
    await freshDb();
    const oneOff = await addOneOff((await tripWith()).id, 'Test one-off', 'cat-tech');
    expect(saveToMasterfileDraft(oneOff, oneOff.name, ['cat-peptides', 'cat-tech']).categoryId).toBe('cat-tech');
    expect(saveToMasterfileDraft(oneOff, oneOff.name, ['cat-peptides', 'cat-docs']).categoryId).toBe('cat-peptides');
    expect(saveToMasterfileDraft(oneOff, oneOff.name, []).categoryId).toBe('');
  });

  it('is offered only for a one-off line: a renamed line that is saved links to the master item and can no longer be renamed', async () => {
    await freshDb();
    const oneOff = await addOneOff((await tripWith()).id, 'Test one-off');
    const choosable = choosableCategories(await db.categories.toArray()).map((c) => c.id);
    await saveOneOffToMasterfile(db, oneOff.id, saveToMasterfileDraft(oneOff, 'Linked one-off', choosable), ids('master'));
    const linked = (await db.tripItems.get(oneOff.id))!;
    expect(canRenameLine(linked)).toBe(false);
    await expect(saveItemDetails(db, linked.id, details({ name: 'Another name' }), LATER)).rejects.toThrow('can only be changed there');
  });
});
