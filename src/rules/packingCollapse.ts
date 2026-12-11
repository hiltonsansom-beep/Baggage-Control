// Collapsible groups on the Packing tab (SPEC.md, rule 26 and "Collapse and
// rename"): which groups are collapsed, what tapping a heading or Collapse all
// or Expand all does to that, and the heading's label. Pure, so it can be tested
// without a screen. The groups are identified by `PackingGroup.key`, which is
// different in the two views (a category's or a bag's ID, `pack-last`, `unassigned`).

/** The keys of the collapsed groups, as kept for one trip. */
export type CollapsedGroups = ReadonlySet<string>;

/**
 * Rule 26: whether a group is shown collapsed. While a search or filter is on,
 * every group on screen is shown expanded, whatever is kept. The kept set is
 * never changed by that.
 */
export function isGroupCollapsed(collapsed: CollapsedGroups, key: string, filtering: boolean): boolean {
  return !filtering && collapsed.has(key);
}

/** Tapping a heading or its arrow: the group collapses if it was expanded, and expands if it was collapsed. */
export function toggleGroup(collapsed: CollapsedGroups, key: string): Set<string> {
  const next = new Set(collapsed);
  if (!next.delete(key)) next.add(key);
  return next;
}

/** Collapse all: every group of the view on show, in addition to any already collapsed. */
export function collapseGroups(collapsed: CollapsedGroups, keys: readonly string[]): Set<string> {
  return new Set([...collapsed, ...keys]);
}

/** Expand all: none of the view's groups is collapsed. Groups of the other view are left as they were. */
export function expandGroups(collapsed: CollapsedGroups, keys: readonly string[]): Set<string> {
  const expanded = new Set(keys);
  return new Set([...collapsed].filter((key) => !expanded.has(key)));
}

/**
 * The heading's accessible label: the group's title, its count and whether it is
 * expanded or collapsed, for example "Tech and chargers, 1 of 2 packed, collapsed".
 */
export function groupToggleLabel(group: { title: string; packed: number; total: number }, collapsed: boolean): string {
  return `${group.title}, ${group.packed} of ${group.total} packed, ${collapsed ? 'collapsed' : 'expanded'}`;
}
