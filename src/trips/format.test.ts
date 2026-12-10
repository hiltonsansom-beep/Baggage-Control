import { describe, expect, it } from 'vitest';
import type { Occasion } from '../db/types';
import type { RemovedEntry } from '../rules/addToTrip';
import {
  describeAddTaskEmpty,
  describeAddToTripEmpty,
  describeCategoryRemoved,
  describeItemsAdded,
  describeLinesMoved,
  describeLinesRemoved,
  describeRemovedEntry,
  describeTaskAdded,
  describeTripChange,
  formatDate,
  formatDateRange,
  formatOccasionLabel,
  nightsLabel,
  occasionDateWarningText,
  plural,
} from './format';

describe('trip text', () => {
  it('formats a date without being thrown by the time zone', () => {
    expect(formatDate('2027-03-01')).toBe('1 Mar 2027');
    expect(formatDate('2027-12-31')).toBe('31 Dec 2027');
  });

  it('formats a range, and a single day once', () => {
    expect(formatDateRange({ startDate: '2027-03-01', endDate: '2027-03-08' })).toBe('1 Mar 2027 to 8 Mar 2027');
    expect(formatDateRange({ startDate: '2027-03-01', endDate: '2027-03-01' })).toBe('1 Mar 2027');
  });

  it('labels an occasion with its name and date, and no time', () => {
    expect(formatOccasionLabel({ name: 'Wedding', date: '2027-07-03' })).toBe('Wedding · 3 Jul 2027');
  });

  it('counts nights, singular and plural', () => {
    expect(nightsLabel({ startDate: '2027-03-01', endDate: '2027-03-08' })).toBe('7 nights');
    expect(nightsLabel({ startDate: '2027-03-01', endDate: '2027-03-02' })).toBe('1 night');
    expect(nightsLabel({ startDate: '2027-03-01', endDate: '2027-03-01' })).toBe('0 nights');
  });

  it('pluralises', () => {
    expect(plural(1, 'item', 'items')).toBe('1 item');
    expect(plural(0, 'item', 'items')).toBe('0 items');
  });

  it('states how many items and tasks were added and removed', () => {
    expect(describeTripChange({ addedItems: 3, removedItems: 2, addedTasks: 1, removedTasks: 0 })).toBe(
      'Trip saved. Added 3 items and 1 task. Removed 2 items and 0 tasks.',
    );
    expect(describeTripChange({ addedItems: 0, removedItems: 0, addedTasks: 0, removedTasks: 0 })).toBe(
      'Trip saved. Added 0 items and 0 tasks. Removed 0 items and 0 tasks.',
    );
  });

  it('words the occasion date warning, and says nothing for a date inside the trip', () => {
    const trip = { startDate: '2027-07-01', endDate: '2027-07-08' };
    expect(occasionDateWarningText('2027-06-30', trip)).toBe('This date is before the trip starts on 1 Jul 2027.');
    expect(occasionDateWarningText('2027-07-09', trip)).toBe('This date is after the trip ends on 8 Jul 2027.');
    expect(occasionDateWarningText('2027-07-01', trip)).toBeNull();
    expect(occasionDateWarningText('2027-07-08', trip)).toBeNull();
    expect(occasionDateWarningText('', trip)).toBeNull();
  });
});

describe('bulk action messages (phase 7b)', () => {
  it('says how many lines were removed', () => {
    expect(describeLinesRemoved(1)).toBe('Removed 1 line.');
    expect(describeLinesRemoved(3)).toBe('Removed 3 lines.');
    expect(describeLinesRemoved(0)).toBe('Those lines are no longer on the trip.');
  });

  it('says how many lines were moved, and to which bag', () => {
    expect(describeLinesMoved(1, 'On me')).toBe('Moved 1 line to On me.');
    expect(describeLinesMoved(3, 'Cabin bag')).toBe('Moved 3 lines to Cabin bag.');
    expect(describeLinesMoved(0, 'Cabin bag')).toBe('Those lines are already in Cabin bag.');
  });

  it('says how many lines a category lost, and how many occasion items stayed', () => {
    const peptides = 'Peptides and injection kit';
    expect(describeCategoryRemoved(6, peptides, 0)).toBe('Removed 6 lines from Peptides and injection kit.');
    expect(describeCategoryRemoved(6, peptides, 1)).toBe('Removed 6 lines from Peptides and injection kit. 1 occasion item left in place.');
    expect(describeCategoryRemoved(1, peptides, 2)).toBe('Removed 1 line from Peptides and injection kit. 2 occasion items left in place.');
  });

  it('says so when a category had nothing to remove', () => {
    const peptides = 'Peptides and injection kit';
    expect(describeCategoryRemoved(0, peptides, 0)).toBe('Nothing to remove from Peptides and injection kit.');
    expect(describeCategoryRemoved(0, peptides, 2)).toBe('Nothing to remove from Peptides and injection kit. 2 occasion items left in place.');
  });
});

