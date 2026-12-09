// The words under a line's name on the Packing tab, in category view and bag
// view (SPEC.md, rule 7 and "Occasions in phase 5"). Kept pure so the labels
// can be tested. The caller supplies the lookups, so this file knows nothing
// about dates or the database.
import type { TripItem } from '../db/types';
import type { PackingMode } from './packingView';

export interface LineLookup {
  categoryName: (categoryId: string) => string;
  /** undefined when the bag is missing. */
  bagName: (bagId: string) => string | undefined;
  /** The occasion's name and date, or undefined when the occasion is missing. */
  occasionLabel: (occasionId: string) => string | undefined;
}

export interface LineText {
  /** Occasion items only: the free-text colour, brand and so on. */
  description: string;
  /** Where the line sits in the other view (its bag in category view, its category in bag view), then To buy, then the note. */
  detail: string;
  /** Occasion items only: the occasion name and date. Shown in both views. */
  occasion: string;
}

export function lineText(item: TripItem, mode: PackingMode, lookup: LineLookup): LineText {
  const place = mode === 'category' ? (item.bagId === null ? undefined : lookup.bagName(item.bagId)) : lookup.categoryName(item.categoryId);
  return {
    description: item.occasionDescription,
    detail: [place, item.toBuy ? 'To buy' : '', item.note].filter((part): part is string => Boolean(part)).join(' · '),
    occasion: item.occasionId === null ? '' : (lookup.occasionLabel(item.occasionId) ?? ''),
  };
}
