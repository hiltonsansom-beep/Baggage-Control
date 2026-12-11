// The Help button (SPEC.md, "Help", and rule 24): which page it opens on each screen,
// and which screens carry it. The screens are read as text, like src/theme.test.ts does
// for the styles, since there is no DOM test setup yet (see the Backlog).
import { describe, expect, it } from 'vitest';
import type { TabId } from '../components/TabBar';
import type { TripsRoute } from '../screens/tripsRoute';
import { helpTopicFor } from './help';
import { startPageIndex, tourPages, type HelpTopic } from './welcome';

const screens = import.meta.glob<string>('../screens/*.tsx', { query: '?raw', import: 'default', eager: true });
const components = import.meta.glob<string>('../components/*.tsx', { query: '?raw', import: 'default', eager: true });

const TRIP = 'trip-1';
const route = {
  list: { name: 'list' },
  new: { name: 'new' },
  edit: { name: 'edit', id: TRIP },
  add: { name: 'add', id: TRIP },
  occasionItem: { name: 'occasion-item', id: TRIP, occasionId: 'occ-1' },
  packing: { name: 'trip', id: TRIP, tab: 'packing' },
  bags: { name: 'trip', id: TRIP, tab: 'bags' },
  occasions: { name: 'trip', id: TRIP, tab: 'occasions' },
  tasks: { name: 'trip', id: TRIP, tab: 'tasks' },
} satisfies Record<string, TripsRoute>;

const FIRST = 'Welcome to Baggage Control';
const TRIPS = 'Trips that fill themselves';
const PACKING = 'Pack bag by bag';
const OCCASIONS = 'Occasions and tasks';
const BACKUP = 'Keep a backup';

/** The title of the page the Help button opens at on a screen, in the help tour a phone with data gets. */
function pageOpened(tab: TabId, tripsRoute: TripsRoute): string {
  const pages = tourPages('done');
  return pages[startPageIndex(pages, helpTopicFor(tab, tripsRoute))].title;
}

describe('the page the Help button opens on each screen', () => {
  const cases: [string, TabId, TripsRoute, string][] = [
    ['the Masterfile', 'masterfile', route.list, FIRST],
    ['the Masterfile’s archived view', 'masterfile', route.list, FIRST],
    ['the Trips list', 'trips', route.list, TRIPS],
    ['New trip', 'trips', route.new, TRIPS],
    ['Edit trip', 'trips', route.edit, TRIPS],
    ['a trip’s Packing tab', 'trips', route.packing, PACKING],
    ['a trip’s Bags tab', 'trips', route.bags, PACKING],
    ['Add to trip', 'trips', route.add, PACKING],
    ['a trip’s Occasions tab', 'trips', route.occasions, OCCASIONS],
    ['a trip’s Tasks tab', 'trips', route.tasks, OCCASIONS],
    ['the Task library', 'tasks', route.list, OCCASIONS],
    ['the Task library’s archived view', 'tasks', route.list, OCCASIONS],
    ['Settings', 'settings', route.list, BACKUP],
    ['the import screen', 'settings', route.list, BACKUP],
    ['the occasion item picker', 'trips', route.occasionItem, OCCASIONS],
  ];

  it.each(cases)('%s opens “%s”', (_screen, tab, tripsRoute, title) => {
    expect(pageOpened(tab, tripsRoute)).toBe(title);
  });

  it('the Masterfile page is the first page', () => {
    const pages = tourPages('done');
    expect(startPageIndex(pages, helpTopicFor('masterfile', route.list))).toBe(0);
  });

  it('the occasion item picker opens the occasions and tasks page, the same one as a trip’s Occasions tab', () => {
    const pages = tourPages('done');
    expect(helpTopicFor('trips', route.occasionItem)).toBe('occasions');
    expect(helpTopicFor('trips', route.occasionItem)).toBe(helpTopicFor('trips', route.occasions));
    expect(pages[startPageIndex(pages, helpTopicFor('trips', route.occasionItem))].title).toBe(OCCASIONS);
    // It is no longer the first page, as it was before.
    expect(startPageIndex(pages, helpTopicFor('trips', route.occasionItem))).toBe(3);
  });

  it('follows the tab, whatever place the Trips tab was left at', () => {
    // App keeps the Trips route while another tab is showing.
    for (const tripsRoute of Object.values(route)) {
      expect(helpTopicFor('masterfile', tripsRoute)).toBe('masterfile');
      expect(helpTopicFor('tasks', tripsRoute)).toBe('occasions');
      expect(helpTopicFor('settings', tripsRoute)).toBe('backup');
    }
  });

  it('gives every screen either a topic that has a page, or none, which opens the first page', () => {
    const topics = new Set(tourPages('done').flatMap((p) => (p.topic ? [p.topic] : [])));
    for (const tab of ['trips', 'masterfile', 'tasks', 'settings'] as const) {
      for (const tripsRoute of Object.values(route)) {
        const topic: HelpTopic | null = helpTopicFor(tab, tripsRoute);
        expect(topic === null || topics.has(topic)).toBe(true);
      }
    }
  });

  it('gives every screen a topic of its own today, so none falls back to the first page', () => {
    for (const tab of ['trips', 'masterfile', 'tasks', 'settings'] as const) {
      for (const tripsRoute of Object.values(route)) expect(helpTopicFor(tab, tripsRoute)).not.toBeNull();
    }
  });
});

