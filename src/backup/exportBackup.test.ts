import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BaggageControlDB } from '../db/db';
import type { AllRecords } from '../db/types';
import { LIST_NAMES } from '../db/types';
import { saveMasterItems } from '../masterfile/store';
import { archiveItem } from '../masterfile/edit';
import { isLive, type RuleContext } from '../rules/context';
import { fixtureRecords, LATER, NOW } from '../test/fixture';
import { emptyTripDraft } from '../trips/draft';
import { removeItemFromTrip, setItemPacked } from '../trips/itemStore';
import { addOccasion, addOccasionItem } from '../trips/occasionStore';
import { createTrip, deleteTripInDb } from '../trips/store';
import { addTasksToTrip, removeTaskFromTrip, setTaskDone } from '../trips/taskStore';
import {
  backupFile,
  backupFileName,
  backupJson,
  exportMessage,
  readAllData,
  recordTotal,
  saveFile,
  type SaveTarget,
} from './exportBackup';
import { BACKUP_FORMAT, BACKUP_VERSION, parseBackup } from './format';
import { replaceAllData } from './importBackup';

let n = 0;
const open: BaggageControlDB[] = [];
function freshDb() {
  const db = new BaggageControlDB(`export-test-${++n}`);
  open.push(db);
  return db;
}
afterEach(async () => {
  for (const db of open.splice(0)) await db.delete();
});

/** Unique, predictable ids across a whole test. */
function ids(prefix: string, now: string = NOW): RuleContext {
  let i = 0;
  return { now, newId: () => `${prefix}-${++i}` };
}

/**
 * A phone in use, built with the app's own store functions: two trips, one of
 * them deleted, ticked and removed items, an occasion with an item, tasks
 * auto-filled, added by hand, ticked and removed, and an archived master item.
 */
async function phoneInUse(): Promise<BaggageControlDB> {
  const db = freshDb();
  await replaceAllData(db, fixtureRecords());
  const ctx = ids('rec');
  const draft = { ...emptyTripDraft('2027-03-01'), name: 'Ski week', flying: true, crossingBorders: true, activeTagIds: ['tag-ski'] };
  const { trip, tripItems } = await createTrip(db, draft, ctx);
  await setItemPacked(db, tripItems[0].id, true, LATER);
  await removeItemFromTrip(db, tripItems[1].id, LATER);

  await addTasksToTrip(db, trip.id, { templateIds: [], oneOffs: ['Print the tickets'] }, ctx);
  const checkIn = (await db.tripTasks.toArray()).find((t) => t.name === 'Check in online')!;
  await setTaskDone(db, checkIn.id, true, LATER);
  const water = (await db.tripTasks.toArray()).find((t) => t.name === 'Water the plants')!;
  await removeTaskFromTrip(db, water.id, LATER);

  const dinner = await addOccasion(db, trip.id, { name: 'Dinner', date: '2027-03-03', time: '19:30', note: 'Smart' }, ctx);
  await addOccasionItem(db, dinner.id, { kind: 'master', masterItemId: 'item-tshirt', description: 'White linen' }, ctx);

  const sunglasses = (await db.masterItems.get('item-sunglasses'))!;
  await saveMasterItems(db, [archiveItem(sunglasses, LATER)]);

  const { trip: cancelled } = await createTrip(db, { ...emptyTripDraft('2027-05-01'), name: 'Cancelled' }, ctx);
  await deleteTripInDb(db, cancelled.id, LATER);
  return db;
}

const deletedIn = (records: AllRecords) =>
  Object.fromEntries(LIST_NAMES.map((name) => [name, records[name].filter((r) => !isLive(r)).length]));

describe('export: the file name', () => {
  it('is baggage-control-backup-YYYY-MM-DD.json with today’s date on the phone', () => {
    expect(backupFileName(new Date(2026, 11, 9, 23, 59))).toBe('baggage-control-backup-2026-12-09.json');
    expect(backupFileName(new Date(2027, 0, 5, 0, 1))).toBe('baggage-control-backup-2027-01-05.json');
  });
});

