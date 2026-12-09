import { describe, expect, it } from 'vitest';
import { NOW, seedFixture } from '../test/fixture';
import { parseBackup } from './format';

const parse = (data: unknown) => parseBackup(JSON.stringify(data), NOW);
const errorsOf = (data: unknown) => {
  const result = parse(data);
  if (result.ok) throw new Error('Expected the import to be rejected');
  return result.errors.join('\n');
};

describe('import: reading a backup in the seed.json layout', () => {
  it('accepts the fixture and counts each list', () => {
    const result = parse(seedFixture());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.counts).toEqual({
      categories: 3,
      tags: 5,
      masterItems: 9,
      taskTemplates: 5,
      trips: 0,
      bags: 0,
      tripItems: 0,
      occasions: 0,
      tripTasks: 0,
    });
  });

  it('fills missing createdAt, updatedAt and deletedAt, and a missing tag archived flag', () => {
    const result = parse(seedFixture());
    if (!result.ok) throw new Error(result.errors.join());
    const sock = result.records.masterItems.find((m) => m.id === 'item-ski-socks')!;
    expect(sock).toMatchObject({ createdAt: NOW, updatedAt: NOW, deletedAt: null });
    expect(result.records.tags.every((t) => t.archived === false)).toBe(true);
  });

  it('keeps timestamps that are present, as exports will have them', () => {
    const data = seedFixture();
    Object.assign(data.categories[0], {
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
      deletedAt: '2026-03-01T00:00:00.000Z',
    });
    const result = parse(data);
    if (!result.ok) throw new Error(result.errors.join());
    expect(result.records.categories[0]).toMatchObject({
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
      deletedAt: '2026-03-01T00:00:00.000Z',
    });
  });

  it('accepts readable string IDs and matches references on the exact string', () => {
    const result = parse(seedFixture());
    if (!result.ok) throw new Error(result.errors.join());
    expect(result.records.masterItems[0]).toMatchObject({ id: 'item-tshirt', categoryId: 'cat-clothes' });
    const data = seedFixture();
    data.masterItems[0].categoryId = 'Cat-Clothes';
    expect(errorsOf(data)).toContain('"categoryId" refers to "Cat-Clothes"');
  });

  it('drops fields that are not part of the layout', () => {
    const data = seedFixture();
    Object.assign(data.categories[0], { colour: 'blue' });
    const result = parse(data);
    if (!result.ok) throw new Error(result.errors.join());
    expect(result.records.categories[0]).not.toHaveProperty('colour');
  });

  it('reads trips, bags, trip items, occasions and trip tasks when a backup has them', () => {
    const data = seedFixture();
    const stamp = { createdAt: NOW, updatedAt: NOW, deletedAt: null };
    data.trips = [{ ...stamp, id: 'trip-a', name: 'A', destination: 'B', startDate: '2027-05-01', endDate: '2027-05-03', flying: true, crossingBorders: false, activeTagIds: ['tag-ski'] }];
    data.bags = [{ ...stamp, id: 'bag-a', tripId: 'trip-a', name: 'On me', kind: 'other', isOnMe: true, order: 1 }];
    data.occasions = [{ ...stamp, id: 'occ-a', tripId: 'trip-a', name: 'Dinner', date: '2027-05-02', time: '', note: '' }];
    data.tripItems = [{ ...stamp, id: 'ti-a', tripId: 'trip-a', masterItemId: '', name: 'Hat', categoryId: 'cat-clothes', quantity: 1, bagId: 'bag-a', packed: false, toBuy: false, note: '', packLast: false, keepInCabin: false, occasionId: 'occ-a', occasionDescription: 'Straw', touched: false, removedByUser: false }];
    data.tripTasks = [{ ...stamp, id: 'tt-a', tripId: 'trip-a', templateId: 'task-check-in', name: 'Check in online', done: false, order: 1, touched: false, removedByUser: false }];
    const result = parse(data);
    if (!result.ok) throw new Error(result.errors.join());
    // Empty references and an empty time are stored as null.
    expect(result.records.tripItems[0].masterItemId).toBeNull();
    expect(result.records.occasions[0].time).toBeNull();
    expect(result.counts.tripItems).toBe(1);
  });

  it('reads a trip task without addedByHand, as in a file made before phase 7, as false', () => {
    const data = seedFixture();
    const stamp = { createdAt: NOW, updatedAt: NOW, deletedAt: null };
    data.trips = [{ ...stamp, id: 'trip-a', name: 'A', destination: 'B', startDate: '2027-05-01', endDate: '2027-05-03', flying: true, crossingBorders: false, activeTagIds: [] }];
    data.tripTasks = [
      { ...stamp, id: 'tt-old', tripId: 'trip-a', templateId: 'task-check-in', name: 'Check in online', done: false, order: 2, touched: true, removedByUser: false },
      { ...stamp, id: 'tt-new', tripId: 'trip-a', templateId: null, name: 'Book the taxi', done: false, order: 9, touched: true, removedByUser: false, addedByHand: true },
    ];
    expect(data.version).toBe(1);
    const result = parse(data);
    if (!result.ok) throw new Error(result.errors.join());
    expect(result.records.tripTasks.map((t) => [t.id, t.addedByHand])).toEqual([
      ['tt-old', false],
      ['tt-new', true],
    ]);
  });

  it('still rejects an addedByHand that is not true or false', () => {
    const data = seedFixture();
    const stamp = { createdAt: NOW, updatedAt: NOW, deletedAt: null };
    data.trips = [{ ...stamp, id: 'trip-a', name: 'A', destination: 'B', startDate: '2027-05-01', endDate: '2027-05-03', flying: true, crossingBorders: false, activeTagIds: [] }];
    data.tripTasks = [{ ...stamp, id: 'tt-a', tripId: 'trip-a', templateId: null, name: 'X', done: false, order: 1, touched: true, removedByUser: false, addedByHand: 'yes' }];
    expect(errorsOf(data)).toContain('tripTasks "tt-a": "addedByHand" should be true or false');
  });
});

