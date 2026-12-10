// Database operations for the Task library and for a trip's tasks. Each is one
// transaction. The decisions are made by the rule functions in src/rules; this
// file reads the records they need and writes the result.
import type { BaggageControlDB } from '../db/db';
import type { TaskTemplate, TripTask } from '../db/types';
import { isLive, type RuleContext } from '../rules/context';
import {
  archiveTemplate,
  createTaskTemplate,
  restoreTemplate,
  updateTaskTemplate,
  validateTaskName,
  validateTemplateDraft,
  type TaskTemplateDraft,
} from '../rules/taskTemplates';
import { addTemplatesToTrip, oneOffTask, removeTask, restoreOneOffTasks } from '../rules/tripTasks';
import { updateTripTask } from '../rules/touched';

// ---- Task library ----

async function liveTemplate(db: BaggageControlDB, templateId: string): Promise<TaskTemplate> {
  const template = await db.taskTemplates.get(templateId);
  if (!template || !isLive(template)) throw new Error('This task is no longer in the library.');
  return template;
}

/** Adds a template at the end of the list. */
export async function addTaskTemplate(db: BaggageControlDB, draft: TaskTemplateDraft, ctx: RuleContext): Promise<TaskTemplate> {
  const problem = validateTemplateDraft(draft);
  if (problem) throw new Error(problem);
  return db.transaction('rw', db.taskTemplates, async () => {
    const template = createTaskTemplate(draft, await db.taskTemplates.toArray(), ctx);
    await db.taskTemplates.add(template);
    return template;
  });
}

/** Saves an edit. Tasks already on trips are not changed. */
export async function saveTaskTemplate(
  db: BaggageControlDB,
  templateId: string,
  draft: TaskTemplateDraft,
  now: string,
): Promise<TaskTemplate> {
  const problem = validateTemplateDraft(draft);
  if (problem) throw new Error(problem);
  return db.transaction('rw', db.taskTemplates, async () => {
    const template = await liveTemplate(db, templateId);
    const next = updateTaskTemplate(template, draft, now);
    if (next !== template) await db.taskTemplates.put(next);
    return next;
  });
}

/** Archives a template. Its tasks stay on existing trips. */
export async function archiveTaskTemplate(db: BaggageControlDB, templateId: string, now: string): Promise<TaskTemplate> {
  return db.transaction('rw', db.taskTemplates, async () => {
    const template = await liveTemplate(db, templateId);
    const next = archiveTemplate(template, now);
    if (next !== template) await db.taskTemplates.put(next);
    return next;
  });
}

export async function restoreTaskTemplate(db: BaggageControlDB, templateId: string, now: string): Promise<TaskTemplate> {
  return db.transaction('rw', db.taskTemplates, async () => {
    const template = await liveTemplate(db, templateId);
    const next = restoreTemplate(template, now);
    if (next !== template) await db.taskTemplates.put(next);
    return next;
  });
}

// ---- A trip's tasks ----

async function liveTask(db: BaggageControlDB, taskId: string): Promise<TripTask> {
  const task = await db.tripTasks.get(taskId);
  if (!task || !isLive(task)) throw new Error('This task is no longer on the trip.');
  return task;
}

/** Ticks or unticks a task. Ticking marks it touched (rule 3). Unticking never clears touched. */
export async function setTaskDone(db: BaggageControlDB, taskId: string, done: boolean, now: string): Promise<void> {
  await db.transaction('rw', db.tripTasks, async () => {
    const task = await liveTask(db, taskId);
    const next = updateTripTask(task, { done }, now);
    if (next !== task) await db.tripTasks.put(next);
  });
}

/** Renames a task. It becomes touched only if the name really changed (rule 3). */
export async function renameTask(db: BaggageControlDB, taskId: string, name: string, now: string): Promise<TripTask> {
  const problem = validateTaskName(name);
  if (problem) throw new Error(problem);
  return db.transaction('rw', db.tripTasks, async () => {
    const task = await liveTask(db, taskId);
    const next = updateTripTask(task, { name: name.trim() }, now);
    if (next !== task) await db.tripTasks.put(next);
    return next;
  });
}

/** Sets deletedAt and removedByUser. Add task can bring any removed task back (rule 19). */
export async function removeTaskFromTrip(db: BaggageControlDB, taskId: string, now: string): Promise<TripTask> {
  return db.transaction('rw', db.tripTasks, async () => {
    const task = await liveTask(db, taskId);
    const removed = removeTask(task, now);
    await db.tripTasks.put(removed);
    return removed;
  });
}

export interface AddTasksInput {
  templateIds: readonly string[];
  /** Names of one-off tasks. */
  oneOffs?: readonly string[];
  /** Removed one-off tasks to bring back (rule 19), by task ID. */
  taskIds?: readonly string[];
}

export interface AddedTaskCounts {
  /** New tasks made from templates. */
  added: number;
  /** Tasks removed earlier that came back, library tasks and one-off tasks (rule 19). */
  revived: number;
  oneOffs: number;
}

/**
 * Add task: the chosen templates and any one-off tasks, all touched from the
 * moment they are added (rule 18) and with addedByHand set (SPEC.md, Records).
 * A task removed earlier comes back as the same task (rule 19): a library task
 * by template ID, a one-off task by task ID. It is one transaction, so a
 * failure writes nothing.
 */
export async function addTasksToTrip(
  db: BaggageControlDB,
  tripId: string,
  input: AddTasksInput,
  ctx: RuleContext,
): Promise<AddedTaskCounts> {
  const oneOffNames = input.oneOffs ?? [];
  for (const name of oneOffNames) {
    const problem = validateTaskName(name);
    if (problem) throw new Error(problem);
  }
  return db.transaction('rw', [db.trips, db.tripTasks, db.taskTemplates], async () => {
    const trip = await db.trips.get(tripId);
    if (!trip || !isLive(trip)) throw new Error('This trip no longer exists.');
    const [templates, tripTasks] = await Promise.all([
      db.taskTemplates.toArray(),
      db.tripTasks.where('tripId').equals(tripId).toArray(),
    ]);
    const { added, revived } = addTemplatesToTrip({ tripId, templateIds: input.templateIds, templates, tripTasks, ctx });
    const restored = restoreOneOffTasks({ tripId, taskIds: input.taskIds ?? [], tripTasks, ctx });
    // Each one-off goes after the tasks already there, including the ones just made.
    const oneOffs: TripTask[] = [];
    for (const name of oneOffNames) oneOffs.push(oneOffTask(tripId, name, [...tripTasks, ...added, ...oneOffs], ctx));
    await db.tripTasks.bulkAdd([...added, ...oneOffs]);
    await db.tripTasks.bulkPut([...revived, ...restored]);
    return { added: added.length, revived: revived.length + restored.length, oneOffs: oneOffs.length };
  });
}
