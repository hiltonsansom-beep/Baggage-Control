import { describe, expect, it } from 'vitest';
import type { TaskTemplate, Trip, TripItem, TripTask } from '../db/types';
import { fixtureRecords, LATER, makeTrip, NOW, testContext } from '../test/fixture';
import { autoFillTaskTemplates, autoFillTrip, tripTaskFromTemplate } from './autofill';
import { isLive } from './context';
import { tripActiveTagIds } from './tags';
import { archiveTemplate } from './taskTemplates';
import { updateTripTask } from './touched';
import { applyTripChange } from './tripChanges';
import { addableTemplates, addTemplatesToTrip, compareTasks, nextTaskOrder, oneOffTask, removeTask, sortTasks, taskCount } from './tripTasks';

// The fixture library: Water the plants (1, no tags), Check in online (2, Flying), Check travel
// insurance (3, Crossing borders), Wax the skis (4, Ski), Retired task (5, archived).
const { masterItems, taskTemplates } = fixtureRecords();
const names = (records: readonly { name: string }[]) => records.map((r) => r.name).sort();

const task = (overrides: Partial<TripTask> = {}): TripTask => ({
  id: 'task-row-1',
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
  tripId: 'trip-1',
  templateId: 'task-wax-skis',
  name: 'Wax the skis',
  done: false,
  order: 4,
  touched: false,
  removedByUser: false,
  addedByHand: false,
  ...overrides,
});

/** A trip created with auto-fill, as New trip does it. */
function createdTrip(overrides: Partial<Trip>) {
  const trip = makeTrip(overrides);
  const { tripItems, tripTasks } = autoFillTrip(trip, masterItems, taskTemplates, testContext());
  return { trip, tripItems, tripTasks };
}

function change(start: { trip: Trip; tripItems: TripItem[]; tripTasks: TripTask[] }, after: Partial<Trip>) {
  return applyTripChange({
    before: start.trip,
    after: { ...start.trip, ...after },
    masterItems,
    taskTemplates,
    tripItems: start.tripItems,
    tripTasks: start.tripTasks,
    ctx: testContext(LATER),
  });
}

describe('rule 1: auto-fill of tasks on a new trip, with both system tags', () => {
  const tasksFor = (overrides: Partial<Trip>) => names(autoFillTrip(makeTrip(overrides), masterItems, taskTemplates, testContext()).tripTasks);

  it('a trip with no switches or tags gets only the untagged task', () => {
    expect(tasksFor({})).toEqual(['Water the plants']);
  });

  it('Flying brings the Flying task and not the Crossing borders one', () => {
    expect(tasksFor({ flying: true })).toEqual(['Check in online', 'Water the plants']);
  });

  it('Crossing borders brings the Crossing borders task and not the Flying one', () => {
    expect(tasksFor({ crossingBorders: true })).toEqual(['Check travel insurance', 'Water the plants']);
  });

  it('both switches bring both tasks', () => {
    expect(tasksFor({ flying: true, crossingBorders: true })).toEqual(['Check in online', 'Check travel insurance', 'Water the plants']);
  });

  it('an activity tag brings its task alongside the system-tag ones', () => {
    expect(tasksFor({ flying: true, crossingBorders: true, activeTagIds: ['tag-ski'] })).toEqual([
      'Check in online',
      'Check travel insurance',
      'Water the plants',
      'Wax the skis',
    ]);
  });

  it('a task tagged with a system tag and an activity tag joins on either, once', () => {
    const both: TaskTemplate = { ...taskTemplates[0], id: 'task-both', name: 'Both', tagIds: ['tag-flying', 'tag-ski'] };
    const templates = [both];
    expect(autoFillTaskTemplates(templates, tripActiveTagIds(makeTrip({ flying: true })))).toHaveLength(1);
    expect(autoFillTaskTemplates(templates, tripActiveTagIds(makeTrip({ activeTagIds: ['tag-ski'] })))).toHaveLength(1);
    expect(autoFillTaskTemplates(templates, tripActiveTagIds(makeTrip({ flying: true, activeTagIds: ['tag-ski'] })))).toHaveLength(1);
    expect(autoFillTaskTemplates(templates, tripActiveTagIds(makeTrip({ crossingBorders: true })))).toHaveLength(0);
  });

  it('never fills an archived or deleted template', () => {
    expect(tasksFor({ flying: true, crossingBorders: true, activeTagIds: ['tag-ski'] })).not.toContain('Retired task');
    const archivedNow = taskTemplates.map((t) => (t.id === 'task-check-in' ? archiveTemplate(t, LATER) : t));
    const deleted = archivedNow.map((t) => (t.id === 'task-wax-skis' ? { ...t, deletedAt: LATER } : t));
    const trip = makeTrip({ flying: true, activeTagIds: ['tag-ski'] });
    expect(names(autoFillTrip(trip, masterItems, deleted, testContext()).tripTasks)).toEqual(['Water the plants']);
  });

  it('new tasks start undone, untouched and not removed, each with the template’s name and order', () => {
    const { tripTasks } = autoFillTrip(makeTrip({ flying: true }), masterItems, taskTemplates, testContext());
    expect(tripTasks.every((t) => !t.done && !t.touched && !t.removedByUser && t.deletedAt === null)).toBe(true);
    expect(tripTasks.map((t) => [t.name, t.order, t.templateId])).toEqual([
      ['Water the plants', 1, 'task-water-plants'],
      ['Check in online', 2, 'task-check-in'],
    ]);
  });
});

