// The example list bundled with the app (SPEC.md, "Friend-ready").
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { BaggageControlDB } from '../db/db';
import { TAG_BORDERS, TAG_FLYING } from '../db/types';
import { NOW } from '../test/fixture';
import { packingRecords } from '../test/packingFixture';
import { readAllData } from './exportBackup';
import { BACKUP_FORMAT, BACKUP_VERSION, parseBackup } from './format';
import { replaceAllData } from './importBackup';
import { fileChosen, IMPORT_START, importFlow, type ImportEvent, type ImportState } from './importFlow';
import { EXAMPLE_LIST, STARTER_LIST_TEXT, starterListRecords } from './starterList';

let db: BaggageControlDB | undefined;
afterEach(async () => {
  await db?.delete();
  db = undefined;
});

describe('the bundled example list', () => {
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

  it('is in the Backup file layout, with the two system tags under their fixed IDs', () => {
    const file = JSON.parse(STARTER_LIST_TEXT) as { format: unknown; version: unknown };
    expect(file.format).toBe(BACKUP_FORMAT);
    expect(file.version).toBe(BACKUP_VERSION);
    const tags = starterListRecords(NOW).tags;
    expect(tags.find((t) => t.id === TAG_FLYING)).toMatchObject({ name: 'Flying', kind: 'system' });
    expect(tags.find((t) => t.id === TAG_BORDERS)).toMatchObject({ name: 'Crossing borders', kind: 'system' });
  });

  it('reads with no category or tag archived, and every timestamp filled', () => {
    const records = starterListRecords(NOW);
    expect(records.categories.every((c) => c.archived === false)).toBe(true);
    expect(records.tags.every((t) => t.archived === false)).toBe(true);
    expect(records.masterItems.every((m) => m.createdAt === NOW && m.updatedAt === NOW && m.deletedAt === null)).toBe(true);
  });

  it('holds no trips or anything else from a real trip', () => {
    const records = starterListRecords(NOW);
    expect([records.trips, records.bags, records.tripItems, records.occasions, records.tripTasks].every((list) => list.length === 0)).toBe(true);
  });

  it('includes the examples used in the iPhone checks: Swimwear with the Beach tag, and Medicines and first aid', () => {
    const records = starterListRecords(NOW);
    expect(records.masterItems.find((m) => m.name === 'Swimwear')?.tagIds).toContain('tag-beach');
    expect(records.categories.map((c) => c.name)).toContain('Medicines and first aid');
  });

  it('is offered to the import screen under the name "Example list", with the bundled text', () => {
    expect(EXAMPLE_LIST).toEqual({ fileName: 'Example list', text: STARTER_LIST_TEXT });
  });

  it('is written by the existing import code, and survives the database closing', async () => {
    db = new BaggageControlDB('starter-list-test');
    await replaceAllData(db, starterListRecords(NOW));
    db.close();
    db = new BaggageControlDB('starter-list-test');
    expect(await db.categories.count()).toBe(13);
    expect(await db.masterItems.count()).toBe(80);
    expect((await db.categories.get('cat-medicines-and-first-aid'))?.archived).toBe(false);
  });
});

describe('Use the example list in Settings: the existing import steps, from the same code', () => {
  /** What the button does: the example list is chosen as a file would be (src/components/ImportBackup.tsx). */
  const exampleChosen = (phoneHasData: boolean) => fileChosen(EXAMPLE_LIST.fileName, EXAMPLE_LIST.text, phoneHasData, NOW);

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
