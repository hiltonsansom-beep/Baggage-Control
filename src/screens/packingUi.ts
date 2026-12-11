// What the Packing tab is showing: the view, the hide-ticked toggle, search and
// filters. Kept per trip for as long as the app stays open, so going to the
// Bags tab or Add to trip and coming back does not reset it. It is only
// remembered in memory: a fresh launch starts from the defaults. The one exception,
// which groups are collapsed, is kept on the phone instead (src/screens/collapsedGroups.ts).
import { NO_PACKING_FILTER, type PackingFilter, type PackingMode } from '../rules/packingView';

export interface PackingUi {
  mode: PackingMode;
  hideTicked: boolean;
  /** Whether the search box and the category and tag filters are showing. */
  filtersOpen: boolean;
  filter: PackingFilter;
}

export const DEFAULT_PACKING_UI: PackingUi = { mode: 'category', hideTicked: false, filtersOpen: false, filter: NO_PACKING_FILTER };

const remembered = new Map<string, PackingUi>();

export function recallPackingUi(tripId: string): PackingUi {
  return remembered.get(tripId) ?? DEFAULT_PACKING_UI;
}

export function rememberPackingUi(tripId: string, ui: PackingUi): void {
  remembered.set(tripId, ui);
}
