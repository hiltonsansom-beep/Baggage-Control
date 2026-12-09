// Rules 1 and 2 (SPEC.md): auto-fill on a new trip, and the snapshot a trip
// item takes from its master item.
import type { MasterItem, TaskTemplate, Trip, TripItem, TripTask } from '../db/types';
import { isLive, type RuleContext } from './context';
import { matchesActiveTags, tripActiveTagIds } from './tags';

/** Rule 1: master items that join a new trip. */
export function autoFillMasterItems(
  masterItems: readonly MasterItem[],
  active: ReadonlySet<string>,
): MasterItem[] {
  return masterItems.filter(
    (m) => isLive(m) && !m.archived && m.defaultOn && matchesActiveTags(m.tagIds, active),
  );
}

/** Rule 1: task templates that join a new trip (no defaultOn check). */
export function autoFillTaskTemplates(
  templates: readonly TaskTemplate[],
  active: ReadonlySet<string>,
): TaskTemplate[] {
  return templates.filter((t) => isLive(t) && !t.archived && matchesActiveTags(t.tagIds, active));
}

/**
 * Rule 2: a trip item copies name, categoryId, packLast and keepInCabin from
 * its master item when created. Later masterfile edits do not change it.
 * Rule 6: quantity defaults to 1. New items start unassigned (no bag).
 */
export function tripItemFromMaster(master: MasterItem, tripId: string, ctx: RuleContext): TripItem {
  return {
    id: ctx.newId(),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
    tripId,
    masterItemId: master.id,
    name: master.name,
    categoryId: master.categoryId,
    quantity: 1,
    bagId: null,
    packed: false,
    toBuy: false,
    note: '',
    packLast: master.packLast,
    keepInCabin: master.keepInCabin,
    occasionId: null,
    occasionDescription: '',
    touched: false,
    removedByUser: false,
  };
}

export function tripTaskFromTemplate(
  template: TaskTemplate,
  tripId: string,
  ctx: RuleContext,
): TripTask {
  return {
    id: ctx.newId(),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
    tripId,
    templateId: template.id,
    name: template.name,
    done: false,
    order: template.order,
    touched: false,
    removedByUser: false,
    addedByHand: false,
  };
}

/** Rule 1 applied to a new trip: the trip items and trip tasks it starts with. */
export function autoFillTrip(
  trip: Trip,
  masterItems: readonly MasterItem[],
  templates: readonly TaskTemplate[],
  ctx: RuleContext,
): { tripItems: TripItem[]; tripTasks: TripTask[] } {
  const active = tripActiveTagIds(trip);
  return {
    tripItems: autoFillMasterItems(masterItems, active).map((m) => tripItemFromMaster(m, trip.id, ctx)),
    tripTasks: autoFillTaskTemplates(templates, active).map((t) => tripTaskFromTemplate(t, trip.id, ctx)),
  };
}
