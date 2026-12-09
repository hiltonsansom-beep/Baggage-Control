import { describe, expect, it } from 'vitest';
import type { TaskTemplate } from '../db/types';
import { fixtureRecords, LATER, NOW, testContext } from '../test/fixture';
import {
  activeTemplates,
  archivedTemplates,
  archiveTemplate,
  createTaskTemplate,
  draftFromTemplate,
  emptyTemplateDraft,
  MAX_TASK_NAME_LENGTH,
  nextTemplateOrder,
  restoreTemplate,
  updateTaskTemplate,
  validateTaskName,
  validateTemplateDraft,
} from './taskTemplates';

// The fixture library: Water the plants (1), Check in online (2, Flying), Check travel
// insurance (3, Crossing borders), Wax the skis (4, Ski), Retired task (5, archived).
const { taskTemplates } = fixtureRecords();
const template = (id: string) => taskTemplates.find((t) => t.id === id)!;
const names = (list: readonly { name: string }[]) => list.map((t) => t.name);

describe('Task library: the form', () => {
  it('needs a name, up to 60 characters', () => {
    expect(validateTemplateDraft({ name: '', tagIds: [] })).toBe('Give the task a name.');
    expect(validateTemplateDraft({ name: '   ', tagIds: [] })).toBe('Give the task a name.');
    expect(validateTemplateDraft({ name: 'x'.repeat(MAX_TASK_NAME_LENGTH + 1), tagIds: [] })).toMatch(/60 characters/);
    expect(validateTemplateDraft({ name: 'x'.repeat(MAX_TASK_NAME_LENGTH), tagIds: [] })).toBeNull();
    expect(validateTaskName('  Book airport parking  ')).toBeNull();
  });

  it('starts empty, and a draft copies a template’s name and tags without sharing the array', () => {
    expect(emptyTemplateDraft()).toEqual({ name: '', tagIds: [] });
    const source = template('task-check-in');
    const draft = draftFromTemplate(source);
    expect(draft).toEqual({ name: 'Check in online', tagIds: ['tag-flying'] });
    draft.tagIds.push('tag-ski');
    expect(source.tagIds).toEqual(['tag-flying']);
  });
});

