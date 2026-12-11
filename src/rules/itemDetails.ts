// The trip item sheet (SPEC.md, Screens): name (one-off lines only), quantity, bag, category,
// to buy and note. Rule 6: quantity defaults to 1.
import type { TripItem } from '../db/types';

export const MAX_QUANTITY = 999;

export const QUANTITY_MESSAGE = `Quantity must be a whole number from 1 to ${MAX_QUANTITY}.`;

/** A whole number from 1 to MAX_QUANTITY typed as text, or null when it is anything else. */
export function parseQuantity(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= 1 && value <= MAX_QUANTITY ? value : null;
}

/**
 * Rule 25: only a one-off line, which has no master item, can be renamed on a trip. A line linked
 * to a master item keeps the name it took from it (rule 2), so the sheet has no Name field for it.
 */
export function canRenameLine(item: Pick<TripItem, 'masterItemId'>): boolean {
  return item.masterItemId === null;
}

export interface ItemDetails {
  /**
   * A one-off line's name (rule 25). Left out when the sheet has no Name field. A different name is
   * refused on a line linked to a master item, and must pass the one-off name check on any other.
   */
  name?: string;
  quantity: number;
  /** null means unassigned. */
  bagId: string | null;
  toBuy: boolean;
  note: string;
  /**
   * The line's category (rule 22). Left out when the sheet is not changing it.
   * A different category marks the line touched (rule 3).
   */
  categoryId?: string;
  /**
   * An occasion item's free-text description, such as colour and brand. Only
   * applied to occasion items. Changing it does not make the line touched (rule 3).
   */
  description?: string;
}
