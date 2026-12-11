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
  startPageIndex,
  tourButtons,
  tourPages,
  WELCOME_DONE_KEY,
  type HelpTopic,
} from './welcome';

function memoryStore(): DateStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean);

describe('the pages', () => {
  const pages = tourPages('choices');

  it('are ten short pages, each with its own illustration, a title and one or two sentences', () => {
    expect(pages).toHaveLength(10);
    expect(new Set(pages.map((p) => p.illustration)).size).toBe(10);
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
    expect(pages[9].illustration).toBe('suitcase');
  });

  it('are in UK English', () => {
    const words = [...tourPages('choices'), ...tourPages('done')].map((p) => `${p.title} ${p.text}`).join(' ');
    expect(words).not.toMatch(/\b(color|favorite|organiz|center|traveler)/i);
  });

  it('differ only on the last page, which explains the choices when they are offered', () => {
    const done = tourPages('done');
    expect(done.slice(0, 9)).toEqual(pages.slice(0, 9));
    expect(pages[9].text).toMatch(/example list.*backup.*start empty/);
    expect(done[9].text).not.toMatch(/example list|start empty/);
  });
});

const EXTRA = [
  {
    title: 'Masterfile or trip',
    text: 'Changes in the Masterfile shape new trips, not ones you have already made. To change one trip, tap the item on that trip, and you can choose to update the Masterfile too.',
  },
  {
    title: 'Pack faster',
    text: 'Tap Select to remove or move several items at once, or remove a whole category from its heading. Undo is there for a few seconds if you change your mind.',
  },
  {
    title: 'Reuse a trip',
    text: 'Duplicate a past trip to start a new one with the same items, bags and occasions, all unticked and ready to pack.',
  },
  {
    title: 'Your categories',
    text: "Add, rename or archive categories in Settings. A category can only be archived once it's empty, so move its items first with Select in the Masterfile.",
  },
];

const TITLES = [
  'Welcome to Baggage Control',
  'Trips that fill themselves',
  'Pack bag by bag',
  'Occasions and tasks',
  'Keep a backup',
  'Masterfile or trip',
  'Pack faster',
  'Reuse a trip',
  'Your categories',
  'Ready when you are',
];

describe('first launch: the same ten pages as the help tour, then the start choices (SPEC.md, "Help", First launch)', () => {
  const launch = (index: number) => tourButtons('launch', index, 10);

  it('takes its pages from the one list the help tour uses: there is no list of its own, and no way to ask for a shorter one', () => {
    // tourPages has no mode to pick a list by: the first launch and the Help button call it the same way.
    expect(tourPages).toHaveLength(1);
    expect(tourPages('choices').map((p) => p.title)).toEqual(TITLES);
    expect(tourPages('done').map((p) => p.title)).toEqual(TITLES);
  });

  it('keeps no second page list in the source: the old six-page list is gone', () => {
    // The files that could hold a page list: the tour's logic, its screens and the app that shows them.
    const found = import.meta.glob<string>(['./*.ts', '../components/*.tsx', '../App.tsx'], { query: '?raw', import: 'default', eager: true });
    const sources = Object.entries(found).filter(([path]) => !path.endsWith('.test.ts'));
    expect(sources.length).toBeGreaterThan(10);
    expect(sources.filter(([, text]) => /welcomePages/.test(text)).map(([path]) => path)).toEqual([]);
    const welcome = sources.find(([path]) => path === './welcome.ts')![1];
    // The pages are spelled out once: the five explanatory pages and the four extra pages are one list each,
    // and the last page has its two forms for rule 21. Nothing spells them out a second time.
    expect(welcome.match(/title: 'Welcome to Baggage Control'/g)).toHaveLength(1);
    expect(welcome.match(/title: 'Keep a backup'/g)).toHaveLength(1);
    expect(welcome.match(/title: 'Your categories'/g)).toHaveLength(1);
    expect(welcome.match(/title: 'Ready when you are'/g)).toHaveLength(2);
  });

  it('shows all ten pages, the four extra pages included, for a phone with no data', () => {
    const pages = tourPages(lastPageOffer(false));
    expect(pages).toHaveLength(10);
    expect(pages.slice(5, 9).map(({ title, text }) => ({ title, text }))).toEqual(EXTRA);
  });

  it('has Next and Skip on every page but the last, Back on every page but the first, and never Close', () => {
    for (let i = 0; i < 10; i++) {
      expect(launch(i)).toEqual({ back: i > 0, next: i < 9, skip: i < 9, close: false, last: i === 9 });
    }
  });

  it('ends on the three start choices for a phone with no data, with no Next or Skip on that page', () => {
    expect(launch(9)).toMatchObject({ next: false, skip: false, last: true });
    expect(lastPageActions(lastPageOffer(false)).map((a) => a.label)).toEqual(['Use the example list', 'Import a backup', 'Start empty']);
  });

  it('opens at the first page, and at the same pages as the help tour for every topic', () => {
    const pages = tourPages('choices');
    expect(startPageIndex(pages, null)).toBe(0);
    expect(startPageIndex(tourPages('done'), 'occasions')).toBe(startPageIndex(pages, 'occasions'));
  });
});

