import { describe, expect, it } from 'vitest';
import { LATER, makeTrip, NOW, testContext } from '../test/fixture';
import { applyDraft, buildTrip, draftFromTrip, emptyTripDraft, endKeepingLength, MAX_TRIP_TEXT_LENGTH, validateDates, validateTripDraft, withStartDate } from './draft';

const good = { ...emptyTripDraft('2027-03-01'), name: 'Alps' };

describe('trip form checks', () => {
  it('starts today and lasts a week, with both switches off', () => {
    expect(emptyTripDraft('2027-03-01')).toEqual({
      name: '', destination: '', startDate: '2027-03-01', endDate: '2027-03-08',
      flying: false, crossingBorders: false, activeTagIds: [],
    });
  });

  it('accepts a good draft, with or without a destination', () => {
    expect(validateTripDraft(good)).toBeNull();
    expect(validateTripDraft({ ...good, destination: 'Austria' })).toBeNull();
  });

  it('needs a name and keeps names to a sensible length', () => {
    expect(validateTripDraft({ ...good, name: '   ' })).toMatch(/name/);
    expect(validateTripDraft({ ...good, name: 'x'.repeat(MAX_TRIP_TEXT_LENGTH + 1) })).toMatch(/characters/);
    expect(validateTripDraft({ ...good, destination: 'x'.repeat(MAX_TRIP_TEXT_LENGTH + 1) })).toMatch(/destination/);
  });

  it('requires the end date on or after the start date', () => {
    expect(validateDates('2027-03-05', '2027-03-04')).toMatch(/on or after/);
    expect(validateDates('2027-03-05', '2027-03-05')).toBeNull();
    expect(validateDates('2027-03-05', '2027-03-06')).toBeNull();
    expect(validateTripDraft({ ...good, startDate: '2027-03-09', endDate: '2027-03-08' })).toMatch(/on or after/);
  });

  it('rejects missing or impossible dates', () => {
    expect(validateDates('', '2027-03-05')).toMatch(/start date/);
    expect(validateDates('2027-03-05', '')).toMatch(/end date/);
    expect(validateDates('2027-02-30', '2027-03-05')).toMatch(/start date/);
  });

  it('moves the end date along when the start date is pushed past it', () => {
    expect(withStartDate(good, '2027-04-01')).toMatchObject({ startDate: '2027-04-01', endDate: '2027-04-01' });
    expect(withStartDate(good, '2027-03-03')).toMatchObject({ startDate: '2027-03-03', endDate: '2027-03-08' });
  });
});

describe('trip form to Trip record', () => {
  it('builds a trip with a new id, trimmed text, timestamps and no deletedAt', () => {
    const trip = buildTrip({ ...good, name: '  Alps ', destination: ' Austria ', flying: true, activeTagIds: ['tag-ski', 'tag-ski'] }, testContext());
    expect(trip).toEqual({
      id: 'new-1', createdAt: NOW, updatedAt: NOW, deletedAt: null, name: 'Alps', destination: 'Austria',
      startDate: '2027-03-01', endDate: '2027-03-08', flying: true, crossingBorders: false, activeTagIds: ['tag-ski'],
    });
  });

  it('never stores a system tag among the chosen activity tags', () => {
    expect(buildTrip({ ...good, activeTagIds: ['tag-flying', 'tag-ski', 'tag-borders'] }, testContext()).activeTagIds).toEqual(['tag-ski']);
    expect(draftFromTrip(makeTrip({ activeTagIds: ['tag-flying', 'tag-ski'] })).activeTagIds).toEqual(['tag-ski']);
  });

  it('round-trips a trip through the form', () => {
    const trip = makeTrip({ name: 'Alps', destination: 'Austria', flying: true, activeTagIds: ['tag-ski'] });
    expect(applyDraft(trip, draftFromTrip(trip))).toEqual(trip);
  });

  it('applying a draft keeps the id, createdAt and deletedAt', () => {
    const trip = makeTrip();
    const after = applyDraft(trip, { ...draftFromTrip(trip), name: 'Renamed', flying: true });
    expect(after).toMatchObject({ id: trip.id, createdAt: NOW, deletedAt: null, name: 'Renamed', flying: true });
    expect(after.updatedAt).not.toBe(LATER);
  });
});

describe('Duplicate: choosing a new start date', () => {
  it('moves the end date with it, so the trip keeps its length', () => {
    expect(endKeepingLength('2027-03-01', '2027-03-08', '2028-03-10')).toBe('2028-03-17');
    expect(endKeepingLength('2027-03-01', '2027-03-01', '2028-03-10')).toBe('2028-03-10');
  });

  it('crosses month ends and leap days', () => {
    expect(endKeepingLength('2027-12-28', '2028-01-04', '2028-02-25')).toBe('2028-03-03');
  });

  it('leaves the end date alone if a date is cleared or invalid', () => {
    expect(endKeepingLength('2027-03-01', '2027-03-08', '')).toBe('2027-03-08');
  });
});