describe('Task library: adding', () => {
  it('adds a template with a trimmed name and its tags, live and not archived', () => {
    const added = createTaskTemplate({ name: '  Book airport parking ', tagIds: ['tag-flying'] }, taskTemplates, testContext());
    expect(added).toMatchObject({
      id: 'new-1',
      name: 'Book airport parking',
      tagIds: ['tag-flying'],
      archived: false,
      deletedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it('can be tagged with a system tag and an activity tag together, each once', () => {
    const added = createTaskTemplate(
      { name: 'Pack the skis', tagIds: ['tag-flying', 'tag-ski', 'tag-flying'] },
      taskTemplates,
      testContext(),
    );
    expect(added.tagIds).toEqual(['tag-flying', 'tag-ski']);
  });

  it('goes at the end of the list, after archived templates too, so a restore never clashes', () => {
    expect(nextTemplateOrder(taskTemplates)).toBe(6);
    expect(createTaskTemplate({ name: 'New', tagIds: [] }, taskTemplates, testContext()).order).toBe(6);
    expect(nextTemplateOrder([])).toBe(1);
  });

  it('ignores deleted templates when finding the end of the list', () => {
    const withDeleted: TaskTemplate[] = [...taskTemplates, { ...template('task-wax-skis'), id: 'gone', order: 99, deletedAt: NOW }];
    expect(nextTemplateOrder(withDeleted)).toBe(6);
  });

  it('an untagged template is allowed: it suits every trip', () => {
    expect(createTaskTemplate({ name: 'Lock the windows', tagIds: [] }, taskTemplates, testContext()).tagIds).toEqual([]);
  });
});

describe('Task library: editing', () => {
  it('changes the name and tags and stamps updatedAt, leaving order and archived alone', () => {
    const edited = updateTaskTemplate(template('task-wax-skis'), { name: ' Wax the skis and boards ', tagIds: ['tag-ski', 'tag-beach'] }, LATER);
    expect(edited).toMatchObject({
      id: 'task-wax-skis',
      name: 'Wax the skis and boards',
      tagIds: ['tag-ski', 'tag-beach'],
      order: 4,
      archived: false,
      updatedAt: LATER,
    });
  });

  it('returns the same object, so no write is needed, when nothing changed', () => {
    const original = template('task-check-in');
    expect(updateTaskTemplate(original, { name: 'Check in online', tagIds: ['tag-flying'] }, LATER)).toBe(original);
    expect(updateTaskTemplate(original, { name: '  Check in online  ', tagIds: ['tag-flying', 'tag-flying'] }, LATER)).toBe(original);
  });

  it('treats the same tags in another order as unchanged', () => {
    const two: TaskTemplate = { ...template('task-wax-skis'), tagIds: ['tag-ski', 'tag-beach'] };
    expect(updateTaskTemplate(two, { name: two.name, tagIds: ['tag-beach', 'tag-ski'] }, LATER)).toBe(two);
  });

  it('does not change the record it was given', () => {
    const original = template('task-wax-skis');
    updateTaskTemplate(original, { name: 'Changed', tagIds: [] }, LATER);
    expect(original.name).toBe('Wax the skis');
    expect(original.tagIds).toEqual(['tag-ski']);
  });
});

describe('Task library: archive and restore', () => {
  it('archiving sets archived and never deletedAt', () => {
    const archived = archiveTemplate(template('task-wax-skis'), LATER);
    expect(archived).toMatchObject({ archived: true, deletedAt: null, updatedAt: LATER });
  });

  it('restoring clears archived and leaves every other field as it was', () => {
    const archived = archiveTemplate(template('task-wax-skis'), LATER);
    const restored = restoreTemplate(archived, LATER);
    expect(restored).toEqual({ ...template('task-wax-skis'), updatedAt: LATER });
  });

  it('archiving an archived template, or restoring an active one, changes nothing', () => {
    const retired = template('task-old');
    expect(archiveTemplate(retired, LATER)).toBe(retired);
    const active = template('task-check-in');
    expect(restoreTemplate(active, LATER)).toBe(active);
  });

  it('an archived template keeps its tags', () => {
    expect(archiveTemplate(template('task-check-in'), LATER).tagIds).toEqual(['tag-flying']);
  });

  it('moves between the main list and the archived view', () => {
    expect(names(activeTemplates(taskTemplates))).toEqual(['Water the plants', 'Check in online', 'Check travel insurance', 'Wax the skis']);
    expect(names(archivedTemplates(taskTemplates))).toEqual(['Retired task']);

    const after = taskTemplates.map((t) => (t.id === 'task-wax-skis' ? archiveTemplate(t, LATER) : t));
    expect(names(activeTemplates(after))).toEqual(['Water the plants', 'Check in online', 'Check travel insurance']);
    expect(names(archivedTemplates(after))).toEqual(['Wax the skis', 'Retired task']);

    const restored = after.map((t) => (t.id === 'task-old' ? restoreTemplate(t, LATER) : t));
    expect(names(activeTemplates(restored))).toEqual(['Water the plants', 'Check in online', 'Check travel insurance', 'Retired task']);
    expect(names(archivedTemplates(restored))).toEqual(['Wax the skis']);
  });
});

describe('Task library: the lists', () => {
  it('lists in order, then name, then ID, and leaves out deleted templates', () => {
    const list: TaskTemplate[] = [
      { ...template('task-check-in'), id: 'b', name: 'Beta', order: 2 },
      { ...template('task-check-in'), id: 'a', name: 'Alpha', order: 2 },
      { ...template('task-check-in'), id: 'first', name: 'Zulu', order: 1 },
      { ...template('task-check-in'), id: 'gone', name: 'Deleted', order: 1, deletedAt: NOW },
    ];
    expect(names(activeTemplates(list))).toEqual(['Zulu', 'Alpha', 'Beta']);
    expect(names(archivedTemplates(list.map((t) => ({ ...t, archived: true }))))).toEqual(['Zulu', 'Alpha', 'Beta']);
  });

  it('a new template appears last', () => {
    const added = createTaskTemplate({ name: 'Book airport parking', tagIds: ['tag-flying'] }, taskTemplates, testContext());
    const list = activeTemplates([...taskTemplates, added]);
    expect(names(list).at(-1)).toBe('Book airport parking');
  });
});
