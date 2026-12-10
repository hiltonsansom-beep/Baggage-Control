// A trip's tasks (SPEC.md, Screens, rules 3, 5, 9, 18 and 19, and "Tasks in phase 6"):
// the count, what Add task offers, tasks added by hand, one-off tasks, removing a
// task and restoring a removed one. Pure, so the logic can be tested without a
// screen or a database.
//
// Ticking and renaming use updateTripTask in touched.ts (rule 3), and a task
// made from a template uses tripTaskFromTemplate in autofill.ts, so those rules
// live in one place each.
import type { TaskTemplate, TripTask } from '../db/types';
import { tripTaskFromTemplate } from './autofill';
import { isLive, type RuleContext } from './context';
import { compareTemplates } from './taskTemplates';

/** Order, then name, then ID, so the list never jumps about. */
export function compareTasks(a: TripTask, b: TripTask): number {
  return a.order - b.order || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

/** The trip's live tasks, in the order the Tasks tab lists them. */
export function sortTasks(tasks: readonly TripTask[]): TripTask[] {
  return tasks.filter(isLive).sort(compareTasks);
}

export interface TaskCount {
  done: number;
  total: number;
}

/**
 * The done-of-total count on the Tasks tab. Tasks are never part of the packed
 * count (rule 9), which only ever looks at trip items.
 */
export function taskCount(tasks: readonly TripTask[]): TaskCount {
  const live = tasks.filter(isLive);
  return { done: live.filter((t) => t.done).length, total: live.length };
}

/** A task made from a template (not a one-off). */
const isFromTemplate = (task: TripTask) => task.templateId !== null;

/**
 * Rules 18 and 19: a removed task comes back as the same record. `deletedAt`,
 * `removedByUser` and `done` are cleared, and everything else, its name and
 * order included, is kept. Restoring counts as adding by hand, so the task is
 * touched and has `addedByHand` set. One function for library tasks and
 * one-off tasks, so they cannot come back differently.
 */
function reviveTask(task: TripTask, now: string): TripTask {
  return { ...task, deletedAt: null, removedByUser: false, done: false, touched: true, addedByHand: true, updatedAt: now };
}

/** The earlier task that comes back for a template. If several exist, the most recently changed one. */
function latestRemovedFromTemplate(tripTasks: readonly TripTask[], templateId: string): TripTask | undefined {
  return tripTasks
    .filter((t) => isFromTemplate(t) && !isLive(t) && t.templateId === templateId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))[0];
}

export interface AddableTemplate {
  template: TaskTemplate;
  /** The trip had a task for this template that was removed, by the user or by a tag or switch turned off. */
  removedEarlier: boolean;
}

/**
 * Templates Add task offers: live and not archived, with no live task on the
 * trip. Templates removed earlier are included. `tripTasks` are this trip's
 * tasks, deleted ones included.
 */
export function addableTemplates(templates: readonly TaskTemplate[], tripTasks: readonly TripTask[]): AddableTemplate[] {
  const fromTemplates = tripTasks.filter(isFromTemplate);
  const onTrip = new Set(fromTemplates.filter(isLive).map((t) => t.templateId));
  const removed = new Set(fromTemplates.filter((t) => !isLive(t)).map((t) => t.templateId));
  return templates
    .filter((t) => isLive(t) && !t.archived && !onTrip.has(t.id))
    .sort(compareTemplates)
    .map((template) => ({ template, removedEarlier: removed.has(template.id) }));
}

export interface AddTemplatesInput {
  tripId: string;
  templateIds: readonly string[];
  templates: readonly TaskTemplate[];
  /** All of this trip's tasks, deleted ones included. */
  tripTasks: readonly TripTask[];
  ctx: RuleContext;
}

/**
 * Tasks to write for the chosen templates. A task removed earlier comes back as
 * the same task: deletedAt, removedByUser and done are cleared (as rule 5 does
 * for items), and its name and order are kept. Anything else gets a new task
 * from the template, with its name and order. Either way the task is touched
 * from the moment it is added (rule 18) and has addedByHand set (SPEC.md,
 * Records). Templates that cannot be added, such as archived ones or ones
 * already on the trip, are skipped.
 */
export function addTemplatesToTrip(input: AddTemplatesInput): { added: TripTask[]; revived: TripTask[] } {
  const { tripId, templateIds, templates, ctx } = input;
  const tripTasks = input.tripTasks.filter((t) => t.tripId === tripId);
  const addable = new Map(addableTemplates(templates, tripTasks).map((a) => [a.template.id, a.template]));
  const added: TripTask[] = [];
  const revived: TripTask[] = [];
  for (const id of new Set(templateIds)) {
    const template = addable.get(id);
    if (!template) continue;
    // If several earlier tasks exist for the template, the most recently changed one comes back.
    const earlier = latestRemovedFromTemplate(tripTasks, id);
    if (earlier) {
      revived.push(reviveTask(earlier, ctx.now));
    } else {
      added.push({ ...tripTaskFromTemplate(template, tripId, ctx), touched: true, addedByHand: true });
    }
  }
  return { added, revived };
}

