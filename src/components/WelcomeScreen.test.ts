// The welcome screen and the help tour (SPEC.md, "Friend-ready" and "Help"), rendered to markup
// as the browser would get it, one page at a time, to see which buttons each page has. Tapping
// them is checked by hand: there is no DOM test setup yet.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WelcomeScreen } from './WelcomeScreen';
import { startPageIndex, tourPages, type HelpTopic, type LastPageOffer, type TourMode } from '../welcome/welcome';

const noop = () => {};
const render = (mode: TourMode, offer: LastPageOffer, startIndex: number) =>
  renderToStaticMarkup(createElement(WelcomeScreen, { mode, offer, startIndex, onChoose: async () => {}, onFinish: noop, onClose: noop }));
/** The text of every button on the page, in order. */
const buttons = (html: string) => [...html.matchAll(/<button\b[^>]*>(.*?)<\/button>/g)].map((m) => m[1]);
const heading = (html: string) => html.match(/<h1\b[^>]*>(.*?)<\/h1>/)?.[1];
const counter = (html: string) => html.match(/<p class="muted small">(.*?)<\/p>/)?.[1];

const CHOICES = ['Use the example list', 'Import a backup', 'Start empty'];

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

describe('first launch', () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8])('page %i has Next and Skip, Back unless it is the first, and never Close', (i) => {
    const list = buttons(render('launch', 'choices', i));
    expect(list).toEqual(i === 0 ? ['Next', 'Skip'] : ['Back', 'Next', 'Skip']);
  });

  it('the last page on a phone with no data has Back and the three start choices, and no Next, Skip or Close', () => {
    expect(buttons(render('launch', 'choices', 9))).toEqual(['Back', ...CHOICES]);
  });

  it('the last page on a phone with data has Back and only Done', () => {
    expect(buttons(render('launch', 'done', 9))).toEqual(['Back', 'Done']);
  });

  it('numbers all ten pages, and shows them in the help tour’s order, the four extra pages included', () => {
    const shown = Array.from({ length: 10 }, (_, i) => `${counter(render('launch', 'choices', i))}: ${heading(render('launch', 'choices', i))}`);
    expect(shown).toEqual(TITLES.map((title, i) => `${i + 1} of 10: ${title}`));
  });

  it('shows exactly the same pages as the help tour, text and illustration included, with only its buttons different', () => {
    for (let i = 0; i < 10; i++) {
      const launch = render('launch', 'choices', i);
      const help = render('help', 'choices', i);
      expect(heading(launch)).toBe(heading(help));
      expect(counter(launch)).toBe(counter(help));
      expect(launch.match(/<svg[\s\S]*?<\/svg>/)![0]).toBe(help.match(/<svg[\s\S]*?<\/svg>/)![0]);
      expect(launch.match(/<\/header>(<p>.*?<\/p>)/)![1]).toBe(help.match(/<\/header>(<p>.*?<\/p>)/)![1]);
      expect(buttons(launch)).toContain(i === 9 ? 'Start empty' : 'Skip');
      expect(buttons(help)).toContain('Close');
    }
  });

  it('shows the page’s title, and starts at the first page unless told otherwise', () => {
    expect(heading(render('launch', 'choices', 0))).toBe('Welcome to Baggage Control');
    const html = renderToStaticMarkup(createElement(WelcomeScreen, { mode: 'launch', offer: 'choices', onChoose: async () => {}, onFinish: noop, onClose: noop }));
    expect(heading(html)).toBe('Welcome to Baggage Control');
    expect(counter(html)).toBe('1 of 10');
  });
});

describe('the help tour', () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8])('page %i has Close, Next, and Back unless it is the first, with no Skip', (i) => {
    const list = buttons(render('help', 'done', i));
    expect(list).toEqual(i === 0 ? ['Close', 'Next'] : ['Back', 'Close', 'Next']);
    expect(list).not.toContain('Skip');
  });

  it('the last page on a phone with data has Back, Close and only Done: never the start choices', () => {
    const list = buttons(render('help', 'done', 9));
    expect(list).toEqual(['Back', 'Close', 'Done']);
    for (const choice of CHOICES) expect(list).not.toContain(choice);
  });

  it('the last page on a phone with no data has Back, Close and the three start choices', () => {
    expect(buttons(render('help', 'choices', 9))).toEqual(['Back', 'Close', ...CHOICES]);
  });

  it('numbers the ten pages, and shows the four extra pages in order after the five explanatory ones', () => {
    const shown = Array.from({ length: 10 }, (_, i) => `${counter(render('help', 'done', i))}: ${heading(render('help', 'done', i))}`);
    expect(shown).toEqual([
      '1 of 10: Welcome to Baggage Control',
      '2 of 10: Trips that fill themselves',
      '3 of 10: Pack bag by bag',
      '4 of 10: Occasions and tasks',
      '5 of 10: Keep a backup',
      '6 of 10: Masterfile or trip',
      '7 of 10: Pack faster',
      '8 of 10: Reuse a trip',
      '9 of 10: Your categories',
      '10 of 10: Ready when you are',
    ]);
  });

  it('shows each extra page’s own text and its own decorative illustration', () => {
    for (const i of [5, 6, 7, 8]) {
      const html = render('help', 'done', i);
      expect(html).toContain(tourPages('done')[i].text.replace(/'/g, '&#x27;'));
      expect(html.match(/<svg\b[^>]*aria-hidden="true"/g)).toHaveLength(1);
    }
  });

  it('opens at the page for the topic it is given', () => {
    const pages = tourPages('done');
    const cases: [HelpTopic, string][] = [
      ['masterfile', 'Welcome to Baggage Control'],
      ['trips', 'Trips that fill themselves'],
      ['packing', 'Pack bag by bag'],
      ['occasions', 'Occasions and tasks'],
      ['backup', 'Keep a backup'],
    ];
    for (const [topic, title] of cases) expect(heading(render('help', 'done', startPageIndex(pages, topic)))).toBe(title);
  });

  it('has no Help button of its own', () => {
    for (let i = 0; i < 10; i++) expect(render('help', 'done', i)).not.toMatch(/help-button|aria-label="Help"/);
  });

  it('puts Back, the page number and Close in one row above the picture, so a page is only a row taller', () => {
    const html = render('help', 'done', 3);
    const row = html.match(/<div class="welcome-nav">(.*?)<\/div>/)![1];
    expect(row).toMatch(/Back.*4 of 10.*Close/);
    expect(html.indexOf('welcome-nav')).toBeLessThan(html.indexOf('<svg'));
  });
});

describe('every page, in both tours', () => {
  it('has one illustration hidden from screen readers, a heading and a sentence or two', () => {
    for (const mode of ['launch', 'help'] as const) {
      for (let i = 0; i < 10; i++) {
        const html = render(mode, 'choices', i);
        expect(html.match(/<svg\b[^>]*aria-hidden="true"/g)).toHaveLength(1);
        expect(html.match(/<h1\b/g)).toHaveLength(1);
        expect(html).toMatch(/<p>[^<]+<\/p>/);
      }
    }
  });

  it('keeps every button at least 44 by 44 points: its own are the shared button classes, sized by the theme', () => {
    for (const label of buttons(render('help', 'choices', 9))) expect(label).toBeTruthy();
    const html = render('help', 'choices', 9);
    for (const tag of html.match(/<button\b[^>]*>/g)!) expect(tag).toMatch(/class="button (?:primary|secondary)(?: compact)?"/);
  });
});
