import { describe, expect, it } from 'vitest';
import { MAX_QUANTITY, parseQuantity } from './itemDetails';

describe('quantity (rule 6)', () => {
  it.each([
    ['1', 1],
    ['3', 3],
    [' 12 ', 12],
    ['007', 7],
    [String(MAX_QUANTITY), MAX_QUANTITY],
  ])('accepts %j as a whole number', (text, value) => {
    expect(parseQuantity(text)).toBe(value);
  });

  it.each(['', '  ', '0', '-1', '1.5', '2,5', 'two', '1e2', String(MAX_QUANTITY + 1)])('rejects %j', (text) => {
    expect(parseQuantity(text)).toBeNull();
  });
});