describe('export: every record, deleted ones included', () => {
  it('reads every list, including deleted trips, removed items and tasks, and archived items', async () => {
    const db = await phoneInUse();
    const all = await readAllData(db);
    expect(Object.keys(all)).toEqual([...LIST_NAMES]);
    expect(all.trips.map((t) => [t.name, t.deletedAt !== null])).toEqual(
      expect.arrayContaining([
        ['Ski week', false],
        ['Cancelled', true],
      ]),
    );
    const deleted = deletedIn(all);
    expect(deleted.trips).toBe(1);
    expect(deleted.bags).toBeGreaterThan(0); // the cancelled trip's bags
    expect(deleted.tripItems).toBeGreaterThan(1); // the removed item and the cancelled trip's items
    expect(deleted.tripTasks).toBeGreaterThan(1); // the removed task and the cancelled trip's tasks
    expect(all.masterItems.find((m) => m.id === 'item-sunglasses')).toMatchObject({ archived: true, deletedAt: null });
    // Nothing is left out: the counts match the tables.
    for (const name of LIST_NAMES) expect(all[name]).toHaveLength(await db.tableFor(name).count());
  });
});

describe('export: a valid file in the Backup file layout', () => {
  it('has format and version first, then the nine lists in layout order', async () => {
    const db = await phoneInUse();
    const file = JSON.parse(backupJson(await readAllData(db))) as Record<string, unknown>;
    expect(Object.keys(file)).toEqual(['format', 'version', ...LIST_NAMES]);
    expect(file.format).toBe(BACKUP_FORMAT);
    expect(file.format).toBe('packing-app-backup');
    expect(file.version).toBe(BACKUP_VERSION);
    expect(file.version).toBe(1);
    for (const name of LIST_NAMES) expect(Array.isArray(file[name])).toBe(true);
  });

  it('gives every record its id, createdAt, updatedAt and deletedAt', async () => {
    const db = await phoneInUse();
    const file = JSON.parse(backupJson(await readAllData(db))) as Record<string, Record<string, unknown>[]>;
    for (const name of LIST_NAMES) {
      for (const record of file[name]) {
        expect(typeof record.id).toBe('string');
        expect(typeof record.createdAt).toBe('string');
        expect(typeof record.updatedAt).toBe('string');
        expect(record).toHaveProperty('deletedAt');
      }
    }
  });

  it('is accepted by the import check, which finds exactly the fields of the layout on every record', async () => {
    const db = await phoneInUse();
    const all = await readAllData(db);
    const parsed = parseBackup(backupJson(all), 'not-used');
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
    // The import check drops fields outside the layout and fails on missing ones,
    // so equal records mean every record carries exactly the layout's fields.
    expect(parsed.records).toEqual(all);
    expect(parsed.counts).toEqual(Object.fromEntries(LIST_NAMES.map((name) => [name, all[name].length])));
  });

  it('carries addedByHand on trip tasks', async () => {
    const db = await phoneInUse();
    const file = JSON.parse(backupJson(await readAllData(db))) as { tripTasks: { name: string; addedByHand: boolean }[] };
    expect(file.tripTasks.find((t) => t.name === 'Print the tickets')?.addedByHand).toBe(true);
    expect(file.tripTasks.find((t) => t.name === 'Check in online')?.addedByHand).toBe(false);
  });

  it('exports an empty phone as nine empty lists that import cleanly', async () => {
    const db = freshDb();
    const text = backupJson(await readAllData(db));
    const parsed = parseBackup(text, NOW);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(recordTotal(parsed.records)).toBe(0);
  });

  it('makes a JSON file with the backup name and the same text', async () => {
    const records = fixtureRecords();
    const file = backupFile(records, new Date(2026, 11, 9, 12, 0));
    expect(file.name).toBe('baggage-control-backup-2026-12-09.json');
    expect(file.type).toBe('application/json');
    expect(await file.text()).toBe(backupJson(records));
  });
});

