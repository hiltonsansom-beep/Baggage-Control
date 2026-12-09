import { describe, expect, it } from 'vitest';
import { matchesSearch, normalizeText } from './search';

describe('Masterfile search matching', () => {
  it('matches everything when the search is empty or only spaces', () => {
    expect(matchesSearch('Ski socks', '')).toBe(true);
    expect(matchesSearch('Ski socks', '   ')).toBe(true);
  });

  it('matches part of a name, ignoring case', () => {
    expect(matchesSearch('Ski socks', 'SOCK')).toBe(true);
    expect(matchesSearch('Ski socks', 'ski s')).toBe(true);
  });

  it('matches every word typed, in any order', () => {
    expect(matchesSearch('Ski socks', 'socks ski')).toBe(true);
    expect(matchesSearch('Ski socks', 'ski hat')).toBe(false);
  });

  it('ignores accents in the item and in the search', () => {
    expect(matchesSearch('Café mug', 'cafe')).toBe(true);
    expect(matchesSearch('Cafe mug', 'café')).toBe(true);
    expect(matchesSearch('Crème solaire', 'creme')).toBe(true);
  });

  it('does not match a different name', () => {
    expect(matchesSearch('Passport', 'sock')).toBe(false);
  });

  it('tidies up spacing and case when normalising', () => {
    expect(normalizeText('  Ski   SOCKS ')).toBe('ski socks');
  });
});