describe('the help tour (SPEC.md, "Help")', () => {
  const pages = tourPages('done');

  it('shows the five explanatory pages, then the four extra pages, then the closing page', () => {
    expect(pages).toHaveLength(10);
    expect(pages.slice(0, 5).map((p) => p.title)).toEqual(TITLES.slice(0, 5));
    expect(pages.slice(5, 9).map(({ title, text }) => ({ title, text }))).toEqual(EXTRA);
    expect(pages[9].title).toBe('Ready when you are');
  });

  it('uses the wording it was given, exactly, on the four extra pages', () => {
    expect(pages[5]).toMatchObject({ title: 'Masterfile or trip', illustration: 'documentSuitcase' });
    expect(pages[6]).toMatchObject({ title: 'Pack faster', illustration: 'selectedRows' });
    expect(pages[7]).toMatchObject({ title: 'Reuse a trip', illustration: 'twoSuitcases' });
    expect(pages[8]).toMatchObject({ title: 'Your categories', illustration: 'labelledBoxes' });
  });

  it('gives every page its own illustration, a title, and one or two sentences', () => {
    expect(new Set(pages.map((p) => p.illustration)).size).toBe(10);
    for (const page of pages) {
      expect(page.title.trim()).not.toBe('');
      expect(sentences(page.text).length).toBeGreaterThanOrEqual(1);
      expect(sentences(page.text).length).toBeLessThanOrEqual(2);
    }
  });

  it('is in UK English', () => {
    const words = [...tourPages('choices'), ...pages].map((p) => `${p.title} ${p.text}`).join(' ');
    expect(words).not.toMatch(/\b(color|favorite|organiz|center|traveler)/i);
  });

  it('differs between a phone with data and one without only on the closing page, which follows rule 21', () => {
    const choices = tourPages('choices');
    expect(choices.slice(0, 9)).toEqual(pages.slice(0, 9));
    expect(choices[9].text).toMatch(/example list.*backup.*start empty/);
    expect(pages[9].text).not.toMatch(/example list|start empty/);
  });
});

describe('the buttons on each page', () => {
  const launch = (index: number) => tourButtons('launch', index, 10);
  const help = (index: number) => tourButtons('help', index, 10);

  it('first launch: Back on every page but the first, Next and Skip on every page but the last, and never Close', () => {
    for (let i = 0; i < 10; i++) {
      expect(launch(i)).toEqual({ back: i > 0, next: i < 9, skip: i < 9, close: false, last: i === 9 });
    }
  });

  it('help tour: Back on every page but the first, Close on every page, Next on every page but the last, and no Skip', () => {
    for (let i = 0; i < 10; i++) {
      expect(help(i)).toEqual({ back: i > 0, next: i < 9, skip: false, close: true, last: i === 9 });
    }
  });

  it('the last page has the choices or Done in place of Next, whichever tour it ends', () => {
    expect(launch(9)).toMatchObject({ next: false, last: true });
    expect(help(9)).toMatchObject({ next: false, last: true });
    expect(launch(8).last || help(8).last).toBe(false);
  });

  it('the first page has no Back, so there is nowhere to go back to', () => {
    expect(launch(0).back).toBe(false);
    expect(help(0).back).toBe(false);
  });
});

describe('where the tour opens', () => {
  const help = tourPages('done');
  const topics: [HelpTopic, number, string][] = [
    ['masterfile', 0, 'Welcome to Baggage Control'],
    ['trips', 1, 'Trips that fill themselves'],
    ['packing', 2, 'Pack bag by bag'],
    ['occasions', 3, 'Occasions and tasks'],
    ['backup', 4, 'Keep a backup'],
  ];

  it.each(topics)('the %s topic opens page %i, "%s"', (topic, index, title) => {
    expect(startPageIndex(help, topic)).toBe(index);
    expect(help[index].title).toBe(title);
    expect(help[index].topic).toBe(topic);
  });

  it('opens at the first page when there is no topic, or the topic is not in the tour', () => {
    expect(startPageIndex(help, null)).toBe(0);
    expect(startPageIndex([], 'trips')).toBe(0);
  });

  it('has each topic on exactly one page, and none on the extra pages or the closing page', () => {
    expect(help.filter((p) => p.topic).map((p) => p.topic)).toEqual(topics.map(([topic]) => topic));
    expect(help.slice(5).some((p) => p.topic !== undefined)).toBe(false);
  });
});

describe('the start choices from the Help button (rule 21)', () => {
  it('never appear while the phone holds data: the last page of the help tour offers only Done', () => {
    const offer = offerWhenReopened(false);
    const last = tourPages(offer).at(-1)!;
    expect(lastPageActions(offer)).toEqual([{ label: 'Done', choice: null }]);
    expect(last.text).not.toMatch(/example list|start empty|backup/i);
  });

  it('never appear while it is not yet known whether the phone holds data', () => {
    expect(lastPageActions(offerWhenReopened(undefined)).map((a) => a.choice)).toEqual([null]);
  });

  it('appear only when the phone is known to hold no data', () => {
    expect(lastPageActions(offerWhenReopened(true)).map((a) => a.choice)).toEqual(['example', 'import', 'empty']);
    expect(tourPages(offerWhenReopened(true)).at(-1)!.text).toMatch(/example list.*backup.*start empty/);
  });

  it('are not on any other page, in either tour, since both show the same pages', () => {
    const choicesText = tourPages('choices').slice(0, -1).map((p) => p.text).join(' ');
    expect(choicesText).not.toMatch(/start empty/i);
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
