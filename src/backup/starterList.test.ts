// The example list that comes with the app (SPEC.md, "Friend-ready"), loaded only when it is needed.
import 'fake-indexeddb/auto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BaggageControlDB } from '../db/db';
import { TAG_BORDERS, TAG_FLYING } from '../db/types';
import { NOW } from '../test/fixture';
import { packingRecords } from '../test/packingFixture';
import { readAllData } from './exportBackup';
import { BACKUP_FORMAT, BACKUP_VERSION, parseBackup } from './format';
import { replaceAllData } from './importBackup';
import { fileChosen, IMPORT_START, importFlow, type ImportEvent, type ImportState } from './importFlow';
import { EXAMPLE_LIST, loadStarterListText, starterListRecords } from './starterList';

// The file as it is on disk, read here by the test only, to check that loading it on demand changes nothing in it.
const onDisk = import.meta.glob<string>('./starter-list.json', { query: '?raw', import: 'default', eager: true })['./starter-list.json'];

let STARTER_LIST_TEXT: string;
beforeAll(async () => {
  STARTER_LIST_TEXT = await loadStarterListText();
});

let db: BaggageControlDB | undefined;
afterEach(async () => {
  await db?.delete();
  db = undefined;
});

describe('the example list', () => {
  it('passes the existing import check exactly as it is', () => {
    const result = parseBackup(STARTER_LIST_TEXT, NOW);
    if (!result.ok) throw new Error(`The example list should be valid: ${result.errors.join('; ')}`);
    expect(result.counts).toEqual({
      categories: 13,
      tags: 5,
      masterItems: 80,
      taskTemplates: 4,
      trips: 0,
      bags: 0,
      tripItems: 0,
      occasions: 0,
      tripTasks: 0,
    });
  });

  it('is in the Backup file layout, with the two system tags under their fixed IDs', async () => {
    const file = JSON.parse(STARTER_LIST_TEXT) as { format: unknown; version: unknown };
    expect(file.format).toBe(BACKUP_FORMAT);
    expect(file.version).toBe(BACKUP_VERSION);
    const tags = (await starterListRecords(NOW)).tags;
    expect(tags.find((t) => t.id === TAG_FLYING)).toMatchObject({ name: 'Flying', kind: 'system' });
    expect(tags.find((t) => t.id === TAG_BORDERS)).toMatchObject({ name: 'Crossing borders', kind: 'system' });
  });

  it('reads with no category or tag archived, and every timestamp filled', async () => {
    const records = await starterListRecords(NOW);
    expect(records.categories.every((c) => c.archived === false)).toBe(true);
    expect(records.tags.every((t) => t.archived === false)).toBe(true);
    expect(records.masterItems.every((m) => m.createdAt === NOW && m.updatedAt === NOW && m.deletedAt === null)).toBe(true);
  });

  it('holds no trips or anything else from a real trip', async () => {
    const records = await starterListRecords(NOW);
    expect([records.trips, records.bags, records.tripItems, records.occasions, records.tripTasks].every((list) => list.length === 0)).toBe(true);
  });

  it('includes the examples used in the iPhone checks: Swimwear with the Beach tag, and Medicines and first aid', async () => {
    const records = await starterListRecords(NOW);
    expect(records.masterItems.find((m) => m.name === 'Swimwear')?.tagIds).toContain('tag-beach');
    expect(records.categories.map((c) => c.name)).toContain('Medicines and first aid');
  });

  it('is offered to the import screen under the name "Example list", with a way to load its text', async () => {
    expect(EXAMPLE_LIST.fileName).toBe('Example list');
    expect(await EXAMPLE_LIST.load()).toBe(STARTER_LIST_TEXT);
  });

  it('is written by the existing import code, and survives the database closing', async () => {
    db = new BaggageControlDB('starter-list-test');
    await replaceAllData(db, await starterListRecords(NOW));
    db.close();
    db = new BaggageControlDB('starter-list-test');
    expect(await db.categories.count()).toBe(13);
    expect(await db.masterItems.count()).toBe(80);
    expect((await db.categories.get('cat-medicines-and-first-aid'))?.archived).toBe(false);
  });
});