describe('export then import: a round trip', () => {
  it('restores identical data, deleted records included, over whatever was on the phone', async () => {
    const source = await phoneInUse();
    const original = await readAllData(source);
    const text = backupJson(original);

    // The phone being restored already holds other data, which must all go.
    const target = freshDb();
    await replaceAllData(target, fixtureRecords());
    await createTrip(target, { ...emptyTripDraft('2028-01-01'), name: 'Something else' }, ids('other'));

    const parsed = parseBackup(text, 'not-used');
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
    await replaceAllData(target, parsed.records);

    const restored = await readAllData(target);
    expect(restored).toEqual(original);
    expect(deletedIn(restored)).toEqual(deletedIn(original));
    expect(restored.trips.map((t) => t.name)).not.toContain('Something else');
    // Exporting the restored phone gives exactly the same file.
    expect(backupJson(restored)).toBe(text);
  });
});

describe('export: saving the file', () => {
  const file = backupFile(fixtureRecords(), new Date(2026, 11, 9));

  function target(overrides: Partial<SaveTarget> = {}): SaveTarget & { download: ReturnType<typeof vi.fn> } {
    return {
      canShare: vi.fn(() => true),
      share: vi.fn(async () => undefined),
      download: vi.fn(),
      ...overrides,
    } as SaveTarget & { download: ReturnType<typeof vi.fn> };
  }

  it('opens the share sheet with the file where the phone can share files, and downloads nothing', async () => {
    const t = target();
    expect(await saveFile(file, t)).toBe('shared');
    expect(t.share).toHaveBeenCalledWith({ files: [file] });
    expect(t.download).not.toHaveBeenCalled();
  });

  it('opens the share sheet before anything is awaited, so it stays tied to the tap', () => {
    const t = target();
    void saveFile(file, t);
    expect(t.share).toHaveBeenCalledTimes(1);
  });

  it('saves nothing when the share sheet is closed', async () => {
    const t = target({ share: vi.fn(async () => Promise.reject(new DOMException('Share cancelled', 'AbortError'))) });
    expect(await saveFile(file, t)).toBe('cancelled');
    expect(t.download).not.toHaveBeenCalled();
  });

  it('falls back to a download where files cannot be shared', async () => {
    const cannot = target({ canShare: vi.fn(() => false) });
    expect(await saveFile(file, cannot)).toBe('downloaded');
    expect(cannot.share).not.toHaveBeenCalled();
    expect(cannot.download).toHaveBeenCalledWith(file);

    const noShare = target({ canShare: undefined, share: undefined });
    expect(await saveFile(file, noShare)).toBe('downloaded');
    expect(noShare.download).toHaveBeenCalledWith(file);
  });

  it('falls back to a download when sharing fails for any other reason', async () => {
    const t = target({ share: vi.fn(async () => Promise.reject(new DOMException('No', 'NotAllowedError'))) });
    expect(await saveFile(file, t)).toBe('downloaded');
    expect(t.download).toHaveBeenCalledWith(file);
  });

  it('reports the result when the export finishes', () => {
    const name = 'baggage-control-backup-2026-12-09.json';
    expect(exportMessage('shared', name, 412)).toBe(`Backup packed: “${name}”, 412 records, deleted ones included.`);
    expect(exportMessage('downloaded', name, 1)).toBe(`Backup downloaded: “${name}”, 1 record, deleted ones included.`);
    expect(exportMessage('cancelled', name, 412)).toBe('Export cancelled. Nothing was saved.');
  });

  it('counts records across all nine lists', () => {
    expect(recordTotal(fixtureRecords())).toBe(3 + 5 + 9 + 5);
  });
});
