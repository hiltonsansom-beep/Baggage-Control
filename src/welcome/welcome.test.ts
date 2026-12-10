// The welcome screen (SPEC.md, "Friend-ready" and rule 21).
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { backupJson, readAllData } from '../backup/exportBackup';
import { replaceAllData } from '../backup/importBackup';
import type { DateStore } from '../backup/lastExported';
import { BaggageControlDB } from '../db/db';
import { LIST_NAMES } from '../db/types';
import { saveFailureMessage, STORAGE_FULL_SAVE } from '../storage/errors';
import { NOW } from '../test/fixture';
import { packingRecords } from '../test/packingFixture';
import {
  chooseWelcomeStart,
  importIntoEmptyPhone,
  lastPageActions,
  lastPageOffer,
  offerWhenReopened,
  readWelcomeDone,
  recordWelcomeDone,
  shouldShowWelcomeAtLaunch,
  startEmptyRecords,
  WELCOME_DONE_KEY,
  welcomePages,
} from './welcome';

function memoryStore(): DateStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean);

describe('the pages', () => {
  const pages = welcomePages('choices');

  it('are six short pages, each with its own illustration, a title and one or two sentences', () => {
    expect(pages).toHaveLength(6);
    expect(new Set(pages.map((p) => p.illustration)).size).toBe(6);
    for (const page of pages) {
      expect(page.title.trim()).not.toBe('');
      expect(sentences(page.text).length).toBeGreaterThanOrEqual(1);
      expect(sentences(page.text).length).toBeLessThanOrEqual(2);
    }
  });

  it('explain, in order, the Masterfile, trips filling themselves, bags and the cabin warning, occasions and tasks, and backups', () => {
    expect(pages[0]).toMatchObject({ illustration: 'checklist', text: expect.stringContaining('Masterfile') });
    expect(pages[1].illustration).toBe('tags');
    expect(pages[1].text).toMatch(/activity tags/);
    expect(pages[1].text).toMatch(/flying and crossing borders switches/);
    expect(pages[2].illustration).toBe('bagWarning');
    expect(pages[2].text).toMatch(/bag/);
    expect(pages[2].text).toMatch(/cabin.*warning/);
    expect(pages[3].illustration).toBe('calendar');
    expect(pages[3].text).toMatch(/occasion/);
    expect(pages[3].text).toMatch(/Tasks/);
    expect(pages[4].illustration).toBe('savedFile');
    expect(pages[4].text).toMatch(/export a backup/);
    expect(pages[5].illustration).toBe('suitcase');
  });

  it('are in UK English', () => {
    const words = welcomePages('choices').concat(welcomePages('done')).map((p) => `${p.title} ${p.text}`).join(' ');
    expect(words).not.toMatch(/\b(color|favorite|organiz|center|traveler)/i);
  });

  it('differ only on the last page, which explains the choices when they are offered', () => {
    const done = welcomePages('done');
    expect(done.slice(0, 5)).toEqual(pages.slice(0, 5));
    expect(pages[5].text).toMatch(/example list.*backup.*start empty/);
    expect(done[5].text).not.toMatch(/example list|start empty/);
  });
});

describe('when it shows at launch', () => {
  it('shows only when the phone holds no data and the welcome screen has not been completed', () => {
    expect(shouldShowWelcomeAtLaunch(true, false)).toBe(true);
    expect(shouldShowWelcomeAtLaunch(true, true)).toBe(false);
    expect(shouldShowWelcomeAtLaunch(false, false)).toBe(false);
    expect(shouldShowWelcomeAtLaunch(false, true)).toBe(false);
  });

  it('records completion on the phone, so a later launch with no data does not show it again', () => {
    const store = memoryStore();
    expect(readWelcomeDone(store)).toBe(false);
    expect(shouldShowWelcomeAtLaunch(true, readWelcomeDone(store))).toBe(true);
    expect(recordWelcomeDone(new Date(NOW), store)).toBe(true);
    expect(store.data.get(WELCOME_DONE_KEY)).toBe(NOW);
    expect(shouldShowWelcomeAtLaunch(true, readWelcomeDone(store))).toBe(false);
  });

  it('never fails on a phone that will not keep the record: it simply may show again', () => {
    const broken: DateStore = {
      getItem: () => {
        throw new Error('no storage');
      },
      setItem: () => {
        throw new Error('no storage');
      },
    };
    expect(readWelcomeDone(broken)).toBe(false);
    expect(recordWelcomeDone(new Date(NOW), broken)).toBe(false);
    expect(readWelcomeDone(null)).toBe(false);
    expect(recordWelcomeDone(new Date(NOW), null)).toBe(false);
  });
});

describe('the last page (rule 21)', () => {
  it('offers the three choices only while the phone holds no data, and otherwise only Done', () => {
    expect(lastPageOffer(false)).toBe('choices');
    expect(lastPageOffer(true)).toBe('done');
    expect(lastPageActions('choices')).toEqual([
      { label: 'Use the example list', choice: 'example' },
      { label: 'Import a backup', choice: 'import' },
      { label: 'Start empty', choice: 'empty' },
    ]);
    expect(lastPageActions('done')).toEqual([{ label: 'Done', choice: null }]);
  });

  it('reopened from Settings when the phone holds data, offers only Done, never the choices', () => {
    const actions = lastPageActions(offerWhenReopened(false));
    expect(actions).toEqual([{ label: 'Done', choice: null }]);
    expect(actions.some((a) => a.choice !== null)).toBe(false);
  });

  it('reopened before it is known whether the phone holds data, also offers only Done', () => {
    expect(offerWhenReopened(undefined)).toBe('done');
  });

  it('reopened on a phone with no data, offers the choices again', () => {
    expect(offerWhenReopened(true)).toBe('choices');
  });
});

