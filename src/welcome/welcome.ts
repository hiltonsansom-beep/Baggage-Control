// The welcome screen and the help tour (SPEC.md, "Friend-ready", "Help" and rule
// 21): its pages, when it shows, what its buttons are, what its last page offers,
// and what each of the three choices does. Kept apart from the screen
// (src/components/WelcomeScreen.tsx) so it can be tested without a browser.
import { replaceAllData } from '../backup/importBackup';
import { browserDateStore, type DateStore } from '../backup/lastExported';
import { starterListRecords } from '../backup/starterList';
import type { BaggageControlDB } from '../db/db';
import type { AllRecords, Tag } from '../db/types';
import { LIST_NAMES, TAG_BORDERS, TAG_FLYING } from '../db/types';

export type IllustrationName =
  | 'checklist'
  | 'tags'
  | 'bagWarning'
  | 'calendar'
  | 'savedFile'
  | 'suitcase'
  | 'documentSuitcase'
  | 'selectedRows'
  | 'twoSuitcases'
  | 'labelledBoxes';

/** The subject of a help page: the Help button opens the tour at the page for the screen's subject (src/welcome/help.ts). */
export type HelpTopic = 'masterfile' | 'trips' | 'packing' | 'occasions' | 'backup';

export interface WelcomePage {
  illustration: IllustrationName;
  title: string;
  /** One or two plain sentences. */
  text: string;
  /** Set on the pages the Help button can open at. */
  topic?: HelpTopic;
}

/** The first-launch tour has the six pages. The help tour, opened from the Help button, adds four more. */
export type TourMode = 'launch' | 'help';

/** What the last page offers: the three choices on a phone with no data, otherwise only Done (rule 21). */
export type LastPageOffer = 'choices' | 'done';

/** Every page but the last, in order. */
const TOUR: readonly WelcomePage[] = [
  {
    illustration: 'checklist',
    topic: 'masterfile',
    title: 'Welcome to Baggage Control',
    text: 'The Masterfile holds everything you might ever pack, sorted into categories. Set it up once and every trip starts from it.',
  },
  {
    illustration: 'tags',
    topic: 'trips',
    title: 'Trips that fill themselves',
    text: 'Give a new trip its activity tags and set the flying and crossing borders switches. The items and tasks that match join the trip on their own.',
  },
  {
    illustration: 'bagWarning',
    topic: 'packing',
    title: 'Pack bag by bag',
    text: 'Tick things off as they go in, and give each one a bag. If something meant for the cabin ends up in the hold, you’ll see a warning.',
  },
  {
    illustration: 'calendar',
    topic: 'occasions',
    title: 'Occasions and tasks',
    text: 'Give a special day, such as a wedding, its own occasion and its own items. Tasks keep the jobs to do before you go, ticked off just like packing.',
  },
  {
    illustration: 'savedFile',
    topic: 'backup',
    title: 'Keep a backup',
    text: 'Everything lives on this phone, so export a backup from Settings now and then and keep it somewhere safe. Settings will nudge you when it has been a while.',
  },
];

/** The four pages only the help tour has. They sit between the pages above and the last page. */
const EXTRA_PAGES: readonly WelcomePage[] = [
  {
    illustration: 'documentSuitcase',
    title: 'Masterfile or trip',
    text: 'Changes in the Masterfile shape new trips, not ones you have already made. To change one trip, tap the item on that trip, and you can choose to update the Masterfile too.',
  },
  {
    illustration: 'selectedRows',
    title: 'Pack faster',
    text: 'Tap Select to remove or move several items at once, or remove a whole category from its heading. Undo is there for a few seconds if you change your mind.',
  },
  {
    illustration: 'twoSuitcases',
    title: 'Reuse a trip',
    text: 'Duplicate a past trip to start a new one with the same items, bags and occasions, all unticked and ready to pack.',
  },
  {
    illustration: 'labelledBoxes',
    title: 'Your categories',
    text: "Add, rename or archive categories in Settings. A category can only be archived once it's empty, so move its items first with Select in the Masterfile.",
  },
];

const LAST_PAGE: Record<LastPageOffer, WelcomePage> = {
  choices: {
    illustration: 'suitcase',
    title: 'Ready when you are',
    text: 'Use the example list and make it your own, bring back a backup, or start empty and add your own categories in Settings.',
  },
  done: {
    illustration: 'suitcase',
    title: 'Ready when you are',
    text: 'That’s the tour. Everything on this phone is just as you left it.',
  },
};

/** All six pages of the first-launch tour. Only the last depends on whether the phone holds data. */
export function welcomePages(offer: LastPageOffer): WelcomePage[] {
  return [...TOUR, LAST_PAGE[offer]];
}

/**
 * The pages of a tour. At first launch, the six pages. Opened from the Help
 * button or Settings, those pages with the four extra pages before the last, so
 * the last page, which follows rule 21, still ends the tour.
 */
export function tourPages(mode: TourMode, offer: LastPageOffer): WelcomePage[] {
  return mode === 'launch' ? welcomePages(offer) : [...TOUR, ...EXTRA_PAGES, LAST_PAGE[offer]];
}

/** Where a tour opens: the page for the Help button's topic, or the first page when there is none. */
export function startPageIndex(pages: readonly WelcomePage[], topic: HelpTopic | null): number {
  const index = topic === null ? -1 : pages.findIndex((page) => page.topic === topic);
  return Math.max(index, 0);
}

