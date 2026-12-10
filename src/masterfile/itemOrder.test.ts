// The one alphabetical order for items (SPEC.md, rule 23).
import { describe, expect, it } from 'vitest';
import { compareIds, compareNames, sortByName } from './itemOrder';

const named = (id: string, name: string) => ({ id, name });
const namesOf = (list: { name: string }[]) => list.map((i) => i.name);

describe('compareNames', () => {
  it('puts names in alphabetical order, not code-unit order', () => {
    // In code-unit order every capital comes before every lower-case letter.
    expect(['b', 'A', 'c', 'B', 'a'].sort(compareNames)).toEqual(['A', 'a', 'b', 'B', 'c']);
    expect(['Swim shorts', 'Passport', 'Power bank', 'Ski goggles'].sort(compareNames)).toEqual([
      'Passport',
      'Power bank',
      'Ski goggles',
      'Swim shorts',
    ]);
  });

  it('ignores case', () => {
    expect(compareNames('Ski goggles', 'ski goggles')).toBe(0);
    expect(compareNames('PASSPORT', 'passport')).toBe(0);
    // A lower-case name sorts among the capitals, not after all of them.
    expect(compareNames('passport', 'Power bank')).toBeLessThan(0);
    expect(compareNames('power bank', 'Passport')).toBeGreaterThan(0);
  });

  it('ignores accents: an accented letter sorts as its plain letter', () => {
    expect(compareNames('Pässport', 'Passport')).toBe(0);
    expect(compareNames('É', 'e')).toBe(0);
    // In code-unit order "ä" comes after "o"; here it sorts with "a", so it comes before.
    expect(compareNames('Pässport', 'Power bank')).toBeLessThan(0);
    expect(['z', 'ä', 'b', 'Á'].sort(compareNames)).toEqual(['ä', 'Á', 'b', 'z']);
  });

  it('counts spaces and punctuation, and compares numbers character by character', () => {
    expect(compareNames('Ski goggles', 'Ski-goggles')).not.toBe(0);
    expect(compareNames('Ab', 'A b')).not.toBe(0);
    expect(compareNames('a10', 'a9')).toBeLessThan(0);
  });

  it('uses the UK English locale, which this runtime must provide', () => {
    expect(Intl.Collator.supportedLocalesOf(['en-GB'])).toEqual(['en-GB']);
  });
});

describe('compareIds', () => {
  it('is plain code-unit order, the same on every phone', () => {
    expect(compareIds('a', 'b')).toBe(-1);
    expect(compareIds('b', 'a')).toBe(1);
    expect(compareIds('a', 'a')).toBe(0);
    expect(compareIds('B', 'a')).toBe(-1);
  });
});

describe('sortByName', () => {
  it('sorts alphabetically by name, ignoring case and accents', () => {
    const items = [named('1', 'Swim shorts'), named('2', 'power bank'), named('3', 'Pässport'), named('4', 'Ski goggles')];
    expect(namesOf(sortByName(items))).toEqual(['Pässport', 'power bank', 'Ski goggles', 'Swim shorts']);
  });

  it('returns a new array and leaves the one it was given alone', () => {
    const items = [named('1', 'Swim shorts'), named('2', 'Passport')];
    const sorted = sortByName(items);
    expect(sorted).not.toBe(items);
    expect(namesOf(items)).toEqual(['Swim shorts', 'Passport']);
  });

  it('does not look at any order field', () => {
    const items = [
      { id: '1', name: 'Swim shorts', order: 1 },
      { id: '2', name: 'Power bank', order: 2 },
      { id: '3', name: 'Passport', order: 3 },
    ];
    expect(namesOf(sortByName(items))).toEqual(['Passport', 'Power bank', 'Swim shorts']);
  });

  it('settles names that match ignoring case and accents with the tie-break, then by id', () => {
    const items = [named('c', 'ski goggles'), named('a', 'Ski goggles'), named('b', 'Ski goggles')];
    expect(sortByName(items).map((i) => i.id)).toEqual(['a', 'b', 'c']);
    const byReverseId = (x: { id: string }, y: { id: string }) => compareIds(y.id, x.id);
    expect(sortByName(items, byReverseId).map((i) => i.id)).toEqual(['c', 'b', 'a']);
  });

  it('gives the same result whatever order the items arrive in', () => {
    const items = [
      named('1', 'Swim shorts'),
      named('2', 'Passport'),
      named('3', 'passport'),
      named('4', 'Ski goggles'),
      named('5', 'Pässport'),
    ];
    const expected = sortByName(items).map((i) => i.id);
    expect(sortByName([...items].reverse()).map((i) => i.id)).toEqual(expected);
    expect(sortByName([items[2], items[4], items[0], items[3], items[1]]).map((i) => i.id)).toEqual(expected);
  });

  it('copes with an empty list and with one item', () => {
    expect(sortByName([])).toEqual([]);
    expect(sortByName([named('1', 'Passport')])).toEqual([named('1', 'Passport')]);
  });
});
