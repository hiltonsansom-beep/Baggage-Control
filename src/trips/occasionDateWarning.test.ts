import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { replaceAllData } from '../backup/importBackup';
import { BaggageControlDB } from '../db/db';
import type { Occasion, Trip } from '../db/types';
import { isLive, type RuleContext } from '../rules/context';
import { fixtureRecords, LATER, NOW } from '../test/fixture';
import { draftFromTrip, emptyTripDraft } from './draft';
import { occasionDateWarningText } from './format';
import { addOccasion, saveOccasion } from './occasionStore';
import { createTrip, duplicateTripInDb, editTrip } from './store';

// Rule 17: the warning is worked out from an occasion's date and the trip's dates as they are
// now. These tests read both back from the database, as the Occasions tab does.

let n = 0;
let db: BaggageControlDB;
afterEach(async () => {
  await db?.delete();
});
async function freshDb() {
  db = new BaggageControlDB(`occasion-warning-test-${++n}`);
  await replaceAllData(db, fixtureRecords());
}

let ctxMade = 0;
const fresh = (now: string = LATER): RuleContext => {
  const prefix = `w${++ctxMade}`;
  let i = 0;
  return { now, newId: () => `${prefix}-${++i}` };
};

const draft = (name: string, date: string) => ({ name, date, time: '', note: '' });
const occasionsOf = async (tripId: string) =>
  (await db.occasions.where('tripId').equals(tripId).toArray()).filter(isLive).sort((a, b) => a.date.localeCompare(b.date));
const tripNow = async (tripId: string) => (await db.trips.get(tripId)) as Trip;
/** What the Occasions tab would show for each occasion: its name and its warning, if any. */
async function warnings(tripId: string): Promise<[string, string | null][]> {
  const trip = await tripNow(tripId);
  return (await occasionsOf(tripId)).map((o) => [o.name, occasionDateWarningText(o.date, trip)]);
}

/** A trip from 1 to 8 March 2027 with occasions the day before, on the first day, on the last day, and the day after. */
async function marchTrip() {
  await freshDb();
  const { trip } = await createTrip(db, { ...emptyTripDraft('2027-03-01'), name: 'March', endDate: '2027-03-08' }, fresh(NOW));
  for (const [name, date] of [
    ['Early', '2027-02-28'],
    ['First day', '2027-03-01'],
    ['Middle', '2027-03-03'],
    ['Last day', '2027-03-08'],
    ['Late', '2027-03-09'],
  ]) {
    await addOccasion(db, trip.id, draft(name, date), fresh(NOW));
  }
  return trip;
}

describe('occasion date warning (rule 17), from the database', () => {
  it('warns before the trip starts and after it ends, and not inside it, the first and last days included', async () => {
    const trip = await marchTrip();
    expect(await warnings(trip.id)).toEqual([
      ['Early', expect.stringContaining('before the trip starts on 1 Mar 2027')],
      ['First day', null],
      ['Middle', null],
      ['Last day', null],
      ['Late', expect.stringContaining('after the trip ends on 8 Mar 2027')],
    ]);
  });

  it('never blocks saving: an occasion outside the trip is added, and one moved outside is saved', async () => {
    const trip = await marchTrip();
    const middle = (await occasionsOf(trip.id)).find((o) => o.name === 'Middle') as Occasion;
    const saved = await saveOccasion(db, middle.id, draft('Middle', '2027-04-15'), LATER);
    expect(saved.date).toBe('2027-04-15');
    expect(await db.occasions.get(middle.id)).toMatchObject({ date: '2027-04-15', deletedAt: null });
    expect((await warnings(trip.id)).find(([name]) => name === 'Middle')?.[1]).toContain('after the trip ends');
  });

  it('is not stored: the occasion records are identical before and after the trip’s dates change', async () => {
    const trip = await marchTrip();
    const before = await occasionsOf(trip.id);
    await editTrip(db, trip.id, { ...draftFromTrip(await tripNow(trip.id)), startDate: '2027-03-05', endDate: '2027-03-12' }, fresh());
    expect(await occasionsOf(trip.id)).toEqual(before);
    for (const occasion of before) expect(Object.keys(occasion)).not.toContain('warning');
  });

  it('follows Edit trip: widening the dates clears warnings and narrowing them adds some', async () => {
    const trip = await marchTrip();
    const widen = { ...draftFromTrip(await tripNow(trip.id)), startDate: '2027-02-20', endDate: '2027-03-20' };
    await editTrip(db, trip.id, widen, fresh());
    expect((await warnings(trip.id)).map(([, w]) => w)).toEqual([null, null, null, null, null]);

    const narrow = { ...widen, startDate: '2027-03-02', endDate: '2027-03-07' };
    await editTrip(db, trip.id, narrow, fresh());
    expect(await warnings(trip.id)).toEqual([
      ['Early', expect.stringContaining('before the trip starts on 2 Mar 2027')],
      ['First day', expect.stringContaining('before the trip starts on 2 Mar 2027')],
      ['Middle', null],
      ['Last day', expect.stringContaining('after the trip ends on 7 Mar 2027')],
      ['Late', expect.stringContaining('after the trip ends on 7 Mar 2027')],
    ]);
  });

  it('changing the dates does not move the occasions (Edit trip), so the warning is the only thing that changes', async () => {
    const trip = await marchTrip();
    await editTrip(db, trip.id, { ...draftFromTrip(await tripNow(trip.id)), startDate: '2027-03-10', endDate: '2027-03-17' }, fresh());
    expect((await occasionsOf(trip.id)).map((o) => o.date)).toEqual(['2027-02-28', '2027-03-01', '2027-03-03', '2027-03-08', '2027-03-09']);
    expect((await warnings(trip.id)).every(([, w]) => w !== null && w.includes('before the trip starts'))).toBe(true);
  });

  it('a start date the trip is moved to, or an end date, counts as inside', async () => {
    const trip = await marchTrip();
    await editTrip(db, trip.id, { ...draftFromTrip(await tripNow(trip.id)), startDate: '2027-02-28', endDate: '2027-03-09' }, fresh());
    expect((await warnings(trip.id)).map(([, w]) => w)).toEqual([null, null, null, null, null]);
  });
});

