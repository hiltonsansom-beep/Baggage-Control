import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, isDateString, isUpcoming, nights, todayLocal } from './dates';

describe('trip dates (worked out, never stored)', () => {
  it('counts nights as the days between start and end date', () => {
    expect(nights({ startDate: '2027-03-01', endDate: '2027-03-08' })).toBe(7);
    expect(nights({ startDate: '2027-03-01', endDate: '2027-03-01' })).toBe(0);
  });

  it('is not thrown by the clocks changing', () => {
    // Clocks change in Europe on the last Sunday of March.
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
    expect(addDays('2027-10-30', 2)).toBe('2027-11-01');
  });

  it('adds days across month ends and leap days', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2027-01-10', -11)).toBe('2026-12-30');
  });

  it('keeps a trip upcoming until its end date has passed', () => {
    expect(isUpcoming({ endDate: '2027-05-10' }, '2027-05-09')).toBe(true);
    expect(isUpcoming({ endDate: '2027-05-10' }, '2027-05-10')).toBe(true);
    expect(isUpcoming({ endDate: '2027-05-10' }, '2027-05-11')).toBe(false);
  });

  it('accepts only real YYYY-MM-DD dates', () => {
    expect(isDateString('2027-02-28')).toBe(true);
    expect(isDateString('2027-02-30')).toBe(false);
    expect(isDateString('28/02/2027')).toBe(false);
    expect(isDateString(20270228)).toBe(false);
  });

  it("reads today's date in local time", () => {
    expect(todayLocal(new Date(2027, 0, 5, 23, 59))).toBe('2027-01-05');
  });
});
