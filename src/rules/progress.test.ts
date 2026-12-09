import { describe, expect, it } from 'vitest';
import { fixtureRecords, NOW, testContext } from '../test/fixture';
import { tripItemFromMaster } from './autofill';
import { packedCount } from './progress';

const { masterItems } = fixtureRecords();
const lines = masterItems.slice(0, 5).map((m) => tripItemFromMaster(m, 'trip-1', testContext()));

describe('rule 9: progress counts', () => {
  it('counts ticked lines over all lines', () => {
    const items = lines.map((l, i) => ({ ...l, packed: i < 2 }));
    expect(packedCount(items)).toEqual({ packed: 2, total: 5 });
  });

  it('counts one tick per line whatever the quantity', () => {
    const items = lines.map((l, i) => ({ ...l, quantity: i === 0 ? 6 : 1, packed: i === 0 }));
    expect(packedCount(items)).toEqual({ packed: 1, total: 5 });
  });

  it('ignores deleted lines', () => {
    const items = lines.map((l, i) => ({ ...l, packed: true, deletedAt: i === 4 ? NOW : null }));
    expect(packedCount(items)).toEqual({ packed: 4, total: 4 });
  });

  it('gives 0 of 0 for an empty trip', () => {
    expect(packedCount([])).toEqual({ packed: 0, total: 0 });
  });
});