describe('the three choices', () => {
  let db: BaggageControlDB | undefined;
  let n = 0;
  afterEach(async () => {
    vi.restoreAllMocks();
    await db?.delete();
    db = undefined;
  });
  const emptyDb = () => (db = new BaggageControlDB(`welcome-test-${++n}`));

  it('Use the example list loads the example list into the empty phone, opens the Masterfile and completes the welcome screen', async () => {
    const db = emptyDb();
    const store = memoryStore();
    expect(await chooseWelcomeStart('example', db, new Date(NOW), store)).toEqual({ kind: 'open', tab: 'masterfile', importScreen: false });
    expect(await db.categories.count()).toBe(13);
    expect(await db.tags.count()).toBe(5);
    expect(await db.masterItems.count()).toBe(80);
    expect(await db.taskTemplates.count()).toBe(4);
    expect(await db.trips.count()).toBe(0);
    expect(readWelcomeDone(store)).toBe(true);
  });

  it('Import a backup writes nothing, opens the import screen in Settings and completes the welcome screen', async () => {
    const db = emptyDb();
    const store = memoryStore();
    expect(await chooseWelcomeStart('import', db, new Date(NOW), store)).toEqual({ kind: 'open', tab: 'settings', importScreen: true });
    expect(await db.isEmpty()).toBe(true);
    expect(readWelcomeDone(store)).toBe(true);
  });

  it('Start empty creates only the two system tags, opens Settings to add categories and completes the welcome screen', async () => {
    const db = emptyDb();
    const store = memoryStore();
    expect(await chooseWelcomeStart('empty', db, new Date(NOW), store)).toEqual({ kind: 'open', tab: 'settings', importScreen: false });
    expect(await db.tags.toArray()).toEqual([
      { id: 'tag-borders', createdAt: NOW, updatedAt: NOW, deletedAt: null, name: 'Crossing borders', kind: 'system', archived: false },
      { id: 'tag-flying', createdAt: NOW, updatedAt: NOW, deletedAt: null, name: 'Flying', kind: 'system', archived: false },
    ]);
    for (const list of LIST_NAMES.filter((l) => l !== 'tags')) expect(await db.tableFor(list).count()).toBe(0);
    expect(readWelcomeDone(store)).toBe(true);
  });

  it('Start empty’s records are in the Backup file layout: the nine lists, only the two system tags in them', () => {
    const records = startEmptyRecords(NOW);
    expect(Object.keys(records).sort()).toEqual([...LIST_NAMES].sort());
    expect(records.tags.map((t) => t.id)).toEqual(['tag-flying', 'tag-borders']);
  });

  it.each(['example', 'empty'] as const)('“%s” never replaces data that is already on the phone, and leaves the welcome screen open', async (choice) => {
    const db = emptyDb();
    await replaceAllData(db, packingRecords());
    const before = await readAllData(db);
    const store = memoryStore();
    expect(await chooseWelcomeStart(choice, db, new Date(NOW), store)).toEqual({ kind: 'phoneHasData' });
    expect(await readAllData(db)).toEqual(before);
    expect(readWelcomeDone(store)).toBe(false);
  });

  it('checks the phone is empty in the same transaction as the write, so data in any list stops it', async () => {
    const db = emptyDb();
    await db.tripTasks.add({
      id: 'task-1',
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: NOW,
      tripId: 'trip-1',
      templateId: null,
      name: 'Check in for flight',
      done: false,
      order: 1,
      touched: false,
      removedByUser: true,
      addedByHand: false,
    });
    expect(await importIntoEmptyPhone(db, startEmptyRecords(NOW))).toBe(false);
    expect(await db.tags.count()).toBe(0);
    expect(await db.tripTasks.count()).toBe(1);
  });

  it('a write that fails leaves the phone empty, records nothing, and its message is in plain words', async () => {
    const db = emptyDb();
    const store = memoryStore();
    vi.spyOn(db, 'transaction').mockRejectedValue(new DOMException('The quota has been exceeded.', 'QuotaExceededError'));
    const error = await chooseWelcomeStart('example', db, new Date(NOW), store).catch((e: unknown) => e);
    expect(saveFailureMessage(error)).toBe(STORAGE_FULL_SAVE);
    vi.restoreAllMocks();
    expect(await db.isEmpty()).toBe(true);
    expect(readWelcomeDone(store)).toBe(false);
  });

  it('the completion record is not part of the backup file, and an import does not change it', async () => {
    const db = emptyDb();
    const store = memoryStore();
    await chooseWelcomeStart('example', db, new Date(NOW), store);
    expect(backupJson(await readAllData(db))).not.toContain(WELCOME_DONE_KEY);
    await replaceAllData(db, packingRecords());
    expect(readWelcomeDone(store)).toBe(true);
  });
});