describe('restoring messages (rule 19)', () => {
  it('says what Add to trip added and what it restored', () => {
    expect(describeItemsAdded({ added: 2, revived: 0 })).toBe('Added 2 items to the trip.');
    expect(describeItemsAdded({ added: 1, revived: 0 })).toBe('Added 1 item to the trip.');
    expect(describeItemsAdded({ added: 0, revived: 2 })).toBe('Restored 2 items to the trip.');
    expect(describeItemsAdded({ added: 0, revived: 1 })).toBe('Restored 1 item to the trip.');
    expect(describeItemsAdded({ added: 1, revived: 2 })).toBe('Added 1 item to the trip and restored 2 items.');
    expect(describeItemsAdded({ added: 0, revived: 0 })).toBe('Nothing was added to the trip.');
  });

  it('says whether Add task added a task or restored one', () => {
    expect(describeTaskAdded('Print the tickets', false)).toBe('Added “Print the tickets”.');
    expect(describeTaskAdded('Print the tickets', true)).toBe('Restored “Print the tickets”.');
  });

  const wedding: Occasion = {
    id: 'occ-wedding',
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    deletedAt: null,
    tripId: 'trip-1',
    name: 'Wedding',
    date: '2027-03-03',
    time: null,
    note: '',
  };
  const entry = (overrides: Partial<RemovedEntry>): RemovedEntry => ({
    kind: 'master',
    id: 'x',
    name: 'Swim shorts',
    categoryId: 'cat-clothes',
    description: '',
    occasion: null,
    removedAt: '2027-03-05T12:00:00.000Z',
    ...overrides,
  });

  it('describes a Removed earlier row: description, then category, then One-off or the occasion', () => {
    expect(describeRemovedEntry(entry({}), 'Clothes')).toEqual({ description: '', detail: 'Clothes' });
    expect(describeRemovedEntry(entry({ kind: 'one-off' }), 'Peptides and injection kit')).toEqual({
      description: '',
      detail: 'Peptides and injection kit · One-off',
    });
    expect(describeRemovedEntry(entry({ kind: 'occasion', occasion: wedding, description: 'Navy' }), 'Clothes')).toEqual({
      description: 'Navy',
      detail: 'Clothes · Wedding · 3 Mar 2027',
    });
  });
});

describe('empty states in Add to trip and Add task (SPEC.md, phase 8)', () => {
  const some = [{}] as never[];
  const none = [] as never[];
  const view = (removed: number, removedTotal: number, groups: number) => ({
    removed: Array.from({ length: removed }, () => ({})) as never[],
    removedTotal,
    groups: Array.from({ length: groups }, () => ({})) as never[],
  });

  it('says nothing is removed earlier when nothing has been removed, and nothing about lists that have rows', () => {
    const empty = describeAddToTripEmpty(view(0, 0, 3), false, true);
    expect(empty.removed).toBe('Nothing removed earlier. Anything you take off this trip waits here until you want it back.');
    expect(empty.groups).toBeNull();
    expect(empty.nothingMatches).toBeNull();
  });

  it('says nothing is removed earlier when the list has rows', () => {
    expect(describeAddToTripEmpty(view(2, 2, 3), false, true).removed).toBeNull();
  });

  it('says a search finds nothing removed earlier when lines were removed but none match', () => {
    const empty = describeAddToTripEmpty(view(0, 2, 3), true, true);
    expect(empty.removed).toBe('Nothing removed earlier matches that search.');
    expect(empty.groups).toBeNull();
  });

  it('gives one message, not two, when a search finds nothing at all', () => {
    for (const total of [0, 2]) {
      const empty = describeAddToTripEmpty(view(0, total, 0), true, true);
      expect(empty).toEqual({ nothingMatches: 'Nothing matches that search. A one-off item might be the answer.', removed: null, groups: null });
    }
  });

  it('says nothing about empty groups while a search is matching Removed earlier lines', () => {
    expect(describeAddToTripEmpty(view(1, 1, 0), true, true)).toEqual({ nothingMatches: null, removed: null, groups: null });
  });

  it('says everything in the masterfile is on the trip when there is nothing left to add', () => {
    expect(describeAddToTripEmpty(view(0, 0, 0), false, true).groups).toBe('Everything in your masterfile is already on this trip. Impressive.');
    expect(describeAddToTripEmpty(view(2, 2, 0), false, true).groups).toBe('Everything else in your masterfile is already on this trip. Impressive.');
  });

  it('says the masterfile is empty, rather than claiming everything is on the trip, when it has no items', () => {
    expect(describeAddToTripEmpty(view(0, 0, 0), false, false).groups).toMatch(/^The masterfile has no items yet\./);
  });

  it('Add task: says nothing is removed earlier, and says why the library has nothing to offer', () => {
    expect(describeAddTaskEmpty({ removed: none, fromLibrary: some }, true)).toEqual({
      removed: 'Nothing removed earlier. Any task you remove from this trip waits here until you want it back.',
      fromLibrary: null,
    });
    expect(describeAddTaskEmpty({ removed: some, fromLibrary: none }, true)).toEqual({
      removed: null,
      fromLibrary: 'Everything else in the library is already on this trip.',
    });
    expect(describeAddTaskEmpty({ removed: some, fromLibrary: none }, false).fromLibrary).toMatch(/^The library has no tasks yet\./);
  });
});
