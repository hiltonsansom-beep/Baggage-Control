// The welcome screen's illustrations (SPEC.md, "Friend-ready" and "Look"). Each is
// rendered to markup, as the browser would get it, and every colour in it checked.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { theme } from '../theme';
import { Illustration, ILLUSTRATIONS } from './illustrations';
import { welcomePages, type IllustrationName } from './welcome';

const names = Object.keys(ILLUSTRATIONS) as IllustrationName[];
const markup = (name: IllustrationName) => renderToStaticMarkup(createElement(Illustration, { name }));
/** Every value given to a colour attribute: fill, stroke, stop-color, color. */
const colours = (svg: string) => [...svg.matchAll(/\b(?:fill|stroke|stop-color|color)="([^"]*)"/g)].map((m) => m[1]);

describe('the welcome screen’s illustrations', () => {
  it('are the six the pages use: a checklist, tags, a bag with a warning mark, a calendar, a saved file and a suitcase', () => {
    expect(names.sort()).toEqual(['bagWarning', 'calendar', 'checklist', 'savedFile', 'suitcase', 'tags']);
    const used = [...welcomePages('choices'), ...welcomePages('done')].map((p) => p.illustration);
    expect(new Set(used)).toEqual(new Set(names));
  });

  it.each(names)('%s uses only colours from src/theme.ts', (name) => {
    const allowed = new Set<string>([...Object.values(theme.color), 'none']);
    const found = colours(markup(name));
    expect(found.length).toBeGreaterThan(3);
    expect(found.filter((value) => !allowed.has(value))).toEqual([]);
    // No colour sneaks in another way, such as a style attribute or a named colour.
    expect(markup(name)).not.toMatch(/style=|rgb\(|hsl\(|url\(/);
  });

  it.each(names)('%s draws its shapes in Soft Sage, as "Look" says', (name) => {
    expect(colours(markup(name))).toContain(theme.color.accentSoft);
  });

  it('uses Muted Terracotta only for the warning mark, on the bag', () => {
    for (const name of names) {
      expect(colours(markup(name)).includes(theme.color.warning)).toBe(name === 'bagWarning');
    }
  });

  it('never uses the text colours, since there is no text in them', () => {
    const textColours = [theme.color.text, theme.color.textMuted, theme.color.warningText];
    for (const name of names) expect(colours(markup(name)).filter((c) => textColours.includes(c as never))).toEqual([]);
  });

  it.each(names)('%s is decorative: hidden from screen readers, never focusable, with no title of its own', (name) => {
    const svg = markup(name);
    expect(svg).toMatch(/^<svg [^>]*aria-hidden="true"/);
    expect(svg).toMatch(/^<svg [^>]*focusable="false"/);
    expect(svg).not.toMatch(/<title|<desc|role=/);
  });

  it.each(names)('%s is drawn in code: no images, links, fonts or text from anywhere else', (name) => {
    expect(markup(name)).not.toMatch(/<image|<use|<text|<foreignObject|href=|font|https?:/);
  });

  it.each(names)('%s takes its size on screen from the theme, through its class, with no size of its own', (name) => {
    const svg = markup(name);
    expect(svg).toMatch(/^<svg class="welcome-art" viewBox="0 0 160 120"/);
    expect(svg).not.toMatch(/^<svg [^>]*\b(?:width|height)=/);
  });
});
