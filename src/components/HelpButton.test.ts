// The Help button and the header that carries it (SPEC.md, "Help", and rule 24), rendered to
// markup as the browser would get it. Tapping it is checked by hand: there is no DOM test setup yet.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { theme } from '../theme';
import { HelpButton, HelpContext } from './HelpButton';
import { ScreenHeader } from './ScreenHeader';

const css = import.meta.glob<string>('../App.css', { query: '?raw', import: 'default', eager: true });
const appCss = Object.values(css)[0].replace(/\/\*[\s\S]*?\*\//g, '');
/** The declarations of the first rule with exactly this selector. */
const rule = (selector: string) => {
  const match = appCss.match(new RegExp(`(?:^|\\})\\s*${selector.replace(/[.[\]()]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
  expect(match, `the rule for ${selector}`).not.toBeNull();
  return match![1];
};

describe('the Help button', () => {
  const html = renderToStaticMarkup(createElement(HelpButton));

  it('shows a question mark and is named “Help” for screen readers', () => {
    expect(html).toBe('<button type="button" class="help-button" aria-label="Help"><span aria-hidden="true">?</span></button>');
  });

  it('is a plain button, so it never submits a form it sits near', () => {
    expect(html).toMatch(/^<button type="button"/);
  });

  it('renders the same whether or not the app provides what to do when it is tapped', () => {
    expect(renderToStaticMarkup(createElement(HelpContext.Provider, { value: () => {} }, createElement(HelpButton)))).toBe(html);
  });

  it('is at least 44 by 44 points, from the theme, and sits at the top right of its header', () => {
    const style = rule('.help-button');
    expect(style).toMatch(/width:\s*var\(--touch-target\)/);
    expect(style).toMatch(/height:\s*var\(--touch-target\)/);
    expect(style).toMatch(/position:\s*absolute/);
    expect(style).toMatch(/top:\s*0\s*;/);
    expect(style).toMatch(/right:\s*0\s*;/);
    expect(Number.parseInt(theme.touchTarget, 10)).toBeGreaterThanOrEqual(44);
  });

  it('has a visible focus ring like every other control', () => {
    expect(appCss).toMatch(/\.help-button:focus-visible/);
  });

  it('uses only theme values: no colour or length of its own', () => {
    const style = rule('.help-button');
    expect(style).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(|\d(?:px|rem|em|vh|dvh|vw|pt)\b/);
  });
});

describe('the screen header', () => {
  const html = renderToStaticMarkup(createElement(ScreenHeader, null, createElement('h1', null, 'Masterfile'), createElement('p', null, '12 items')));

  it('holds the title, the details and, last, the Help button', () => {
    expect(html).toBe(
      '<header class="screen-header has-help"><h1>Masterfile</h1><p>12 items</p>' +
        '<button type="button" class="help-button" aria-label="Help"><span aria-hidden="true">?</span></button></header>',
    );
  });

  it('has exactly one Help button, so a screen never shows two', () => {
    expect(html.match(/aria-label="Help"/g)).toHaveLength(1);
  });

  it('keeps its title clear of the button, so a long title wraps instead of running under it', () => {
    expect(rule('.screen-header.has-help')).toMatch(/padding-right:\s*calc\(var\(--touch-target\)\s*\+\s*var\(--space-s\)\)/);
    expect(rule('.screen-header')).toMatch(/position:\s*relative/);
  });

  it('sits below the iPhone’s safe area, because the screen pads for it', () => {
    expect(rule('.screen')).toMatch(/env\(safe-area-inset-top\)/);
  });

  it('leaves a Back button at the top left alone, since the Help button takes only the top right', () => {
    const withBack = renderToStaticMarkup(
      createElement(ScreenHeader, null, createElement('button', { type: 'button', className: 'button secondary back' }, 'Back to trips'), createElement('h1', null, 'Add to trip')),
    );
    expect(withBack.indexOf('Back to trips')).toBeLessThan(withBack.indexOf('aria-label="Help"'));
    expect(rule('.back')).toMatch(/align-self:\s*flex-start/);
  });
});