describe('the screens that carry the Help button (rule 24)', () => {
  const count = (text: string, needle: string) => text.split(needle).length - 1;
  const files = Object.entries(screens).map(([path, text]) => ({ file: path.split('/').pop()!, text }));
  /** How many headers each screen file builds: its full screens and their states, one `h1` each. */
  const HEADERS: Record<string, number> = {
    'AddOccasionItemScreen.tsx': 1, // the occasion item picker
    'AddToTripScreen.tsx': 1,
    'MasterfileScreen.tsx': 2, // the list, and the empty phone's import prompt; the archived view shares the first
    'SettingsScreen.tsx': 2, // Settings, and the import screens for a backup and for the example list
    'TaskLibraryScreen.tsx': 1, // the library and its archived view
    'TripFormScreen.tsx': 3, // New trip, Edit trip, and Edit trip for a trip that is no longer there
    'TripScreen.tsx': 1, // a trip, with its four tabs
    'TripsScreen.tsx': 1, // the Trips list
  };

  it('finds every screen file, so a new screen has to be added to the list above', () => {
    expect(files.map((f) => f.file).sort()).toEqual(Object.keys(HEADERS).sort());
  });

  it.each(Object.entries(HEADERS))('%s: every one of its %i headers is a ScreenHeader, which carries the Help button', (file, headers) => {
    const { text } = files.find((f) => f.file === file)!;
    expect(count(text, '<h1')).toBe(headers);
    expect(count(text, '<ScreenHeader>')).toBe(headers);
    expect(text).not.toMatch(/<header\b/);
    expect(text).not.toContain('screen-header');
  });

  it('none of the full screens is missing a header', () => {
    for (const { file, text } of files) expect(text, file).toContain("from '../components/ScreenHeader'");
  });

  it('the Help button is only ever used through ScreenHeader, so it is never on a sheet, the tour or the load error screen', () => {
    const users = Object.entries(components)
      .filter(([, text]) => /\b(?:HelpButton|ScreenHeader)\b/.test(text))
      .map(([path]) => path.split('/').pop());
    expect(users.sort()).toEqual(['HelpButton.tsx', 'ScreenHeader.tsx']);
    for (const name of ['Sheet.tsx', 'WelcomeScreen.tsx', 'ErrorScreen.tsx']) {
      const entry = Object.entries(components).find(([path]) => path.endsWith(`/${name}`));
      expect(entry, name).toBeDefined();
      expect(entry![1], name).not.toMatch(/HelpButton|ScreenHeader|help-button/);
    }
  });

  it('the sheets inside the screens are built with Sheet, never with a header', () => {
    let sheets = 0;
    for (const { file, text } of files) {
      for (const [body] of text.matchAll(/<Sheet\b[\s\S]*?<\/Sheet>/g)) {
        sheets++;
        expect(body, file).not.toMatch(/ScreenHeader|HelpButton/);
      }
    }
    // The screens build several sheets (Duplicate and Delete trip, the one-off forms), so this looked at something.
    expect(sheets).toBeGreaterThanOrEqual(4);
  });
});