describe('rule 4: turning the switches on and off, for tasks', () => {
  it('turning Flying on adds its task and turning Crossing borders on adds its own', () => {
    expect(names(change(createdTrip({}), { flying: true }).addedTasks)).toEqual(['Check in online']);
    expect(names(change(createdTrip({}), { crossingBorders: true }).addedTasks)).toEqual(['Check travel insurance']);
    expect(names(change(createdTrip({}), { flying: true, crossingBorders: true }).addedTasks)).toEqual([
      'Check in online',
      'Check travel insurance',
    ]);
  });

  it('turning Flying off removes the untouched Flying task and leaves the Crossing borders one', () => {
    const result = change(createdTrip({ flying: true, crossingBorders: true }), { flying: false });
    expect(names(result.removedTasks)).toEqual(['Check in online']);
    expect(result.addedTasks).toEqual([]);
  });

  it('turning Crossing borders off removes the untouched Crossing borders task and leaves the Flying one', () => {
    const result = change(createdTrip({ flying: true, crossingBorders: true }), { crossingBorders: false });
    expect(names(result.removedTasks)).toEqual(['Check travel insurance']);
  });

  it('removed tasks are returned with deletedAt set but not removedByUser, so a later switch-on brings them back', () => {
    const start = createdTrip({ flying: true });
    const off = change(start, { flying: false });
    expect(off.removedTasks.every((t) => t.deletedAt === LATER && !t.removedByUser)).toBe(true);
    const tasks = start.tripTasks.map((t) => off.removedTasks.find((r) => r.id === t.id) ?? t);
    const back = applyTripChange({
      before: off.trip,
      after: { ...off.trip, flying: true },
      masterItems,
      taskTemplates,
      tripItems: start.tripItems,
      tripTasks: tasks,
      ctx: testContext(LATER),
    });
    expect(names(back.addedTasks)).toEqual(['Check in online']);
  });

  it('a task the user removed is not brought back by turning its switch off and on', () => {
    const start = createdTrip({ flying: true });
    const removed = start.tripTasks.map((t) => (t.templateId === 'task-check-in' ? removeTask(t, NOW) : t));
    const off = applyTripChange({
      before: start.trip,
      after: { ...start.trip, flying: false },
      masterItems,
      taskTemplates,
      tripItems: start.tripItems,
      tripTasks: removed,
      ctx: testContext(LATER),
    });
    const on = applyTripChange({
      before: off.trip,
      after: { ...off.trip, flying: true },
      masterItems,
      taskTemplates,
      tripItems: start.tripItems,
      tripTasks: removed,
      ctx: testContext(LATER),
    });
    expect(on.addedTasks).toEqual([]);
  });

  it('never removes a one-off task, even one that is untouched, and never touches the untagged task', () => {
    const start = createdTrip({ flying: true });
    // Forced untouched, so only the missing template can be what protects it.
    const oneOff = { ...oneOffTask('trip-1', 'Print the tickets', start.tripTasks, testContext()), touched: false };
    start.tripTasks.push(oneOff);
    const result = change(start, { flying: false });
    expect(names(result.removedTasks)).toEqual(['Check in online']);
    expect(result.addedTasks).toEqual([]);
  });
});

describe('rule 3: ticking and renaming touch a task', () => {
  const fresh = () => tripTaskFromTemplate(taskTemplates.find((t) => t.id === 'task-check-in')!, 'trip-1', testContext());

  it('ticking marks it done and touched', () => {
    const ticked = updateTripTask(fresh(), { done: true }, LATER);
    expect(ticked).toMatchObject({ done: true, touched: true, updatedAt: LATER });
  });

  it('unticking never clears touched', () => {
    const unticked = updateTripTask(updateTripTask(fresh(), { done: true }, LATER), { done: false }, LATER);
    expect(unticked).toMatchObject({ done: false, touched: true });
  });

  it('renaming marks it touched', () => {
    const renamed = updateTripTask(fresh(), { name: 'Check in on the app' }, LATER);
    expect(renamed).toMatchObject({ name: 'Check in on the app', touched: true, done: false });
  });

  it('saving the same name again changes nothing and leaves it untouched', () => {
    const before = fresh();
    expect(updateTripTask(before, { name: before.name }, LATER)).toBe(before);
    expect(before.touched).toBe(false);
  });
});

