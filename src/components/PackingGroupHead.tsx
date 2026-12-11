// The heading of a Packing tab group (SPEC.md, rule 26 and "Collapse and rename"): an
// arrow, the title and the count, all one button that collapses or expands the group,
// with a category's Remove button beside it as a separate button. The decisions are
// made in src/rules/packingCollapse.ts; this file shows them.
import { groupToggleLabel } from '../rules/packingCollapse';
import type { PackingGroup } from '../rules/packingView';
import { plural } from '../trips/format';

/** Down while the group is expanded, right while it is collapsed. Decorative: the heading's label says which. */
function GroupArrow({ collapsed }: { collapsed: boolean }) {
  return (
    <svg className="group-arrow" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <path
        d={collapsed ? 'M4 2l4 4-4 4' : 'M2 4l4 4 4-4'}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PackingGroupHead({
  group,
  toggleOff,
  showRemove,
  onToggle,
  onRemove,
}: {
  group: PackingGroup;
  /** While a search or filter is on every group is held open (rule 26), so the heading cannot be toggled. */
  toggleOff: boolean;
  /** Category view, not in select mode, on a category group (SPEC.md, phase 7b). */
  showRemove: boolean;
  onToggle: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="group-head">
      <h2 className="group-title">
        <button type="button" className="group-toggle" aria-label={groupToggleLabel(group, group.collapsed)} disabled={toggleOff} onClick={onToggle}>
          <GroupArrow collapsed={group.collapsed} />
          <span className="group-name">{group.title}</span>
          <span className="group-counts">
            {group.warnings > 0 && <span className="warn-text small">{plural(group.warnings, 'cabin warning', 'cabin warnings')}</span>}
            <span className="count">
              {group.packed} of {group.total}
            </span>
          </span>
        </button>
      </h2>
      {showRemove && (
        <button type="button" className="button secondary compact warn-text" aria-label={`Remove ${group.title}`} onClick={onRemove}>
          Remove
        </button>
      )}
    </div>
  );
}
