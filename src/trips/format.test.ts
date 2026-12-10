import { describe, expect, it } from 'vitest';
import {
  describeCategoryRemoved,
  describeLinesMoved,
  describeLinesRemoved,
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
