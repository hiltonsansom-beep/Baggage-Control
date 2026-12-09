// The Task library (SPEC.md, Screens, and "Tasks in phase 6"): adding, editing,
// archiving and restoring task templates. Pure, so the logic can be tested
// without a screen or a database. Mirrors src/masterfile/edit.ts for master items.
import type { TaskTemplate } from '../db/types';
import { isLive, type RuleContext } from './context';

export const MAX_TASK_NAME_LENGTH = 60;

/** The template form. System tags and activity tags share one list of IDs, as on a master item. */
export interface TaskTemplateDraft {
  name: string;
  tagIds: string[];
}

export function emptyTemplateDraft(): TaskTemplateDraft {
  return { name: '', tagIds: [] };
}

export function draftFromTemplate(template: TaskTemplate): TaskTemplateDraft {
  return { name: template.name, tagIds: [...template.tagIds] };
}

/** Returns a message for the user, or null when a task name is fine. Used for templates, one-offs and renames. */
export function validateTaskName(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed === '') return 'Give the task a name.';
  if (trimmed.length > MAX_TASK_NAME_LENGTH) return `Keep the name to ${MAX_TASK_NAME_LENGTH} characters or fewer.`;
  return null;
}

/** Returns a message for the user, or null when the template can be saved. */
export function validateTemplateDraft(draft: TaskTemplateDraft): string | null {
  return validateTaskName(draft.name);
}

/** Template order, then name, then ID, so the list never jumps about. */
export function compareTemplates(a: TaskTemplate, b: TaskTemplate): number {
  return a.order - b.order || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

/** The Task library's main list: live, not archived. */
export function activeTemplates(templates: readonly TaskTemplate[]): TaskTemplate[] {
  return templates.filter((t) => isLive(t) && !t.archived).sort(compareTemplates);
}

/** The archived view: live templates that have been archived. */
export function archivedTemplates(templates: readonly TaskTemplate[]): TaskTemplate[] {
  return templates.filter((t) => isLive(t) && t.archived).sort(compareTemplates);
}

/** The next free position at the end of the list. Counts archived templates too, so a restore never clashes. */
export function nextTemplateOrder(templates: readonly TaskTemplate[]): number {
  const orders = templates.filter(isLive).map((t) => t.order);
  return orders.length === 0 ? 1 : Math.max(...orders) + 1;
}

const uniqueIds = (ids: readonly string[]) => [...new Set(ids)];

/** A new template, placed at the end of the list. Not archived. */
export function createTaskTemplate(draft: TaskTemplateDraft, existing: readonly TaskTemplate[], ctx: RuleContext): TaskTemplate {
  return {
    id: ctx.newId(),
    createdAt: ctx.now,
    updatedAt: ctx.now,
    deletedAt: null,
    name: draft.name.trim(),
    tagIds: uniqueIds(draft.tagIds),
    order: nextTemplateOrder(existing),
    archived: false,
  };
}

/**
 * Applies an edit. Returns the same object when nothing changed, so callers can
 * skip the write. Editing never changes tasks already on trips (as with rule 2).
 */
export function updateTaskTemplate(template: TaskTemplate, draft: TaskTemplateDraft, now: string): TaskTemplate {
  const name = draft.name.trim();
  const tagIds = uniqueIds(draft.tagIds);
  const sameTags = tagIds.length === template.tagIds.length && tagIds.every((t) => template.tagIds.includes(t));
  if (name === template.name && sameTags) return template;
  return { ...template, name, tagIds, updatedAt: now };
}

/**
 * An archived template is never auto-filled onto a new trip (rule 1) and is not
 * offered by Add task, but its tasks stay on existing trips. It is not deleted,
 * so it can be restored.
 */
export function archiveTemplate(template: TaskTemplate, now: string): TaskTemplate {
  return template.archived ? template : { ...template, archived: true, updatedAt: now };
}

/** Restoring brings the template back with every setting as it was. */
export function restoreTemplate(template: TaskTemplate, now: string): TaskTemplate {
  return template.archived ? { ...template, archived: false, updatedAt: now } : template;
}
