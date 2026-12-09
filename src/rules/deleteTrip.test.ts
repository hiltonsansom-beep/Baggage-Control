import { describe, expect, it } from 'vitest';
import type { Bag, Occasion, TripItem, TripTask } from '../db/types';
import { fixtureRecords, LATER, makeTrip, NOW, testContext } from '../test/fixture';
import { tripItemFromMaster, tripTaskFromTemplate } from './autofill';
import { deleteTripRecords } from './deleteTrip';

const { masterItems, taskTemplates } = fixtureRecords();
const stamp = { createdAt: NOW, updatedAt: NOW, deletedAt: null };
const trip = makeTrip({ id: 'trip-a' });
const bag = (id: string, tripId: string): Bag => ({ ...stamp, id, tripId, name: id, kind: 'other', isOnMe: false, order: 1 });
const item = (id: string, tripId: string, extra: Partial<TripItem> = {}): TripItem => ({ ...tripItemFromMaster(masterItems[0], tripId, testContext()), id, ...extra });
const occasion = (id: string, tripId: string): Occasion => ({ ...stamp, id, tripId, name: id, date: '2027-03-02', time: null, note: '' });
const task = (id: string, tripId: string): TripTask => ({ ...tripTaskFromTemplate(taskTemplates[0], tripId, testContext()), id });

describe('rule 14: delete trip', () => {
  const input = {
    trip,
    bags: [bag('bag-a', 'trip-a'), bag('bag-other', 'trip-b')],
    tripItems: [item('item-a', 'trip-a'), item('item-removed', 'trip-a', { deletedAt: NOW, removedByUser: true }), item('item-other', 'trip-b')],
    occasions: [occasion('occ-a', 'trip-a'), occasion('occ-other', 'trip-b')],
    tripTasks: [task('task-a', 'trip-a'), task('task-other', 'trip-b')],
  };
  const result = deleteTripRecords(input, LATER);

  it('marks the trip deleted', () => {
    expect(result.trip).toMatchObject({ id: 'trip-a', deletedAt: LATER, updatedAt: LATER });
  });

  it('marks its bags, items, occasions and tasks deleted', () => {
    expect(result.bags.map((b) => [b.id, b.deletedAt])).toEqual([['bag-a', LATER]]);
    expect(result.tripItems.map((i) => [i.id, i.deletedAt])).toEqual([['item-a', LATER]]);
    expect(result.occasions.map((o) => [o.id, o.deletedAt])).toEqual([['occ-a', LATER]]);
    expect(result.tripTasks.map((t) => [t.id, t.deletedAt])).toEqual([['task-a', LATER]]);
  });

  it('leaves other trips alone', () => {
    const everything = [...result.bags, ...result.tripItems, ...result.occasions, ...result.tripTasks].map((r) => r.id);
    expect(everything.filter((id) => id.includes('other'))).toEqual([]);
  });

  it('does not rewrite records that were already deleted, so they keep their original time', () => {
    expect(result.tripItems.find((i) => i.id === 'item-removed')).toBeUndefined();
  });

  it('changes nothing but deletedAt and updatedAt', () => {
    const before = input.tripItems[0];
    expect(result.tripItems[0]).toEqual({ ...before, deletedAt: LATER, updatedAt: LATER });
  });

  it('does nothing more to a trip that is already deleted', () => {
    const gone = { ...trip, deletedAt: NOW };
    expect(deleteTripRecords({ ...input, trip: gone }, LATER).trip).toBe(gone);
  });
});
