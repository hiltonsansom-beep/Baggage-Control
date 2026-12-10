// The trip item sheet (SPEC.md, Screens): quantity, bag, category, to buy and note.
// Rule 6: quantity defaults to 1.

export const MAX_QUANTITY = 999;

export const QUANTITY_MESSAGE = `Quantity must be a whole number from 1 to ${MAX_QUANTITY}.`;

/** A whole number from 1 to MAX_QUANTITY typed as text, or null when it is anything else. */
export function parseQuantity(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= 1 && value <= MAX_QUANTITY ? value : null;
}

export interface ItemDetails {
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