describe('rule 4: touched tasks survive a tag or switch being turned off', () => {
  it('a ticked task stays and an untouched one goes', () => {
    const start = createdTrip({ flying: true, crossingBorders: true });
    start.tripTasks = start.tripTasks.map((t) => (t.name === 'Check in online' ? updateTripTask(t, { done: true }, NOW) : t));
    const result = change(start, { flying: false, crossingBorders: false });
    expect(names(result.removedTasks)).toEqual(['Check travel insurance']);
  });

  it('a renamed task stays, even though it is not ticked', () => {
    const start = createdTrip({ crossingBorders: true });
    start.tripTasks = start.tripTasks.map((t) => (t.name === 'Check travel insurance' ? updateTripTask(t, { name: 'Ring the insurer' }, NOW) : t));
    expect(change(start, { crossingBorders: false }).removedTasks).toEqual([]);
  });

  it('a task that was ticked and then unticked still stays', () => {
    const start = createdTrip({ activeTagIds: ['tag-ski'] });
    start.tripTasks = start.tripTasks.map((t) =>
      t.name === 'Wax the skis' ? updateTripTask(updateTripTask(t, { done: true }, NOW), { done: false }, NOW) : t,
    );
    expect(change(start, { activeTagIds: [] }).removedTasks).toEqual([]);
  });

  it('a task added by hand from the library stays, even when its switch is later turned on and off', () => {
    const start = createdTrip({});
    // Flying is off, so the Flying task is on the trip only because it was added by hand.
    const { added } = addTemplatesToTrip({
      tripId: 'trip-1',
      templateIds: ['task-check-in'],
      templates: taskTemplates,
      tripTasks: start.tripTasks,
      ctx: testContext(),
    });
    start.tripTasks.push(...added);

    const on = change(start, { flying: true });
    expect(on.addedTasks).toEqual([]); // already on the trip, so no second copy
    const off = applyTripChange({
      before: on.trip,
      after: { ...on.trip, flying: false },
      masterItems,
      taskTemplates,
      tripItems: start.tripItems,
      tripTasks: start.tripTasks,
      ctx: testContext(LATER),
    });
    expect(off.removedTasks).toEqual([]);
  });

  it('whereas the same task added by auto-fill goes when its switch is turned off', () => {
    expect(names(change(createdTrip({ flying: true }), { flying: false }).removedTasks)).toEqual(['Check in online']);
  });
});

describe('rule 18: tasks added by hand start touched', () => {
  const ctx = () => testContext(LATER);

  it('a task added from the library is new, touched and not done', () => {
    const { added, revived } = addTemplatesToTrip({ tripId: 'trip-1', templateIds: ['task-wax-skis'], templates: taskTemplates, tripTasks: [], ctx: ctx() });
    expect(revived).toEqual([]);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      tripId: 'trip-1',
      templateId: 'task-wax-skis',
      name: 'Wax the skis',
      order: 4,
      done: false,
      touched: true,
      removedByUser: false,
      deletedAt: null,
      createdAt: LATER,
    });
  });

  it('a one-off task is touched, has no template and goes at the end', () => {
    const existing = [task({ id: 'a', order: 2 }), task({ id: 'b', order: 7 })];
    const made = oneOffTask('trip-1', '  Print the tickets ', existing, ctx());
    expect(made).toMatchObject({ templateId: null, name: 'Print the tickets', order: 8, done: false, touched: true, removedByUser: false, deletedAt: null });
  });

  it('a task added by auto-fill, in contrast, starts untouched', () => {
    expect(tripTaskFromTemplate(taskTemplates[1], 'trip-1', testContext()).touched).toBe(false);
  });

  it('a task added when a switch is turned on starts untouched', () => {
    expect(change(createdTrip({}), { flying: true }).addedTasks.every((t) => !t.touched)).toBe(true);
  });
});

