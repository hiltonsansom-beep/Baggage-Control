// A small fixture for the bulk actions on the Packing tab (phase 7b), in the backup
// file layout like src/test/fixture.ts. It uses only the item, tag and category
// names the project owner asked for in examples: Passport (Crossing borders tag),
// Power bank, Swim shorts (Beach tag), Ski goggles (Ski tag), the Ski and Beach
// activity tags and the Peptides and injection kit category. Which category each
// item sits in is arbitrary here: the tests only need lines in more than one
// category, one of them pack last. Clothes and Documents are the category names
// src/test/fixture.ts already uses. Nothing here is real personal data.
import { parseBackup } from '../backup/format';
import type { AllRecords } from '../db/types';
import { NOW } from './fixture';

export function packingSeed() {
  return {
    format: 'packing-app-backup',
    version: 1,
    categories: [
      { id: 'cat-peptides', name: 'Peptides and injection kit', order: 1 },
      { id: 'cat-clothes', name: 'Clothes', order: 2 },
      { id: 'cat-docs', name: 'Documents', order: 3 },
    ],
    tags: [
      { id: 'tag-flying', name: 'Flying', kind: 'system' },
      { id: 'tag-borders', name: 'Crossing borders', kind: 'system' },
      { id: 'tag-ski', name: 'Ski', kind: 'activity' },
      { id: 'tag-beach', name: 'Beach', kind: 'activity' },
    ],
    masterItems: [
      item('item-power-bank', 'Power bank', 'cat-peptides', 1, []),
      item('item-ski-goggles', 'Ski goggles', 'cat-peptides', 2, ['tag-ski'], { packLast: true }),
      item('item-swim-shorts', 'Swim shorts', 'cat-clothes', 1, ['tag-beach']),
      item('item-passport', 'Passport', 'cat-docs', 1, ['tag-borders'], { keepInCabin: true }),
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
export function packingRecords(): AllRecords {
  const result = parseBackup(JSON.stringify(packingSeed()), NOW);
  if (!result.ok) throw new Error(`Fixture is invalid: ${result.errors.join('; ')}`);
  return result.records;
}
