// A small invented fixture in the backup file layout (SPEC.md, "Backup file
// layout"). Like seed.json it uses readable IDs, has no timestamps, and has no
// `archived` field on tags. Nothing here is real personal data.
import { parseBackup } from '../backup/format';
import type { AllRecords, Trip } from '../db/types';
import type { RuleContext } from '../rules/context';

export const NOW = '2027-01-15T10:00:00.000Z';
export const LATER = '2027-02-01T09:30:00.000Z';

export function seedFixture() {
  return {
    format: 'packing-app-backup',
    version: 1,
    categories: [
      { id: 'cat-clothes', name: 'Clothes', order: 1 },
      { id: 'cat-wash', name: 'Wash bag', order: 2 },
      { id: 'cat-docs', name: 'Documents', order: 3 },
    ],
    tags: [
      { id: 'tag-flying', name: 'Flying', kind: 'system' },
      { id: 'tag-borders', name: 'Crossing borders', kind: 'system' },
      { id: 'tag-ski', name: 'Ski', kind: 'activity' },
      { id: 'tag-beach', name: 'Beach', kind: 'activity' },
      { id: 'tag-city', name: 'City', kind: 'activity' },
    ],
    masterItems: [
      item('item-tshirt', 'T-shirt', 'cat-clothes', 1, []),
      item('item-toothbrush', 'Toothbrush', 'cat-wash', 1, [], { packLast: true }),
      item('item-passport', 'Passport', 'cat-docs', 1, ['tag-borders'], { keepInCabin: true }),
      item('item-boarding-pass', 'Boarding pass', 'cat-docs', 2, ['tag-flying'], { keepInCabin: true }),
      item('item-ski-socks', 'Ski socks', 'cat-clothes', 2, ['tag-ski']),
      item('item-sunglasses', 'Sunglasses', 'cat-clothes', 3, ['tag-ski', 'tag-beach']),
      item('item-swimsuit', 'Swimsuit', 'cat-clothes', 4, ['tag-beach']),
      item('item-umbrella', 'Umbrella', 'cat-clothes', 5, ['tag-city'], { defaultOn: false }),
      item('item-old-hat', 'Old hat', 'cat-clothes', 6, [], { archived: true }),
    ],
    taskTemplates: [
      { id: 'task-water-plants', name: 'Water the plants', tagIds: [], order: 1, archived: false },
      { id: 'task-check-in', name: 'Check in online', tagIds: ['tag-flying'], order: 2, archived: false },
      { id: 'task-insurance', name: 'Check travel insurance', tagIds: ['tag-borders'], order: 3, archived: false },
      { id: 'task-wax-skis', name: 'Wax the skis', tagIds: ['tag-ski'], order: 4, archived: false },
      { id: 'task-old', name: 'Retired task', tagIds: [], order: 5, archived: true },
    ],
    trips: [] as unknown[],
    bags: [] as unknown[],
    tripItems: [] as unknown[],
    occasions: [] as unknown[],
    tripTasks: [] as unknown[],
  };
}

function item(
  id: string,
  name: string,
  categoryId: string,
  order: number,
  tagIds: string[],
  flags: Partial<{ defaultOn: boolean; packLast: boolean; keepInCabin: boolean; archived: boolean }> = {},
) {
  return {
    id,
    name,
    categoryId,
    order,
    tagIds,
    defaultOn: flags.defaultOn ?? true,
    packLast: flags.packLast ?? false,
    keepInCabin: flags.keepInCabin ?? false,
    archived: flags.archived ?? false,
  };
}

/** The fixture as typed records, read through the real import parser. */
export function fixtureRecords(): AllRecords {
  const result = parseBackup(JSON.stringify(seedFixture()), NOW);
  if (!result.ok) throw new Error(`Fixture is invalid: ${result.errors.join('; ')}`);
  return result.records;
}

/** A rule context with a fixed time and predictable IDs: new-1, new-2, ... */
export function testContext(now: string = NOW): RuleContext {
  let n = 0;
  return { now, newId: () => `new-${++n}` };
}

export function makeTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    id: 'trip-1',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    name: 'Test trip',
    destination: 'Somewhere',
    startDate: '2027-03-01',
    endDate: '2027-03-08',
    flying: false,
    crossingBorders: false,
    activeTagIds: [],
    ...overrides,
  };
}