describe('addedByHand: set by Add task and nothing else', () => {
  it('a task added from the library has addedByHand set', () => {
    const { added } = addTemplatesToTrip({ tripId: 'trip-1', templateIds: ['task-wax-skis'], templates: taskTemplates, tripTasks: [], ctx: testContext(LATER) });
    expect(added[0]).toMatchObject({ templateId: 'task-wax-skis', addedByHand: true, touched: true });
  });

  it('a one-off task has addedByHand set', () => {
    expect(oneOffTask('trip-1', 'Print the tickets', [], testContext(LATER))).toMatchObject({ templateId: null, addedByHand: true });
  });

  it('a task added back through Add task has addedByHand set, even one auto-fill first added', () => {
    const autoRemoved = task({ id: 'gone', deletedAt: NOW, removedByUser: false, addedByHand: false });
    const { revived } = addTemplatesToTrip({ tripId: 'trip-1', templateIds: ['task-wax-skis'], templates: taskTemplates, tripTasks: [autoRemoved], ctx: testContext(LATER) });
    expect(revived[0]).toMatchObject({ id: 'gone', deletedAt: null, addedByHand: true, touched: true });
  });

  it('tasks added by auto-fill on a new trip, or by rule 4 when a switch is turned on, do not have it', () => {
    expect(createdTrip({ flying: true }).tripTasks.every((t) => t.addedByHand === false)).toBe(true);
    const added = change(createdTrip({}), { flying: true, activeTagIds: ['tag-ski'] }).addedTasks;
    expect(added).toHaveLength(2);
    expect(added.every((t) => t.addedByHand === false)).toBe(true);
  });

  it('ticking or renaming a task never changes it', () => {
    const auto = tripTaskFromTemplate(taskTemplates[1], 'trip-1', testContext());
    expect(updateTripTask(auto, { done: true, name: 'Check in on the app' }, LATER)).toMatchObject({ touched: true, addedByHand: false });
    const byHand = oneOffTask('trip-1', 'Print the tickets', [], testContext());
    expect(updateTripTask(byHand, { done: true }, LATER)).toMatchObject({ addedByHand: true });
  });
});

describe('Add task: what is offered', () => {
  it('offers every active template when the trip has no tasks, in library order, none marked removed', () => {
    const offered = addableTemplates(taskTemplates, []);
    expect(offered.map((a) => a.template.name)).toEqual(['Water the plants', 'Check in online', 'Check travel insurance', 'Wax the skis']);
    expect(offered.every((a) => !a.removedEarlier)).toBe(true);
  });

  it('leaves out templates already on the trip, and archived or deleted ones', () => {
    const onTrip = [task({ id: 'a', templateId: 'task-water-plants', name: 'Water the plants' })];
    const templates = taskTemplates.map((t) => (t.id === 'task-wax-skis' ? { ...t, deletedAt: NOW } : t));
    expect(names(addableTemplates(templates, onTrip).map((a) => a.template))).toEqual(['Check in online', 'Check travel insurance']);
  });

  it('offers a template whose task was removed earlier, marked as removed', () => {
    const tasks = [task({ id: 'a', deletedAt: NOW, removedByUser: true })];
    const offered = addableTemplates(taskTemplates, tasks).find((a) => a.template.id === 'task-wax-skis');
    expect(offered?.removedEarlier).toBe(true);
  });

  it('also offers one removed by a switch being turned off, but not one that is back on the trip', () => {
    const gone = task({ id: 'a', deletedAt: NOW, removedByUser: false });
    expect(addableTemplates(taskTemplates, [gone]).find((a) => a.template.id === 'task-wax-skis')?.removedEarlier).toBe(true);
    const back = task({ id: 'b' });
    expect(addableTemplates(taskTemplates, [gone, back]).some((a) => a.template.id === 'task-wax-skis')).toBe(false);
  });

  it('does not count a one-off task as a template being on the trip', () => {
    const oneOff = task({ id: 'a', templateId: null, name: 'Wax the skis' });
    expect(addableTemplates(taskTemplates, [oneOff]).some((a) => a.template.id === 'task-wax-skis')).toBe(true);
  });

  it('stops offering a template once it is archived, but its task stays on the trip', () => {
    const onTrip = [task({ id: 'a' })];
    const archived = taskTemplates.map((t) => (t.id === 'task-check-in' ? archiveTemplate(t, LATER) : t));
    expect(addableTemplates(archived, onTrip).some((a) => a.template.id === 'task-check-in')).toBe(false);
    expect(onTrip.filter(isLive)).toHaveLength(1);
  });
});

