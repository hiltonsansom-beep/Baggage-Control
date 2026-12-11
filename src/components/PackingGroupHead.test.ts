// A Packing tab group's heading (SPEC.md, rule 26 and "Collapse and rename"), rendered to markup as the
// browser would get it. Tapping it is checked by hand: there is no DOM test setup yet (see the Backlog).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { PackingGroup } from '../rules/packingView';
import { PackingGroupHead } from './PackingGroupHead';

const css = import.meta.glob<string>('../App.css', { query: '?raw', import: 'default', eager: true })['../App.css'];

const noop = () => {};
const group = (over: Partial<PackingGroup> = {}): PackingGroup => ({
  key: 'category:cat-tech',
  title: 'Tech and chargers',
  categoryId: 'cat-tech',
  packed: 1,
  total: 2,
  warnings: 0,
  collapsed: false,
  lines: [],
  lastLines: [],
  ...over,
});
const render = (g: PackingGroup, props: { toggleOff?: boolean; showRemove?: boolean } = {}) =>
  renderToStaticMarkup(createElement(PackingGroupHead, { group: g, toggleOff: false, showRemove: true, onToggle: noop, onRemove: noop, ...props }));
const label = (html: string) => html.match(/class="group-toggle" aria-label="([^"]*)"/)?.[1];
const arrowPath = (html: string) => html.match(/<path d="([^"]*)"/)?.[1];

describe('the heading is one button with an arrow, the title and the count', () => {
  it('is a heading with one button inside it, holding the arrow, the title and the count', () => {
    const html = render(group());
    const heading = html.match(/<h2 class="group-title">(.*?)<\/h2>/)![1];
    expect(heading.match(/<button\b/g)).toHaveLength(1);
    expect(heading).toContain('class="group-arrow"');
    expect(heading).toContain('<span class="group-name">Tech and chargers</span>');
    expect(heading).toContain('<span class="count">1 of 2</span>');
  });

  it('has an arrow that is decorative: hidden from screen readers and never focusable', () => {
    const html = render(group());
    expect(html).toMatch(/<svg class="group-arrow" viewBox="0 0 12 12" aria-hidden="true" focusable="false">/);
    expect(html).not.toMatch(/<title|<desc|role=/);
  });

  it('points down while expanded and right while collapsed', () => {
    const down = arrowPath(render(group({ collapsed: false })));
    const right = arrowPath(render(group({ collapsed: true })));
    expect(down).toBeTruthy();
    expect(right).toBeTruthy();
    expect(down).not.toBe(right);
  });
});

describe('the accessible label says whether the group is expanded or collapsed', () => {
  it('says expanded for an expanded group, with the title and the count', () => {
    expect(label(render(group({ collapsed: false })))).toBe('Tech and chargers, 1 of 2 packed, expanded');
  });

  it('says collapsed for a collapsed group', () => {
    expect(label(render(group({ collapsed: true })))).toBe('Tech and chargers, 1 of 2 packed, collapsed');
  });

  it.each([
    ['a category', group({ title: 'Documents and essentials', key: 'category:cat-docs' })],
    ['Pack last', group({ title: 'Pack last', key: 'pack-last', categoryId: null })],
    ['Unassigned', group({ title: 'Unassigned', key: 'unassigned', categoryId: null })],
    ['a bag', group({ title: 'Cabin bag', key: 'bag:bag-2', categoryId: null })],
  ])('has one for %s', (_name, g) => {
    expect(label(render(g))).toContain(`${g.title}, `);
    expect(label(render({ ...g, collapsed: true }))).toMatch(/, collapsed$/);
  });
});

describe('a collapsed heading still shows its count', () => {
  it('shows the count of a collapsed group, ticked over total', () => {
    const html = render(group({ collapsed: true, packed: 2, total: 5 }));
    expect(html).toContain('<span class="count">2 of 5</span>');
  });

  it('shows a bag’s cabin warning count too, collapsed or not', () => {
    for (const collapsed of [false, true]) {
      expect(render(group({ collapsed, warnings: 2, categoryId: null }))).toContain('2 cabin warnings');
    }
  });
});

describe('the Remove button on a category heading', () => {
  it('stays beside the heading, as a separate button, whether the group is collapsed or not', () => {
    for (const collapsed of [false, true]) {
      const html = render(group({ collapsed }));
      expect(html).toContain('aria-label="Remove Tech and chargers"');
      // Outside the heading's button, so tapping the heading never removes anything.
      expect(html.indexOf('</h2>')).toBeLessThan(html.indexOf('aria-label="Remove Tech and chargers"'));
      expect(html.match(/<button\b/g)).toHaveLength(2);
    }
  });

  it('is left out when told to (select mode, Pack last, Unassigned and bags), and nothing else changes', () => {
    const html = render(group(), { showRemove: false });
    expect(html).not.toContain('Remove');
    expect(html.match(/<button\b/g)).toHaveLength(1);
  });
});

describe('while a search or filter holds the groups open (rule 26)', () => {
  it('the heading’s button is switched off, and the Remove button is not', () => {
    const html = render(group(), { toggleOff: true });
    expect(html).toMatch(/class="group-toggle" aria-label="[^"]*" disabled=""/);
    expect(html.match(/disabled=""/g)).toHaveLength(1);
  });

  it('the heading’s button is on otherwise', () => {
    expect(render(group())).not.toContain('disabled');
  });
});

describe('touch targets and the theme', () => {
  const block = (selector: string) => css.match(new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`))?.[1] ?? '';

  it('the heading’s button is at least 44 by 44 points: its height comes from the theme’s touch target', () => {
    expect(block('.group-toggle')).toContain('min-height: var(--touch-target)');
    // It spans the heading's width, so it is far wider than 44.
    expect(block('.group-toggle')).toMatch(/flex:\s*1/);
  });

  it('the Remove button is a shared button, which is at least 44 by 44 points', () => {
    expect(render(group())).toContain('class="button secondary compact warn-text"');
    expect(block('.button')).toContain('min-height: var(--touch-target)');
  });

  it('has a focus ring, like every other control', () => {
    expect(css).toMatch(/\.group-toggle:focus-visible/);
  });

  it('is styled with theme variables only: no colour or length of its own', () => {
    const own = [block('.group-toggle'), block('.group-name'), block('.group-arrow')].join('\n');
    expect(own).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\d(?:px|rem|em|vh|vw|pt)\b/);
    expect(own).toContain('var(--space-m)');
  });
});