/** Which buttons a page of the tour has (SPEC.md, "Help"). */
export interface TourButtons {
  /** Every page but the first. */
  back: boolean;
  /** Every page but the last. */
  next: boolean;
  /** First launch only, on every page but the last. The help tour has Close instead. */
  skip: boolean;
  /** The help tour only, on every page. */
  close: boolean;
  /** The last page, which has the three choices or Done (rule 21) in place of Next. */
  last: boolean;
}

export function tourButtons(mode: TourMode, index: number, pageCount: number): TourButtons {
  const last = index === pageCount - 1;
  return { back: index > 0, next: !last, skip: mode === 'launch' && !last, close: mode === 'help', last };
}

/** Rule 21: the choices only while the phone holds no data, otherwise only Done. */
export function lastPageOffer(phoneHasData: boolean): LastPageOffer {
  return phoneHasData ? 'done' : 'choices';
}

/**
 * Reopened from Settings: the choices only when the phone is known to hold no
 * data. While that is still being checked, it counts as holding data (rule 21).
 */
export function offerWhenReopened(phoneIsEmpty: boolean | undefined): LastPageOffer {
  return lastPageOffer(phoneIsEmpty !== true);
}

export type WelcomeChoice = 'example' | 'import' | 'empty';

/** A button on the last page: one of the three choices, or Done (`choice` null). */
export interface LastPageAction {
  label: string;
  choice: WelcomeChoice | null;
}

/** The last page's buttons, in order. The first is the main one. */
export function lastPageActions(offer: LastPageOffer): LastPageAction[] {
  return offer === 'choices'
    ? [
        { label: 'Use the example list', choice: 'example' },
        { label: 'Import a backup', choice: 'import' },
        { label: 'Start empty', choice: 'empty' },
      ]
    : [{ label: 'Done', choice: null }];
}

// Completion is kept on the phone, outside the database, like the last exported
// date: it is not part of the backup file layout, and an import does not change it.
export const WELCOME_DONE_KEY = 'baggage-control-welcome-done';

/** True once the welcome screen has been completed on this phone. */
export function readWelcomeDone(store: DateStore | null = browserDateStore()): boolean {
  try {
    return Boolean(store?.getItem(WELCOME_DONE_KEY));
  } catch {
    return false;
  }
}

/** Records that the welcome screen has been completed. A phone that will not keep it only means it may show again. */
export function recordWelcomeDone(now: Date = new Date(), store: DateStore | null = browserDateStore()): boolean {
  try {
    if (!store) return false;
    store.setItem(WELCOME_DONE_KEY, now.toISOString());
    return true;
  } catch {
    return false;
  }
}

/** At launch: shown when the phone holds no data and the welcome screen has not been completed. */
export function shouldShowWelcomeAtLaunch(phoneIsEmpty: boolean, done: boolean): boolean {
  return phoneIsEmpty && !done;
}

/** Start empty: the nine lists, empty apart from the two system tags. */
export function startEmptyRecords(now: string): AllRecords {
  const records = Object.fromEntries(LIST_NAMES.map((name) => [name, []])) as unknown as AllRecords;
  const systemTag = (id: string, name: string): Tag => ({ id, createdAt: now, updatedAt: now, deletedAt: null, name, kind: 'system', archived: false });
  records.tags = [systemTag(TAG_FLYING, 'Flying'), systemTag(TAG_BORDERS, 'Crossing borders')];
  return records;
}

/**
 * Rule 21: writes the records with the existing import code, but only to a phone
 * that is still empty, checked in the same transaction as the write. Returns
 * false, having changed nothing, when the phone holds data.
 */
export async function importIntoEmptyPhone(db: BaggageControlDB, records: AllRecords): Promise<boolean> {
  const tables = LIST_NAMES.map((name) => db.tableFor(name));
  return db.transaction('rw', tables, async () => {
    if (!(await db.isEmpty())) return false;
    await replaceAllData(db, records);
    return true;
  });
}

export type WelcomeOutcome =
  /** Done: close the welcome screen and open this tab, with the import screen open if asked. */
  | { kind: 'open'; tab: 'masterfile' | 'settings'; importScreen: boolean }
  /** The phone holds data after all, so nothing was written (rule 21). */
  | { kind: 'phoneHasData' };

/**
 * One of the last page's three choices. Use the example list loads it into the
 * empty phone and opens the Masterfile. Import a backup opens the import screen.
 * Start empty creates only the two system tags and opens Settings, to add
 * categories. Each records the welcome screen as completed, unless nothing could
 * be written because the phone holds data. A failed write throws, and records nothing.
 */
export async function chooseWelcomeStart(
  choice: WelcomeChoice,
  db: BaggageControlDB,
  now: Date = new Date(),
  store: DateStore | null = browserDateStore(),
): Promise<WelcomeOutcome> {
  let outcome: WelcomeOutcome;
  switch (choice) {
    case 'example':
      outcome = (await importIntoEmptyPhone(db, starterListRecords(now.toISOString())))
        ? { kind: 'open', tab: 'masterfile', importScreen: false }
        : { kind: 'phoneHasData' };
      break;
    case 'empty':
      outcome = (await importIntoEmptyPhone(db, startEmptyRecords(now.toISOString())))
        ? { kind: 'open', tab: 'settings', importScreen: false }
        : { kind: 'phoneHasData' };
      break;
    case 'import':
      // Nothing is written here: the import screen asks before it replaces anything.
      outcome = { kind: 'open', tab: 'settings', importScreen: true };
      break;
  }
  if (outcome.kind === 'open') recordWelcomeDone(now, store);
  return outcome;
}
