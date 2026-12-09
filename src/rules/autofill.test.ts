import { describe, expect, it } from 'vitest';
import { fixtureRecords, makeTrip, testContext } from '../test/fixture';
import { autoFillMasterItems, autoFillTaskTemplates, autoFillTrip, tripItemFromMaster } from './autofill';
import { tripActiveTagIds } from './tags';

const { masterItems, taskTemplates } = fixtureRecords();
const names = (records: { name: string }[]) => records.map((r) => r.name).sort();

describe('rule 1: auto-fill on a new trip', () => {
  it('adds only untagged default-on items to a trip with no tags or switches', () => {
    const active = tripActiveTagIds(makeTrip());
    expect(names(autoFillMasterItems(masterItems, active))).toEqual(['T-shirt', 'Toothbrush']);
  });

  it('adds items sharing at least one active tag, each once', () => {
    const active = tripActiveTagIds(makeTrip({ activeTagIds: ['tag-ski', 'tag-beach'] }));
    expect(names(autoFillMasterItems(masterItems, active))).toEqual([
      'Ski socks',
      'Sunglasses',
      'Swimsuit',
      'T-shirt',
      'Toothbrush',
    ]);
  });

  it('turns the flying and crossing borders switches into the two system tags', () => {
    const active = tripActiveTagIds(makeTrip({ flying: true, crossingBorders: true }));
    expect([...active].sort()).toEqual(['tag-borders', 'tag-flying']);
    expect(names(autoFillMasterItems(masterItems, active))).toEqual([
      'Boarding pass',
      'Passport',
      'T-shirt',
      'Toothbrush',
    ]);
  });

  it('ignores a system tag stored in activeTagIds when its switch is off', () => {
    const active = tripActiveTagIds(makeTrip({ activeTagIds: ['tag-flying', 'tag-ski'] }));
    expect([...active]).toEqual(['tag-ski']);
  });

  it('leaves out default-off, archived and deleted items', () => {
    const deleted = masterItems.map((m) =>
      m.id === 'item-tshirt' ? { ...m, deletedAt: '2027-01-01T00:00:00.000Z' } : m,
    );
    const active = tripActiveTagIds(makeTrip({ activeTagIds: ['tag-city'] }));
    const added = names(autoFillMasterItems(deleted, active));
    expect(added).not.toContain('Umbrella'); // default off
    expect(added).not.toContain('Old hat'); // archived
    expect(added).not.toContain('T-shirt'); // deleted
    expect(added).toEqual(['Toothbrush']);
  });

  it('adds task templates by the same rule, without a defaultOn check', () => {
    const active = tripActiveTagIds(makeTrip({ flying: true, activeTagIds: ['tag-ski'] }));
    expect(names(autoFillTaskTemplates(taskTemplates, active))).toEqual([
      'Check in online',
      'Water the plants',
      'Wax the skis',
    ]);
  });

  it('builds trip items and tasks for the new trip', () => {
    const trip = makeTrip({ crossingBorders: true });
    const { tripItems, tripTasks } = autoFillTrip(trip, masterItems, taskTemplates, testContext());
    expect(names(tripItems)).toEqual(['Passport', 'T-shirt', 'Toothbrush']);
    expect(names(tripTasks)).toEqual(['Check travel insurance', 'Water the plants']);
    expect(tripItems.every((i) => i.tripId === 'trip-1')).toBe(true);
    expect(tripTasks.every((t) => t.tripId === 'trip-1' && !t.done && !t.touched)).toBe(true);
    expect(new Set([...tripItems, ...tripTasks].map((r) => r.id)).size).toBe(5);
  });
});

describe('rule 2: snapshot from the master item', () => {
  it('copies name, category, pack-last and keep-in-cabin, with quantity 1 and no bag', () => {
    const master = masterItems.find((m) => m.id === 'item-passport')!;
    const item = tripItemFromMaster(master, 'trip-1', testContext());
    expect(item).toMatchObject({
      masterItemId: 'item-passport',
      name: 'Passport',
      categoryId: 'cat-docs',
      packLast: false,
      keepInCabin: true,
      quantity: 1,
      bagId: null,
      packed: false,
      toBuy: false,
      touched: false,
      removedByUser: false,
      occasionId: null,
      deletedAt: null,
    });
  });

  it('is not changed by later masterfile edits', () => {
    const master = { ...masterItems.find((m) => m.id === 'item-toothbrush')! };
    const item = tripItemFromMaster(master, 'trip-1', testContext());
    master.name = 'Electric toothbrush';
    master.packLast = false;
    master.categoryId = 'cat-clothes';
    expect(item.name).toBe('Toothbrush');
    expect(item.packLast).toBe(true);
    expect(item.categoryId).toBe('cat-wash');
  });
});