describe('occasion date warning (rule 17), after Duplicate', () => {
  // The copy starts ten days later, so each occasion moves ten days with it (rule 8).
  const copyOf = async (tripId: string, startDate: string, endDate: string) =>
    duplicateTripInDb(db, tripId, { name: 'Copy', startDate, endDate }, fresh());

  it('occasions outside the original trip are still outside the copy, on the same side', async () => {
    const trip = await marchTrip();
    const copy = await copyOf(trip.id, '2027-03-11', '2027-03-18'); // same length
    expect((await occasionsOf(copy.id)).map((o) => o.date)).toEqual(['2027-03-10', '2027-03-11', '2027-03-13', '2027-03-18', '2027-03-19']);
    expect(await warnings(copy.id)).toEqual([
      ['Early', expect.stringContaining('before the trip starts on 11 Mar 2027')],
      ['First day', null],
      ['Middle', null],
      ['Last day', null],
      ['Late', expect.stringContaining('after the trip ends on 18 Mar 2027')],
    ]);
  });

  it('a shorter copy adds a warning to an occasion that was inside the original', async () => {
    const trip = await marchTrip();
    const copy = await copyOf(trip.id, '2027-03-11', '2027-03-12');
    expect((await warnings(copy.id)).find(([name]) => name === 'Middle')?.[1]).toContain('after the trip ends on 12 Mar 2027');
    expect((await warnings(copy.id)).find(([name]) => name === 'First day')?.[1]).toBeNull();
  });

  it('a longer copy clears the warning on an occasion that was after the end of the original', async () => {
    const trip = await marchTrip();
    const copy = await copyOf(trip.id, '2027-03-11', '2027-03-25');
    expect((await warnings(copy.id)).map(([, w]) => w)).toEqual([expect.stringContaining('before the trip starts'), null, null, null, null]);
  });

  it('the copy’s dates, not the original’s, decide its warnings, and the original keeps its own', async () => {
    const trip = await marchTrip();
    const original = await warnings(trip.id);
    await copyOf(trip.id, '2027-09-01', '2027-09-08');
    expect(await warnings(trip.id)).toEqual(original);
  });

  it('after Duplicate, editing the copy’s dates moves the warnings again', async () => {
    const trip = await marchTrip();
    const copy = await copyOf(trip.id, '2027-03-11', '2027-03-18');
    await editTrip(db, copy.id, { ...draftFromTrip(await tripNow(copy.id)), startDate: '2027-03-09', endDate: '2027-03-30' }, fresh());
    expect((await warnings(copy.id)).map(([, w]) => w)).toEqual([null, null, null, null, null]);
  });
});