describe('import: rejecting a file that is not a valid backup', () => {
  it('rejects text that is not JSON', () => {
    const result = parseBackup('{ not json', NOW);
    expect(result.ok).toBe(false);
  });

  it('rejects the wrong format', () => {
    expect(errorsOf({ ...seedFixture(), format: 'something-else' })).toContain('not a Baggage Control backup');
  });

  it('rejects a newer version, and a missing version', () => {
    expect(errorsOf({ ...seedFixture(), version: 2 })).toContain('newer version');
    const { version: _version, ...noVersion } = seedFixture();
    expect(errorsOf(noVersion)).toContain('"version" should be 1');
  });

  it('rejects a backup with a list missing', () => {
    const { occasions: _occasions, ...rest } = seedFixture();
    expect(errorsOf(rest)).toContain('The list "occasions" is missing');
  });

  it('rejects a record without an id, and a repeated id', () => {
    const noId = seedFixture();
    noId.categories.push({ name: 'Extra', order: 4 } as never);
    expect(errorsOf(noId)).toContain('categories #4 has no id');
    const repeated = seedFixture();
    repeated.tags.push({ id: 'tag-ski', name: 'Ski again', kind: 'activity' });
    expect(errorsOf(repeated)).toContain('tags "tag-ski" appears more than once');
  });

  it('rejects references to records that are not in the file', () => {
    const data = seedFixture();
    data.masterItems[0].tagIds = ['tag-hiking'];
    data.taskTemplates[0].tagIds = ['tag-gone'];
    const errors = errorsOf(data);
    expect(errors).toContain('masterItems "item-tshirt": "tagIds" refers to "tag-hiking", which is not in "tags"');
    expect(errors).toContain('taskTemplates "task-water-plants": "tagIds" refers to "tag-gone"');
  });

  it('rejects missing or wrongly typed fields, naming them', () => {
    const data = seedFixture();
    delete (data.masterItems[1] as Partial<(typeof data.masterItems)[number]>).defaultOn;
    (data.categories[0] as { order: unknown }).order = 'first';
    (data.tags[2] as { kind: string }).kind = 'sport';
    const errors = errorsOf(data);
    expect(errors).toContain('masterItems "item-toothbrush" is missing "defaultOn"');
    expect(errors).toContain('categories "cat-clothes": "order" should be a number');
    expect(errors).toContain('tags "tag-ski": "kind" should be one of "activity", "system"');
  });
});
