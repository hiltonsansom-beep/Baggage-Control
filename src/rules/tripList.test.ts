import { describe, expect, it } from 'vitest';
import { makeTrip, NOW } from '../test/fixture';
import { splitTrips } from './tripList';

const trip = (id: string, startDate: string, endDate: string, extra = {}) =>
  makeTrip({ id, name: id, startDate, endDate, ...extra });
const ids = (trips: { id: string }[]) => trips.map((t) => t.id);
const TODAY = '2027-03-10';

describe('Trips screen: upcoming and past', () => {
  it('splits on the end date: a trip ending today is still upcoming', () => {
    const { upcoming, past } = splitTrips(
      [
        trip('ends-today', '2027-03-05', '2027-03-10'),
        trip('ended-yesterday', '2027-03-01', '2027-03-09'),
        trip('starts-tomorrow', '2027-03-11', '2027-03-15'),
        trip('under-way', '2027-03-08', '2027-03-20'),
      ],
      TODAY,
    );
    expect(ids(upcoming)).toEqual(['ends-today', 'under-way', 'starts-tomorrow']);
    expect(ids(past)).toEqual(['ended-yesterday']);
  });

  it('sorts upcoming trips by start date, soonest first', () => {
    const { upcoming } = splitTrips(
      [trip('c', '2027-06-01', '2027-06-08'), trip('a', '2027-04-01', '2027-04-08'), trip('b', '2027-05-01', '2027-05-08')],
      TODAY,
    );
    expect(ids(upcoming)).toEqual(['a', 'b', 'c']);
  });

  it('sorts past trips newest first', () => {
    const { past } = splitTrips(
      [trip('old', '2025-01-01', '2025-01-08'), trip('newest', '2027-02-01', '2027-02-08'), trip('middle', '2026-01-01', '2026-01-08')],
      TODAY,
    );
    expect(ids(past)).toEqual(['newest', 'middle', 'old']);
  });

  it('breaks ties on end date, then name', () => {
    const { upcoming, past } = splitTrips(
      [
        trip('upcoming-b', '2027-05-01', '2027-05-08'),
        trip('upcoming-a', '2027-05-01', '2027-05-08'),
        trip('upcoming-short', '2027-05-01', '2027-05-03'),
        trip('past-b', '2026-05-01', '2026-05-08'),
        trip('past-a', '2026-05-01', '2026-05-08'),
        trip('past-long', '2026-05-01', '2026-05-20'),
      ],
      TODAY,
    );
    expect(ids(upcoming)).toEqual(['upcoming-short', 'upcoming-a', 'upcoming-b']);
    expect(ids(past)).toEqual(['past-long', 'past-a', 'past-b']);
  });

  it('ignores deleted trips', () => {
    const { upcoming, past } = splitTrips(
      [trip('kept', '2027-04-01', '2027-04-08'), trip('gone', '2027-04-01', '2027-04-08', { deletedAt: NOW }), trip('gone-past', '2020-01-01', '2020-01-08', { deletedAt: NOW })],
      TODAY,
    );
    expect(ids(upcoming)).toEqual(['kept']);
    expect(past).toEqual([]);
  });

  it('copes with no trips, and does not change the list it is given', () => {
    expect(splitTrips([], TODAY)).toEqual({ upcoming: [], past: [] });
    const input = [trip('b', '2027-06-01', '2027-06-08'), trip('a', '2027-04-01', '2027-04-08')];
    splitTrips(input, TODAY);
    expect(ids(input)).toEqual(['b', 'a']);
  });
});