describe('Use the example list in Settings: the existing import steps, from the same code', () => {
  /** What the button does: the example list is loaded, then chosen as a file would be (src/components/ImportBackup.tsx). */
  const exampleChosen = (phoneHasData: boolean) => fileChosen(EXAMPLE_LIST.fileName, STARTER_LIST_TEXT, phoneHasData, NOW);

  /**
   * Runs the steps as the import screen does: the data is replaced only when the
   * flow reaches the import, which only the confirmation's Replace all data can start.
   */
  async function runOn(db: BaggageControlDB, events: ImportEvent[]): Promise<ImportState> {
    let state: ImportState = IMPORT_START;
    for (const event of events) {
      state = importFlow(state, event);
      if (state.step === 'importing') {
        await replaceAllData(db, state.file.records);
        state = importFlow(state, { type: 'importSucceeded' });
      }
    }
    return state;
  }

  async function phoneWithData() {
    db = new BaggageControlDB('example-list-settings-test');
    await replaceAllData(db, packingRecords());
    return db;
  }

  it('shows the example list’s record counts, under its own name', () => {
    const state = importFlow(IMPORT_START, exampleChosen(true));
    if (state.step !== 'offerExport') throw new Error(`Expected the export offer, got ${state.step}`);
    expect(state.file.fileName).toBe('Example list');
    expect(state.file.counts).toMatchObject({ categories: 13, tags: 5, masterItems: 80, taskTemplates: 4, trips: 0 });
  });

  it('on a phone with data, offers to export it first, before anything can be replaced', () => {
    const offer = importFlow(IMPORT_START, exampleChosen(true));
    expect(offer.step).toBe('offerExport');
    expect(importFlow(offer, { type: 'replace' })).toBe(offer);
  });

  it('after the export, or Skip, still asks for confirmation before replacing everything', () => {
    expect(importFlow(importFlow(IMPORT_START, exampleChosen(true)), { type: 'exported' })).toMatchObject({ step: 'confirm', exported: true });
    expect(importFlow(importFlow(IMPORT_START, exampleChosen(true)), { type: 'skipExport' })).toMatchObject({ step: 'confirm', exported: false });
  });

  it('replaces nothing when cancelled at the export offer', async () => {
    const db = await phoneWithData();
    const before = await readAllData(db);
    expect(await runOn(db, [exampleChosen(true), { type: 'cancel' }])).toEqual(IMPORT_START);
    expect(await readAllData(db)).toEqual(before);
  });

  it('replaces nothing when cancelled at the confirmation, after exporting or skipping', async () => {
    const db = await phoneWithData();
    const before = await readAllData(db);
    await runOn(db, [exampleChosen(true), { type: 'exported' }, { type: 'cancel' }]);
    await runOn(db, [exampleChosen(true), { type: 'skipExport' }, { type: 'cancel' }]);
    expect(await readAllData(db)).toEqual(before);
  });

  it('replaces everything with the example list only once the user confirms', async () => {
    const db = await phoneWithData();
    expect(await db.categories.get('cat-peptides')).toBeDefined();
    const state = await runOn(db, [exampleChosen(true), { type: 'skipExport' }, { type: 'replace' }]);
    expect(state).toMatchObject({ step: 'done', counts: { categories: 13, masterItems: 80 } });
    expect(await db.categories.get('cat-peptides')).toBeUndefined();
    expect(await db.masterItems.count()).toBe(80);
  });

  it('on a phone with no data, skips the export offer but still asks for confirmation', () => {
    expect(importFlow(IMPORT_START, exampleChosen(false))).toMatchObject({ step: 'confirm', exported: false });
  });
});

describe('loading on demand (SPEC.md, "Friend-ready")', () => {
  const stripped = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const sources = Object.entries(
    import.meta.glob<string>(['../**/*.{ts,tsx}', '!../**/*.test.ts'], { query: '?raw', import: 'default', eager: true }),
  ).map(([path, text]) => ({ path, text: stripped(text) }));

  it('finds the source files, so the checks below look at something', () => {
    expect(sources.length).toBeGreaterThan(50);
    expect(sources.map((s) => s.path)).toContain('./starterList.ts');
  });

  it('is fetched with a dynamic import, in one place, so it is a separate file and not part of the main script', () => {
    const asked = sources.filter((s) => /import\(\s*['"][^'"]*starter-list\.json/.test(s.text)).map((s) => s.path);
    expect(asked).toEqual(['./starterList.ts']);
  });

  it('is never imported statically anywhere, since that would put it back in the main script', () => {
    // import x from '...', import '...', export ... from '...': none may name the file.
    const fixed = /(?:^|\n)\s*(?:import|export)\b[^;()]*?(?:from\s*)?['"][^'"]*starter-list/;
    expect(sources.filter((s) => fixed.test(s.text)).map((s) => s.path)).toEqual([]);
  });

  it('loads the file exactly as it is on disk, so its content is not changed', async () => {
    expect(onDisk).toBeTruthy();
    expect(await loadStarterListText()).toBe(onDisk);
  });

  it('is only loaded when asked for: the module holds no text of its own until then', async () => {
    const module = await import('./starterList');
    expect(Object.keys(module).sort()).toEqual(['EXAMPLE_LIST', 'loadStarterListText', 'starterListRecords']);
    expect(Object.values(module).some((value) => typeof value === 'string')).toBe(false);
  });

  it('still passes the existing import check once loaded, with every record in the Backup file layout', async () => {
    const result = parseBackup(await loadStarterListText(), NOW);
    expect(result.ok).toBe(true);
    expect((await starterListRecords(NOW)).masterItems).toHaveLength(80);
  });

  it('says so in plain words when the file cannot be loaded, and writes nothing', async () => {
    vi.resetModules();
    vi.doMock('./starter-list.json?raw', () => {
      throw new Error('Failed to fetch dynamically imported module');
    });
    try {
      const { loadStarterListText: load, starterListRecords: records } = await import('./starterList');
      await expect(load()).rejects.toThrow('The example list could not be loaded. Nothing was changed.');
      await expect(records(NOW)).rejects.toThrow('The example list could not be loaded. Nothing was changed.');
    } finally {
      vi.doUnmock('./starter-list.json?raw');
      vi.resetModules();
    }
  });
});