/**
 * Rule 19: the removed one-off tasks Add task offers. Rule 4 never removes a
 * one-off task, so a one-off task is removed only when the user removed it.
 * `tripTasks` are this trip's tasks, deleted ones included.
 */
export function removedOneOffTasks(tripTasks: readonly TripTask[]): TripTask[] {
  return tripTasks.filter((t) => t.templateId === null && !isLive(t) && t.removedByUser);
}

export interface RestoreTasksInput {
  tripId: string;
  /** IDs of removed one-off tasks, as removedOneOffTasks offers them. */
  taskIds: readonly string[];
  /** All of this trip's tasks, deleted ones included. */
  tripTasks: readonly TripTask[];
  ctx: RuleContext;
}

/**
 * Rule 19: the chosen removed one-off tasks, each returned as the same task (see
 * reviveTask). Anything not on offer, such as a task that is already back or an
 * ID listed twice, is skipped.
 */
export function restoreOneOffTasks(input: RestoreTasksInput): TripTask[] {
  const { tripId, taskIds, ctx } = input;
  const offered = new Map(
    removedOneOffTasks(input.tripTasks.filter((t) => t.tripId === tripId)).map((t) => [t.id, t]),
  );
  return [...new Set(taskIds)].flatMap((id) => {
    const task = offered.get(id);
    return task ? [reviveTask(task, ctx.now)] : [];
  });
}

/** One row in the Add task sheet's Removed earlier list (SPEC.md, phase 8). */
export interface RemovedTaskEntry {
  /** 'template' is a library task, brought back through its template. 'one-off' is brought back by task. */
  kind: 'template' | 'one-off';
  /** What to pass back to restore it: the template's ID for 'template', the task's ID for 'one-off'. */
  id: string;
  name: string;
  /** The library task's template, otherwise null. */
  template: TaskTemplate | null;
  /** When it was removed, to put the latest first. */
  removedAt: string;
}

export interface AddTaskView {
  /** The Removed earlier list: latest removed first, then by name. */
  removed: RemovedTaskEntry[];
  /** Templates that can be added and are not removed earlier, in library order. */
  fromLibrary: TaskTemplate[];
}

/**
 * What the Add task sheet shows (rule 19 and phase 8): the Removed earlier list,
 * then the library templates not on the trip. Built on addableTemplates, which
 * decides which templates can be added. `tripTasks` are this trip's tasks,
 * deleted ones included.
 */
export function addTaskView(templates: readonly TaskTemplate[], tripTasks: readonly TripTask[]): AddTaskView {
  const addable = addableTemplates(templates, tripTasks);
  const fromTemplates: RemovedTaskEntry[] = addable
    .filter((a) => a.removedEarlier)
    .map(({ template }) => ({
      kind: 'template' as const,
      id: template.id,
      name: template.name,
      template,
      removedAt: latestRemovedFromTemplate(tripTasks, template.id)?.deletedAt ?? '',
    }));
  const oneOffs: RemovedTaskEntry[] = removedOneOffTasks(tripTasks).map((t) => ({
    kind: 'one-off' as const,
    id: t.id,
    name: t.name,
    template: null,
    removedAt: t.deletedAt ?? '',
  }));
  return {
    removed: [...fromTemplates, ...oneOffs].sort(
      (a, b) => b.removedAt.localeCompare(a.removedAt) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
    ),
    fromLibrary: addable.filter((a) => !a.removedEarlier).map((a) => a.template),
  };
}

/** The next free position at the end of the trip's task list. Counts removed tasks too. */
export function nextTaskOrder(tripId: string, tripTasks: readonly TripTask[]): number {
  const orders = tripTasks.filter((t) => t.tripId === tripId).map((t) => t.order);
  return orders.length === 0 ? 1 : Math.max(...orders) + 1;
}

/**
 * A one-off task: a name, no template, at the end of the list, touched from
 * the moment it is added (rule 18) and with addedByHand set, as it is only
 * ever added through Add task. Rule 4 never adds or removes it.
 */
export function oneOffTask(tripId: string, name: string, tripTasks: readonly TripTask[], ctx: RuleContext): TripTask {
  return {
    id: ctx.newId(),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
    tripId,
    templateId: null,
    name: name.trim(),
    done: false,
    order: nextTaskOrder(tripId, tripTasks),
    touched: true,
    removedByUser: false,
    addedByHand: true,
  };
}

/** Sets deletedAt and removedByUser, as rule 5 does for items. Add task can bring a template's task back. */
export function removeTask(task: TripTask, now: string): TripTask {
  return { ...task, deletedAt: now, removedByUser: true, updatedAt: now };
}
