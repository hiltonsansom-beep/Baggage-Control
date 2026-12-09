import { describe, expect, it } from 'vitest';
import type { Trip, TripItem, TripTask } from '../db/types';
import { fixtureRecords, LATER, makeTrip, NOW, testContext } from '../test/fixture';
import { autoFillTrip, tripItemFromMaster } from './autofill';
import { isLive } from './context';
import { updateTripItem, updateTripTask } from './touched';
import { applyTripChange } from './tripChanges';

const { masterItems, taskTemplates } = fixtureRecords();
const master = (id: string) => masterItems.find((m) => m.id === id)!;
const names = (records: { name: string }[]) => records.map((r) => r.name).sort();

/** A trip created with auto-fill, as phase 3 will do it. */
function createdTrip(overrides: Partial<Trip>) {
  const trip = makeTrip(overrides);
  const { tripItems, tripTasks } = autoFillTrip(trip, masterItems, taskTemplates, testContext());
  return { trip, tripItems, tripTasks };
}

function change(
  start: { trip: Trip; tripItems: TripItem[]; tripTasks: TripTask[] },
  after: Partial<Trip>,
) {
  return applyTripChange({
    before: start.trip,
    after: { ...start.trip, ...after },
    masterItems,
    taskTemplates,
    tripItems: start.tripItems,
    tripTasks: start.tripTasks,
    ctx: testContext(LATER),
  });
}

describe('rule 4: turning a tag or switch on', () => {
  it('adds matching default-on items and matching task templates', () => {
    const result = change(createdTrip({}), { activeTagIds: ['tag-ski'] });
    expect(names(result.addedItems)).toEqual(['Ski socks', 'Sunglasses']);
    expect(names(result.addedTasks)).toEqual(['Wax the skis']);
    expect(result.removedItems).toEqual([]);
    expect(result.addedItems.every((i) => i.createdAt === LATER && i.tripId === 'trip-1')).toBe(true);
  });

  it('treats the flying switch like a tag', () => {
    const result = change(createdTrip({}), { flying: true });
    expect(names(result.addedItems)).toEqual(['Boarding pass']);
    expect(names(result.addedTasks)).toEqual(['Check in online']);
  });

  it('does not add items already on the trip', () => {
    // Sunglasses arrived with beach; turning ski on must not add a second line.
    const result = change(createdTrip({ activeTagIds: ['tag-beach'] }), {
      activeTagIds: ['tag-beach', 'tag-ski'],
    });
    expect(names(result.addedItems)).toEqual(['Ski socks']);
  });

  it('does not add items or tasks the user removed', () => {
    // Ski was on, the user removed the ski socks and the waxing task, then ski
    // was turned off. Turning ski on again must not bring those two back.
    const start = createdTrip({});
    const removed = { deletedAt: NOW, removedByUser: true };
    start.tripItems.push({
      ...tripItemFromMaster(master('item-ski-socks'), 'trip-1', testContext()),
      id: 'removed-socks',
      ...removed,
    });
    start.tripTasks.push({
      id: 'removed-wax',
      createdAt: NOW,
      updatedAt: NOW,
      tripId: 'trip-1',
      templateId: 'task-wax-skis',
      name: 'Wax the skis',
      done: false,
      order: 4,
      touched: false,
      addedByHand: false,
      ...removed,
    });
    const result = change(start, { activeTagIds: ['tag-ski'] });
    expect(names(result.addedItems)).toEqual(['Sunglasses']);
    expect(result.addedTasks).toEqual([]);
  });

  it('does not add default-off or archived items', () => {
    const result = change(createdTrip({}), { activeTagIds: ['tag-city'] });
    expect(result.addedItems).toEqual([]);
  });

  it('is not blocked by an occasion item using the same master item', () => {
    const start = createdTrip({});
    const occasionItem = {
      ...tripItemFromMaster(master('item-sunglasses'), 'trip-1', testContext()),
      id: 'occasion-line',
      occasionId: 'occ-1',
      occasionDescription: 'Tortoiseshell',
    };
    start.tripItems.push(occasionItem);
    const result = change(start, { activeTagIds: ['tag-beach'] });
    expect(names(result.addedItems)).toEqual(['Sunglasses', 'Swimsuit']);
  });
});

