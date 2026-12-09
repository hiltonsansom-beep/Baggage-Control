// Rule 4 (SPEC.md): changing a trip's tags or switches after creation.
import type { MasterItem, TaskTemplate, Trip, TripItem, TripTask } from '../db/types';
import { autoFillMasterItems, autoFillTaskTemplates, tripItemFromMaster, tripTaskFromTemplate } from './autofill';
import { isLive, type RuleContext } from './context';
import { sharesTag, tripActiveTagIds } from './tags';

export interface TripChangeInput {
  before: Trip;
  after: Trip;
  masterItems: readonly MasterItem[];
  taskTemplates: readonly TaskTemplate[];
  /** All of this trip's items, deleted ones included (they record user removals). */
  tripItems: readonly TripItem[];
  /** All of this trip's tasks, deleted ones included. */
  tripTasks: readonly TripTask[];
  ctx: RuleContext;
}

export interface TripChangeResult {
  trip: Trip;
  addedItems: TripItem[];
  /** Existing items, returned with deletedAt set. */
  removedItems: TripItem[];
  addedTasks: TripTask[];
  /** Existing tasks, returned with deletedAt set. */
  removedTasks: TripTask[];
}

function difference(a: ReadonlySet<string>, b: ReadonlySet<string>): Set<string> {
  return new Set([...a].filter((x) => !b.has(x)));
}

/**
 * When a tag or switch is turned on, matching master items and task templates
 * are added unless they are already on the trip or were removed by the user.
 * When one is turned off, matching items and tasks are removed if they are
 * untouched and no longer match any active tag. Touched ones stay. Bags are
 * never changed.
 *
 * Details where SPEC.md is silent:
 * - Items to add follow rule 1 (live, not archived, defaultOn) and must share
 *   a tag that was just turned on.
 * - Only generic lines count as "on the trip": an occasion item using the same
 *   master item as its type does not block the generic line, and occasion
 *   items and one-offs are never removed automatically.
 * - Tag matching for removal uses the master item's current tags, since trip
 *   items do not copy tags (rule 2).
 * - Automatic removal sets deletedAt but not removedByUser, so the item comes
 *   back as a fresh line if the tag is turned on again.
 */
export function applyTripChange(input: TripChangeInput): TripChangeResult {
  const { before, after, masterItems, taskTemplates, tripItems, tripTasks, ctx } = input;
  const activeBefore = tripActiveTagIds(before);
  const activeAfter = tripActiveTagIds(after);
  const turnedOn = difference(activeAfter, activeBefore);
  const turnedOff = difference(activeBefore, activeAfter);

  const genericItems = tripItems.filter((i) => i.occasionId === null && i.masterItemId !== null);
  const onTrip = new Set(genericItems.filter(isLive).map((i) => i.masterItemId));
  const removedByUser = new Set(
    genericItems.filter((i) => !isLive(i) && i.removedByUser).map((i) => i.masterItemId),
  );

  const addedItems =
    turnedOn.size === 0
      ? []
      : autoFillMasterItems(masterItems, activeAfter)
          .filter((m) => sharesTag(m.tagIds, turnedOn))
          .filter((m) => !onTrip.has(m.id) && !removedByUser.has(m.id))
          .map((m) => tripItemFromMaster(m, after.id, ctx));

  const masterById = new Map(masterItems.map((m) => [m.id, m]));
  const removedItems =
    turnedOff.size === 0
      ? []
      : genericItems
          .filter(isLive)
          .filter((i) => !i.touched)
          .filter((i) => {
            const master = masterById.get(i.masterItemId!);
            return (
              master !== undefined &&
              sharesTag(master.tagIds, turnedOff) &&
              !sharesTag(master.tagIds, activeAfter)
            );
          })
          .map((i) => ({ ...i, deletedAt: ctx.now, updatedAt: ctx.now }));

  const templateTasks = tripTasks.filter((t) => t.templateId !== null);
  const tasksOnTrip = new Set(templateTasks.filter(isLive).map((t) => t.templateId));
  const tasksRemovedByUser = new Set(
    templateTasks.filter((t) => !isLive(t) && t.removedByUser).map((t) => t.templateId),
  );

  const addedTasks =
    turnedOn.size === 0
      ? []
      : autoFillTaskTemplates(taskTemplates, activeAfter)
          .filter((t) => sharesTag(t.tagIds, turnedOn))
          .filter((t) => !tasksOnTrip.has(t.id) && !tasksRemovedByUser.has(t.id))
          .map((t) => tripTaskFromTemplate(t, after.id, ctx));

  const templateById = new Map(taskTemplates.map((t) => [t.id, t]));
  const removedTasks =
    turnedOff.size === 0
      ? []
      : templateTasks
          .filter(isLive)
          .filter((t) => !t.touched)
          .filter((t) => {
            const template = templateById.get(t.templateId!);
            return (
              template !== undefined &&
              sharesTag(template.tagIds, turnedOff) &&
              !sharesTag(template.tagIds, activeAfter)
            );
          })
          .map((t) => ({ ...t, deletedAt: ctx.now, updatedAt: ctx.now }));

  return {
    trip: { ...after, updatedAt: ctx.now },
    addedItems,
    removedItems,
    addedTasks,
    removedTasks,
  };
}
