// A small fixture for rules 22 and 23 (changing a line's category on a trip, and
// alphabetical order), in the backup file layout like src/test/fixture.ts. It
// uses only the item, tag and category names the project owner asked for in
// examples: Passport (Crossing borders tag), Power bank, Swim shorts (Beach tag),
// Ski goggles (Ski tag), the Ski and Beach activity tags, and the Documents and
// essentials, Tech and chargers, Ski gear and Peptides and injection kit
// categories. Which category each item sits in is arbitrary here: the tests only
// need lines in more than one category. The category order (Peptides and
// injection kit, Documents and essentials, Tech and chargers, Ski gear) is not
// alphabetical, so a test can tell category order from name order. Nothing here is
// real personal data.
import { parseBackup } from '../backup/format';
import type { AllRecords } from '../db/types';
import { NOW } from './fixture';

export function categorySeed() {
  return {
    format: 'packing-app-backup',
    version: 1,
    categories: [
      { id: 'cat-peptides', name: 'Peptides and injection kit', order: 1 },
      { id: 'cat-docs', name: 'Documents and essentials', order: 2 },
      { id: 'cat-tech', name: 'Tech and chargers', order: 3 },
      { id: 'cat-ski', name: 'Ski gear', order: 4 },
    ],
    tags: [
      { id: 'tag-flying', name: 'Flying', kind: 'system' },
      { id: 'tag-borders', name: 'Crossing borders', kind: 'system' },
      { id: 'tag-ski', name: 'Ski', kind: 'activity' },
      { id: 'tag-beach', name: 'Beach', kind: 'activity' },
    ],
    masterItems: [
      item('item-passport', 'Passport', 'cat-docs', 1, ['tag-borders'], { keepInCabin: true }),
      item('item-power-bank', 'Power bank', 'cat-tech', 1, []),
      item('item-ski-goggles', 'Ski goggles', 'cat-ski', 1, ['tag-ski'], { packLast: true }),
      item('item-swim-shorts', 'Swim shorts', 'cat-peptides', 1, ['tag-beach']),
    ],
    taskTemplates: [] as unknown[],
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
  flags: Partial<{ packLast: boolean; keepInCabin: boolean }> = {},
) {
  return {
    id,
    name,
    categoryId,
    order,
    tagIds,
    defaultOn: true,
    packLast: flags.packLast ?? false,
    keepInCabin: flags.keepInCabin ?? false,
    archived: false,
  };
}

/** The fixture as typed records, read through the real import parser. */
export function categoryRecords(): AllRecords {
  const result = parseBackup(JSON.stringify(categorySeed()), NOW);
  if (!result.ok) throw new Error(`Fixture is invalid: ${result.errors.join('; ')}`);
  return result.records;
}