describe('rule 4: turning a tag or switch off', () => {
  it('removes untouched items and tasks that no longer match any active tag', () => {
    const result = change(createdTrip({ activeTagIds: ['tag-ski'] }), { activeTagIds: [] });
    expect(names(result.removedItems)).toEqual(['Ski socks', 'Sunglasses']);
    expect(names(result.removedTasks)).toEqual(['Wax the skis']);
    expect(result.removedItems.every((i) => i.deletedAt === LATER && !i.removedByUser)).toBe(true);
    expect(result.addedItems).toEqual([]);
  });

  it('keeps items that still match another active tag', () => {
    const result = change(createdTrip({ activeTagIds: ['tag-ski', 'tag-beach'] }), {
      activeTagIds: ['tag-beach'],
    });
    expect(names(result.removedItems)).toEqual(['Ski socks']);
  });

  it('keeps touched items and tasks', () => {
    const start = createdTrip({ activeTagIds: ['tag-ski'] });
    start.tripItems = start.tripItems.map((i) =>
      i.name === 'Ski socks' ? updateTripItem(i, { quantity: 4 }, NOW) : i,
    );
    start.tripTasks = start.tripTasks.map((t) =>
      t.name === 'Wax the skis' ? updateTripTask(t, { done: true }, NOW) : t,
    );
    const result = change(start, { activeTagIds: [] });
    expect(names(result.removedItems)).toEqual(['Sunglasses']);
    expect(result.removedTasks).toEqual([]);
  });

  it('never removes untagged items, one-offs or occasion items', () => {
    const start = createdTrip({ flying: true });
    const oneOff: TripItem = {
      ...tripItemFromMaster(master('item-boarding-pass'), 'trip-1', testContext()),
      id: 'one-off',
      masterItemId: null,
      name: 'Travel pillow',
    };
    const occasionItem: TripItem = {
      ...tripItemFromMaster(master('item-boarding-pass'), 'trip-1', testContext()),
      id: 'occasion-line',
      occasionId: 'occ-1',
    };
    start.tripItems.push(oneOff, occasionItem);
    const result = change(start, { flying: false });
    expect(result.removedItems.map((i) => i.id)).toEqual(
      start.tripItems.filter((i) => i.name === 'Boarding pass' && i.occasionId === null && i.masterItemId).map((i) => i.id),
    );
    expect(names(result.removedTasks)).toEqual(['Check in online']);
  });

  it('brings back an automatically removed item when the tag is turned on again', () => {
    const start = createdTrip({ activeTagIds: ['tag-beach'] });
    const off = change(start, { activeTagIds: [] });
    const items = start.tripItems.map((i) => off.removedItems.find((r) => r.id === i.id) ?? i);
    const back = applyTripChange({
      before: off.trip,
      after: { ...off.trip, activeTagIds: ['tag-beach'] },
      masterItems,
      taskTemplates,
      tripItems: items,
      tripTasks: start.tripTasks,
      ctx: testContext(LATER),
    });
    expect(names(back.addedItems)).toEqual(['Sunglasses', 'Swimsuit']);
    expect(items.filter(isLive).map((i) => i.name).sort()).toEqual(['T-shirt', 'Toothbrush']);
  });

  it('handles tags turned on and off in the same edit', () => {
    const result = change(createdTrip({ activeTagIds: ['tag-ski'] }), { activeTagIds: ['tag-beach'] });
    expect(names(result.addedItems)).toEqual(['Swimsuit']);
    // Sunglasses match beach too, so they stay. Ski socks go.
    expect(names(result.removedItems)).toEqual(['Ski socks']);
  });

  it('does not touch bags and stamps the trip', () => {
    const result = change(createdTrip({}), { flying: true });
    expect(Object.keys(result).sort()).toEqual(['addedItems', 'addedTasks', 'removedItems', 'removedTasks', 'trip']);
    expect(result.trip.flying).toBe(true);
    expect(result.trip.updatedAt).toBe(LATER);
  });
});