describe('removing and re-adding a task', () => {
  it('removing sets deletedAt and removedByUser, and keeps everything else', () => {
    const removed = removeTask(task({ done: true, touched: true }), LATER);
    expect(removed).toMatchObject({ deletedAt: LATER, removedByUser: true, updatedAt: LATER, done: true, touched: true, name: 'Wax the skis' });
  });

  it('re-adding clears deletedAt, removedByUser and done, and keeps the name and order', () => {
    const removed = removeTask(task({ done: true, name: 'Wax the skis well', order: 9 }), NOW);
    const { added, revived } = addTemplatesToTrip({
      tripId: 'trip-1',
      templateIds: ['task-wax-skis'],
      templates: taskTemplates,
      tripTasks: [removed],
      ctx: testContext(LATER),
    });
    expect(added).toEqual([]);
    expect(revived).toHaveLength(1);
    expect(revived[0]).toMatchObject({
      id: 'task-row-1',
      deletedAt: null,
      removedByUser: false,
      done: false,
      touched: true,
      name: 'Wax the skis well',
      order: 9,
      updatedAt: LATER,
    });
  });

  it('a re-added task is not offered again, and rule 4 leaves it alone when its tag goes off', () => {
    const start = createdTrip({ activeTagIds: ['tag-ski'] });
    const wax = start.tripTasks.find((t) => t.name === 'Wax the skis')!;
    const removed = start.tripTasks.map((t) => (t.id === wax.id ? removeTask(t, NOW) : t));
    const { revived } = addTemplatesToTrip({ tripId: 'trip-1', templateIds: ['task-wax-skis'], templates: taskTemplates, tripTasks: removed, ctx: testContext(LATER) });
    const tasks = removed.map((t) => revived.find((r) => r.id === t.id) ?? t);
    expect(addableTemplates(taskTemplates, tasks).some((a) => a.template.id === 'task-wax-skis')).toBe(false);
    expect(change({ ...start, tripTasks: tasks }, { activeTagIds: [] }).removedTasks).toEqual([]);
  });

  it('brings back the most recently changed earlier task when there are several', () => {
    const older = task({ id: 'older', deletedAt: NOW, updatedAt: NOW });
    const newer = task({ id: 'newer', deletedAt: LATER, updatedAt: LATER });
    const { revived } = addTemplatesToTrip({ tripId: 'trip-1', templateIds: ['task-wax-skis'], templates: taskTemplates, tripTasks: [older, newer], ctx: testContext(LATER) });
    expect(revived.map((t) => t.id)).toEqual(['newer']);
  });

  it('skips a template that cannot be added: archived, deleted, unknown, already on the trip, or listed twice', () => {
    const live = task({ id: 'live', templateId: 'task-water-plants', name: 'Water the plants' });
    const { added, revived } = addTemplatesToTrip({
      tripId: 'trip-1',
      templateIds: ['task-old', 'task-nope', 'task-water-plants', 'task-check-in', 'task-check-in'],
      templates: taskTemplates,
      tripTasks: [live],
      ctx: testContext(LATER),
    });
    expect(revived).toEqual([]);
    expect(names(added)).toEqual(['Check in online']);
  });

  it('ignores tasks that belong to another trip', () => {
    const elsewhere = task({ id: 'elsewhere', tripId: 'trip-2', deletedAt: NOW });
    const { added, revived } = addTemplatesToTrip({ tripId: 'trip-1', templateIds: ['task-wax-skis'], templates: taskTemplates, tripTasks: [elsewhere], ctx: testContext(LATER) });
    expect(revived).toEqual([]);
    expect(added).toHaveLength(1);
    expect(added[0].tripId).toBe('trip-1');
  });
});

describe('the task list and count', () => {
  const tasks = [
    task({ id: 'c', name: 'Charlie', order: 2, done: true }),
    task({ id: 'a', name: 'Alpha', order: 2 }),
    task({ id: 'z', name: 'Zulu', order: 1 }),
    task({ id: 'gone', name: 'Deleted', order: 1, done: true, deletedAt: NOW }),
  ];

  it('lists live tasks in order, then name, and leaves out deleted ones', () => {
    expect(sortTasks(tasks).map((t) => t.name)).toEqual(['Zulu', 'Alpha', 'Charlie']);
    expect([...tasks].sort(compareTasks).map((t) => t.name)).toEqual(['Deleted', 'Zulu', 'Alpha', 'Charlie']);
  });

  it('counts done of total over live tasks only', () => {
    expect(taskCount(tasks)).toEqual({ done: 1, total: 3 });
    expect(taskCount([])).toEqual({ done: 0, total: 0 });
  });

  it('puts the next one-off at the end, counting removed tasks too, and starts at 1', () => {
    expect(nextTaskOrder('trip-1', tasks)).toBe(3);
    expect(nextTaskOrder('trip-1', [])).toBe(1);
    expect(nextTaskOrder('trip-2', tasks)).toBe(1);
  });
});
