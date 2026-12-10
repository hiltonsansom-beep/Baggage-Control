// SPEC.md, "Look": every colour, font, radius, spacing and other size lives in
// src/theme.ts, and nothing else hard-codes them. This keeps that true as the app grows.
//
// The files are read with Vite's import.meta.glob rather than Node's fs, so the
// app's TypeScript settings need no Node typings.
import { describe, expect, it } from 'vitest';
import { applyTheme, theme } from './theme';

// The styles, and every source file apart from tests and the theme itself.
const css = import.meta.glob<string>('./**/*.css', { query: '?raw', import: 'default', eager: true });
const code = import.meta.glob<string>(['./**/*.{ts,tsx}', '!./**/*.test.ts', '!./theme.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

const withoutComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const stripped = (files: Record<string, string>) => Object.entries(files).map(([path, text]) => ({ path, text: withoutComments(text) }));

/** What applyTheme sets, by calling it on a stand-in for the page's root element. */
function variablesSetByTheme(): Set<string> {
  const set = new Set<string>();
  applyTheme({ style: { setProperty: (name: string) => set.add(name) } } as unknown as HTMLElement);
  return set;
}

describe('the theme is the only place for colours and sizes', () => {
  const styles = stripped(css);
  const sources = stripped(code);

  it('finds the files it is meant to check', () => {
    expect(styles.map((f) => f.path)).toEqual(expect.arrayContaining(['./App.css', './index.css']));
    expect(sources.length).toBeGreaterThan(50);
    expect(sources.map((f) => f.path)).not.toContain('./theme.ts');
  });

  it('every CSS variable the styles use is set by applyTheme, so none is a typo that silently does nothing', () => {
    const set = variablesSetByTheme();
    const used = new Set(styles.flatMap((f) => [...f.text.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1])));
    expect(used.size).toBeGreaterThan(20);
    expect([...used].filter((name) => !set.has(name))).toEqual([]);
  });

  it('no colour is written outside the theme: no hex, rgb or hsl value in any style or source file', () => {
    const colour = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/;
    expect([...styles, ...sources].filter((f) => colour.test(f.text)).map((f) => f.path)).toEqual([]);
  });

  it('no length is written outside the theme in the styles, apart from the 1px box that hides a visually-hidden control', () => {
    const lengths = styles.flatMap((f) => f.text.match(/-?\d*\.?\d+(?:px|rem|em|vh|dvh|vw|pt)\b/g) ?? []);
    expect(lengths).toEqual(['1px', '1px']);
  });

  it('no length is written outside the theme in the components', () => {
    expect(sources.filter((f) => /\d(?:px|rem|em|vh|dvh|vw|pt)\b/.test(f.text)).map((f) => f.path)).toEqual([]);
  });

  it('the touch target is at least 44 points (SPEC.md, "Look")', () => {
    expect(Number.parseInt(theme.touchTarget, 10)).toBeGreaterThanOrEqual(44);
  });

  it('applyTheme sets the variables for the border widths, focus offset, sheet height and letter spacing', () => {
    const set = variablesSetByTheme();
    for (const name of ['--border-hairline', '--border-strong', '--focus-offset', '--sheet-max-height', '--sheet-max-height-dynamic', '--letter-spacing-heading']) {
      expect(set.has(name)).toBe(true);
    }
  });
});
