import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { replaceAllData } from '../backup/importBackup';
import { BaggageControlDB } from '../db/db';
import type { Trip, TripTask } from '../db/types';
import { isLive, type RuleContext } from '../rules/context';
import { packedCount } from '../rules/progress';
import { addableTemplates, sortTasks, taskCount } from '../rules/tripTasks';
import { fixtureRecords, LATER, NOW } from '../test/fixture';
import { draftFromTrip, emptyTripDraft, type TripDraft } from './draft';
import { setItemPacked } from './itemStore';
import { createTrip, duplicateTripInDb, editTrip } from './store';
import {
  addTasksToTrip,
  addTaskTemplate,
  archiveTaskTemplate,
  removeTaskFromTrip,
  renameTask,
  restoreTaskTemplate,
  saveTaskTemplate,
  setTaskDone,
} from './taskStore';

let n = 0;
let db: BaggageControlDB;
async function freshDb() {
  db = new BaggageControlDB(`task-store-test-${++n}`);
  await replaceAllData(db, fixtureRecords());
  return db;
}
afterEach(async () => {
  await db?.delete();
});

/** Predictable, unique ids across a whole test: <prefix>-1, <prefix>-2, ... */
function ids(prefix: string, now: string = NOW): RuleContext {
  let i = 0;
  return { now, newId: () => `${prefix}-${++i}` };
}
let ctxMade = 0;
const fresh = (now: string = LATER) => ids(`c${++ctxMade}`, now);

const names = (records: readonly { name: string }[]) => records.map((r) => r.name).sort();
const tasksOf = (tripId: string) => db.tripTasks.where('tripId').equals(tripId).toArray();
const liveTasksOf = async (tripId: string) => (await tasksOf(tripId)).filter(isLive);
const liveItemsOf = async (tripId: string) => (await db.tripItems.where('tripId').equals(tripId).toArray()).filter(isLive);
const taskNamed = async (tripId: string, name: string) => (await tasksOf(tripId)).find((t) => t.name === name)!;

const baseDraft = (overrides: Partial<TripDraft> = {}): TripDraft => ({ ...emptyTripDraft('2027-03-01'), name: 'Test trip', ...overrides });
let tripsMade = 0;
async function tripWith(overrides: Partial<TripDraft> = {}): Promise<Trip> {
  return (await createTrip(db, baseDraft(overrides), ids(`trip${++tripsMade}`))).trip;
}
/** Edit trip with the form as it would be after changing the given fields. */
async function editWith(trip: Trip, overrides: Partial<TripDraft>) {
  const current = (await db.trips.get(trip.id))!;
  return editTrip(db, trip.id, { ...draftFromTrip(current), ...overrides }, fresh());
}

describe('Task library: add, edit, archive and restore, in the database', () => {
  it('adds a template with a name and system and activity tags, at the end of the list', async () => {
    const db = await freshDb();
    const added = await addTaskTemplate(db, { name: '  Book airport parking ', tagIds: ['tag-flying', 'tag-ski'] }, ids('lib'));
    expect(await db.taskTemplates.get(added.id)).toMatchObject({
      name: 'Book airport parking',
      tagIds: ['tag-flying', 'tag-ski'],
      order: 6, // after the fixture's five, the archived one included
      archived: false,
      deletedAt: null,
    });
  });

  it('refuses a blank or over-long name and writes nothing', async () => {
    const db = await freshDb();
    await expect(addTaskTemplate(db, { name: '   ', tagIds: [] }, ids('lib'))).rejects.toThrow('Give the task a name.');
    await expect(addTaskTemplate(db, { name: 'x'.repeat(61), tagIds: [] }, ids('lib'))).rejects.toThrow(/60 characters/);
    expect(await db.taskTemplates.count()).toBe(5);
  });

  it('edits the name and tags, and leaves order, archived and the other templates alone', async () => {
    const db = await freshDb();
    const before = await db.taskTemplates.toArray();
    const saved = await saveTaskTemplate(db, 'task-wax-skis', { name: 'Wax the skis and boards', tagIds: ['tag-ski', 'tag-beach'] }, LATER);
    expect(saved).toMatchObject({ name: 'Wax the skis and boards', tagIds: ['tag-ski', 'tag-beach'], order: 4, archived: false, updatedAt: LATER });
    const after = await db.taskTemplates.toArray();
    expect(after.filter((t) => t.id !== 'task-wax-skis')).toEqual(before.filter((t) => t.id !== 'task-wax-skis'));
  });

  it('saving with nothing changed does not rewrite the template', async () => {
    const db = await freshDb();
    const saved = await saveTaskTemplate(db, 'task-check-in', { name: 'Check in online', tagIds: ['tag-flying'] }, LATER);
    expect(saved.updatedAt).toBe(NOW);
    expect((await db.taskTemplates.get('task-check-in'))!.updatedAt).toBe(NOW);
  });

  it('refuses to save an invalid edit, or an edit to a template that is gone', async () => {
    const db = await freshDb();
    await expect(saveTaskTemplate(db, 'task-wax-skis', { name: '', tagIds: [] }, LATER)).rejects.toThrow('Give the task a name.');
    expect((await db.taskTemplates.get('task-wax-skis'))!.name).toBe('Wax the skis');
    await expect(saveTaskTemplate(db, 'task-nope', { name: 'X', tagIds: [] }, LATER)).rejects.toThrow('no longer in the library');
  });

  it('archives without deleting, and restores with every setting as it was', async () => {
    const db = await freshDb();
    const original = (await db.taskTemplates.get('task-wax-skis'))!;
    const archived = await archiveTaskTemplate(db, 'task-wax-skis', LATER);
    expect(archived).toMatchObject({ archived: true, deletedAt: null });
    expect(await db.taskTemplates.get('task-wax-skis')).toMatchObject({ archived: true, deletedAt: null, tagIds: ['tag-ski'], order: 4 });

    await restoreTaskTemplate(db, 'task-wax-skis', LATER);
    expect(await db.taskTemplates.get('task-wax-skis')).toEqual({ ...original, updatedAt: LATER });
  });

  it('an archived template is never auto-filled onto a new trip, and a restored one is again', async () => {
    const db = await freshDb();
    await archiveTaskTemplate(db, 'task-wax-skis', LATER);
    const first = await tripWith({ activeTagIds: ['tag-ski'] });
    expect(names(await liveTasksOf(first.id))).toEqual(['Water the plants']);

    await restoreTaskTemplate(db, 'task-wax-skis', LATER);
    const second = await tripWith({ activeTagIds: ['tag-ski'] });
    expect(names(await liveTasksOf(second.id))).toEqual(['Water the plants', 'Wax the skis']);
  });

  it('archiving leaves the template’s tasks on existing trips, as they were', async () => {
    const db = await freshDb();
    const trip = await tripWith({ activeTagIds: ['tag-ski'] });
    const before = await tasksOf(trip.id);
    await archiveTaskTemplate(db, 'task-wax-skis', LATER);
    expect(await tasksOf(trip.id)).toEqual(before);
    expect(names(await liveTasksOf(trip.id))).toContain('Wax the skis');
  });

  it('archiving does not change tasks on trips, and neither does editing the template', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    await saveTaskTemplate(db, 'task-check-in', { name: 'Check in on the airline app', tagIds: ['tag-flying'] }, LATER);
    expect(names(await liveTasksOf(trip.id))).toContain('Check in online');
    expect(names(await liveTasksOf(trip.id))).not.toContain('Check in on the airline app');
  });

  it('a template added in the library is on the next flying trip, and not on one that is not flying', async () => {
    const db = await freshDb();
    await addTaskTemplate(db, { name: 'Book airport parking', tagIds: ['tag-flying'] }, ids('lib'));
    const flying = await tripWith({ flying: true });
    const notFlying = await tripWith({});
    expect(names(await liveTasksOf(flying.id))).toContain('Book airport parking');
    expect(names(await liveTasksOf(notFlying.id))).not.toContain('Book airport parking');
  });

  it('refuses to archive or restore a template that is gone', async () => {
    const db = await freshDb();
    await expect(archiveTaskTemplate(db, 'task-nope', LATER)).rejects.toThrow('no longer in the library');
    await expect(restoreTaskTemplate(db, 'task-nope', LATER)).rejects.toThrow('no longer in the library');
  });
});

describe('auto-fill and rule 4 for tasks, in the database, with both system tags', () => {
  it('New trip: Flying alone, Crossing borders alone, both, and neither', async () => {
    await freshDb();
    expect(names(await liveTasksOf((await tripWith({})).id))).toEqual(['Water the plants']);
    expect(names(await liveTasksOf((await tripWith({ flying: true })).id))).toEqual(['Check in online', 'Water the plants']);
    expect(names(await liveTasksOf((await tripWith({ crossingBorders: true })).id))).toEqual(['Check travel insurance', 'Water the plants']);
    expect(names(await liveTasksOf((await tripWith({ flying: true, crossingBorders: true })).id))).toEqual([
      'Check in online',
      'Check travel insurance',
      'Water the plants',
    ]);
  });

  it('Edit trip: turning Crossing borders on adds its task, and reports it', async () => {
    await freshDb();
    const trip = await tripWith({});
    const { counts } = await editWith(trip, { crossingBorders: true });
    expect(counts).toMatchObject({ addedTasks: 1, removedTasks: 0 });
    expect(names(await liveTasksOf(trip.id))).toEqual(['Check travel insurance', 'Water the plants']);
  });

  it('Edit trip: turning Flying off removes the untouched Flying task, and turning it on again brings it back as a fresh task', async () => {
    await freshDb();
    const trip = await tripWith({ flying: true, crossingBorders: true });
    expect((await editWith(trip, { flying: false })).counts).toMatchObject({ addedTasks: 0, removedTasks: 1 });
    expect(names(await liveTasksOf(trip.id))).toEqual(['Check travel insurance', 'Water the plants']);
    const removed = await taskNamed(trip.id, 'Check in online');
    expect(removed).toMatchObject({ removedByUser: false });
    expect(removed.deletedAt).not.toBeNull();

    expect((await editWith(trip, { flying: true })).counts).toMatchObject({ addedTasks: 1, removedTasks: 0 });
    expect(names(await liveTasksOf(trip.id))).toEqual(['Check in online', 'Check travel insurance', 'Water the plants']);
  });

  it('Edit trip: turning Crossing borders off removes its untouched task and leaves the Flying one', async () => {
    await freshDb();
    const trip = await tripWith({ flying: true, crossingBorders: true });
    await editWith(trip, { crossingBorders: false });
    expect(names(await liveTasksOf(trip.id))).toEqual(['Check in online', 'Water the plants']);
  });

  it('Edit trip: a ticked or renamed task survives its switch being turned off, an untouched one does not', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true, crossingBorders: true });
    await setTaskDone(db, (await taskNamed(trip.id, 'Check in online')).id, true, LATER);
    // Renaming marks the Crossing borders task touched too.
    await renameTask(db, (await taskNamed(trip.id, 'Check travel insurance')).id, 'Ring the insurer', LATER);

    const { counts } = await editWith(trip, { flying: false, crossingBorders: false });
    expect(counts).toMatchObject({ addedTasks: 0, removedTasks: 0 });
    expect(names(await liveTasksOf(trip.id))).toEqual(['Check in online', 'Ring the insurer', 'Water the plants']);
  });

  it('Edit trip: untouched ski tasks go when Ski is turned off, but not for a trip that never had Ski', async () => {
    await freshDb();
    const trip = await tripWith({ activeTagIds: ['tag-ski'] });
    expect((await editWith(trip, { activeTagIds: [] })).counts.removedTasks).toBe(1);
    expect(names(await liveTasksOf(trip.id))).toEqual(['Water the plants']);
  });
});

describe('Trip tasks: ticking and renaming', () => {
  it('ticking marks the task done and touched, and unticking leaves it touched', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    const task = await taskNamed(trip.id, 'Check in online');
    expect(task).toMatchObject({ done: false, touched: false });

    await setTaskDone(db, task.id, true, LATER);
    expect(await db.tripTasks.get(task.id)).toMatchObject({ done: true, touched: true, updatedAt: LATER });
    await setTaskDone(db, task.id, false, LATER);
    expect(await db.tripTasks.get(task.id)).toMatchObject({ done: false, touched: true });
  });

  it('ticking one task changes no other task', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    const other = await taskNamed(trip.id, 'Water the plants');
    await setTaskDone(db, (await taskNamed(trip.id, 'Check in online')).id, true, LATER);
    expect(await db.tripTasks.get(other.id)).toEqual(other);
  });

  it('renaming trims the name and marks the task touched', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    const task = await taskNamed(trip.id, 'Check in online');
    const renamed = await renameTask(db, task.id, '  Check in on the app ', LATER);
    expect(renamed).toMatchObject({ name: 'Check in on the app', touched: true, done: false, templateId: 'task-check-in', updatedAt: LATER });
    expect(await db.tripTasks.get(task.id)).toEqual(renamed);
  });

  it('renaming to the same name changes nothing and does not touch the task', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    const task = await taskNamed(trip.id, 'Check in online');
    await renameTask(db, task.id, ' Check in online ', LATER);
    expect(await db.tripTasks.get(task.id)).toEqual(task);
  });

  it('refuses a blank or over-long name and leaves the task as it was', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    const task = await taskNamed(trip.id, 'Check in online');
    await expect(renameTask(db, task.id, '  ', LATER)).rejects.toThrow('Give the task a name.');
    await expect(renameTask(db, task.id, 'x'.repeat(61), LATER)).rejects.toThrow(/60 characters/);
    expect(await db.tripTasks.get(task.id)).toEqual(task);
  });

  it('refuses to tick, rename or remove a task that is no longer on the trip', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    const task = await taskNamed(trip.id, 'Check in online');
    await removeTaskFromTrip(db, task.id, LATER);
    await expect(setTaskDone(db, task.id, true, LATER)).rejects.toThrow('no longer on the trip');
    await expect(renameTask(db, task.id, 'X', LATER)).rejects.toThrow('no longer on the trip');
    await expect(removeTaskFromTrip(db, task.id, LATER)).rejects.toThrow('no longer on the trip');
  });
});

describe('Trip tasks: removing and re-adding', () => {
  it('removing sets deletedAt and removedByUser, and the task leaves the list', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    const task = await taskNamed(trip.id, 'Check in online');
    await removeTaskFromTrip(db, task.id, LATER);
    expect(await db.tripTasks.get(task.id)).toMatchObject({ deletedAt: LATER, removedByUser: true, updatedAt: LATER });
    expect(sortTasks(await tasksOf(trip.id)).map((t) => t.name)).toEqual(['Water the plants']);
  });

  it('Add task then offers the removed template, marked as removed earlier', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    await removeTaskFromTrip(db, (await taskNamed(trip.id, 'Check in online')).id, LATER);
    const offered = addableTemplates(await db.taskTemplates.toArray(), await tasksOf(trip.id));
    expect(offered.map((a) => [a.template.name, a.removedEarlier])).toEqual([
      ['Check in online', true],
      ['Check travel insurance', false],
      ['Wax the skis', false],
    ]);
  });

  it('re-adding clears deletedAt, removedByUser and done, as the same task, touched', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    const task = await taskNamed(trip.id, 'Check in online');
    await setTaskDone(db, task.id, true, LATER);
    await removeTaskFromTrip(db, task.id, LATER);

    const counts = await addTasksToTrip(db, trip.id, { templateIds: ['task-check-in'] }, fresh());
    expect(counts).toEqual({ added: 0, revived: 1, oneOffs: 0 });
    expect(await db.tripTasks.get(task.id)).toMatchObject({
      deletedAt: null,
      removedByUser: false,
      done: false,
      touched: true,
      name: 'Check in online',
      templateId: 'task-check-in',
    });
    expect(await tasksOf(trip.id)).toHaveLength(2); // no second copy
  });

  it('a re-added task survives its switch being turned off', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    await removeTaskFromTrip(db, (await taskNamed(trip.id, 'Check in online')).id, LATER);
    await addTasksToTrip(db, trip.id, { templateIds: ['task-check-in'] }, fresh());
    await editWith(trip, { flying: false });
    expect(names(await liveTasksOf(trip.id))).toEqual(['Check in online', 'Water the plants']);
  });

  it('a task the user removed stays removed when its switch is turned off and on', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    await removeTaskFromTrip(db, (await taskNamed(trip.id, 'Check in online')).id, LATER);
    await editWith(trip, { flying: false });
    const { counts } = await editWith(trip, { flying: true });
    expect(counts.addedTasks).toBe(0);
    expect(names(await liveTasksOf(trip.id))).toEqual(['Water the plants']);
  });

  it('a task that rule 4 removed is offered again by Add task, and comes back touched', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    await editWith(trip, { flying: false });
    const offered = addableTemplates(await db.taskTemplates.toArray(), await tasksOf(trip.id));
    expect(offered.find((a) => a.template.id === 'task-check-in')?.removedEarlier).toBe(true);

    await addTasksToTrip(db, trip.id, { templateIds: ['task-check-in'] }, fresh());
    expect(await taskNamed(trip.id, 'Check in online')).toMatchObject({ deletedAt: null, touched: true });
  });
});

describe('Trip tasks: added by hand start touched (rule 18)', () => {
  it('a library task, added to a trip that does not have its tag, is new and touched', async () => {
    const db = await freshDb();
    const trip = await tripWith({});
    const counts = await addTasksToTrip(db, trip.id, { templateIds: ['task-wax-skis'] }, fresh());
    expect(counts).toEqual({ added: 1, revived: 0, oneOffs: 0 });
    expect(await taskNamed(trip.id, 'Wax the skis')).toMatchObject({
      templateId: 'task-wax-skis',
      done: false,
      touched: true,
      removedByUser: false,
      deletedAt: null,
      order: 4,
    });
  });

  it('survives its switch being turned on and then off, where an auto-filled one does not', async () => {
    const db = await freshDb();
    const trip = await tripWith({});
    await addTasksToTrip(db, trip.id, { templateIds: ['task-check-in'] }, fresh());
    expect((await editWith(trip, { flying: true })).counts.addedTasks).toBe(0); // already on the trip
    expect((await editWith(trip, { flying: false })).counts.removedTasks).toBe(0);
    expect(names(await liveTasksOf(trip.id))).toContain('Check in online');

    const auto = await tripWith({ flying: true });
    expect((await editWith(auto, { flying: false })).counts.removedTasks).toBe(1);
  });

  it('a one-off is touched, has no template, trims its name and goes at the end', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true }); // orders 1 and 2
    const counts = await addTasksToTrip(db, trip.id, { templateIds: [], oneOffs: ['  Print the tickets '] }, fresh());
    expect(counts).toEqual({ added: 0, revived: 0, oneOffs: 1 });
    expect(await taskNamed(trip.id, 'Print the tickets')).toMatchObject({
      templateId: null,
      done: false,
      touched: true,
      removedByUser: false,
      deletedAt: null,
      order: 3,
    });
    expect(sortTasks(await tasksOf(trip.id)).map((t) => t.name)).toEqual(['Water the plants', 'Check in online', 'Print the tickets']);
  });

  it('several one-offs in one go each go after the last, in the order given', async () => {
    const db = await freshDb();
    const trip = await tripWith({});
    await addTasksToTrip(db, trip.id, { templateIds: ['task-wax-skis'], oneOffs: ['First', 'Second'] }, fresh());
    expect(sortTasks(await tasksOf(trip.id)).map((t) => [t.name, t.order])).toEqual([
      ['Water the plants', 1],
      ['Wax the skis', 4],
      ['First', 5],
      ['Second', 6],
    ]);
  });

  it('a one-off is never removed by switching tags or switches', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true, crossingBorders: true, activeTagIds: ['tag-ski'] });
    await addTasksToTrip(db, trip.id, { templateIds: [], oneOffs: ['Print the tickets'] }, fresh());
    await editWith(trip, { flying: false, crossingBorders: false, activeTagIds: [] });
    expect(names(await liveTasksOf(trip.id))).toContain('Print the tickets');
  });

  it('refuses a blank one-off, and then writes nothing at all, library tasks included', async () => {
    const db = await freshDb();
    const trip = await tripWith({});
    await expect(addTasksToTrip(db, trip.id, { templateIds: ['task-wax-skis'], oneOffs: ['   '] }, fresh())).rejects.toThrow('Give the task a name.');
    await expect(addTasksToTrip(db, trip.id, { templateIds: [], oneOffs: ['x'.repeat(61)] }, fresh())).rejects.toThrow(/60 characters/);
    expect(names(await tasksOf(trip.id))).toEqual(['Water the plants']);
  });

  it('skips archived, deleted and unknown templates, and ones already on the trip', async () => {
    const db = await freshDb();
    const trip = await tripWith({});
    const counts = await addTasksToTrip(
      db,
      trip.id,
      { templateIds: ['task-old', 'task-nope', 'task-water-plants', 'task-check-in'] },
      fresh(),
    );
    expect(counts).toEqual({ added: 1, revived: 0, oneOffs: 0 });
    expect(names(await liveTasksOf(trip.id))).toEqual(['Check in online', 'Water the plants']);
  });

  it('refuses a trip that is gone', async () => {
    const db = await freshDb();
    await expect(addTasksToTrip(db, 'trip-nope', { templateIds: ['task-check-in'] }, fresh())).rejects.toThrow('This trip no longer exists.');
    expect(await db.tripTasks.count()).toBe(0);
  });
});

describe('Trip tasks and the packing progress (rule 9)', () => {
  it('the packed count never moves when tasks are ticked, added, renamed or removed', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true, crossingBorders: true });
    const lines = await liveItemsOf(trip.id);
    await setItemPacked(db, lines[0].id, true, LATER);
    await setItemPacked(db, lines[1].id, true, LATER);
    const before = packedCount(await liveItemsOf(trip.id));
    expect(before).toEqual({ packed: 2, total: lines.length });

    for (const task of await liveTasksOf(trip.id)) await setTaskDone(db, task.id, true, LATER);
    await addTasksToTrip(db, trip.id, { templateIds: ['task-wax-skis'], oneOffs: ['Print the tickets'] }, fresh());
    await renameTask(db, (await taskNamed(trip.id, 'Print the tickets')).id, 'Print the boarding passes', LATER);
    await removeTaskFromTrip(db, (await taskNamed(trip.id, 'Water the plants')).id, LATER);

    expect(packedCount(await liveItemsOf(trip.id))).toEqual(before);
    // Tasks have a count of their own. Three came with the trip, all ticked, then two were added and
    // the ticked "Water the plants" was removed: Check in online and Check travel insurance are done,
    // Wax the skis and the one-off are not.
    expect(taskCount(await liveTasksOf(trip.id))).toEqual({ done: 2, total: 4 });
  });

  it('tasks are never written into the trip’s item lines', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    const itemsBefore = await liveItemsOf(trip.id);
    await addTasksToTrip(db, trip.id, { templateIds: ['task-wax-skis'], oneOffs: ['Print the tickets'] }, fresh());
    expect(await liveItemsOf(trip.id)).toEqual(itemsBefore);
  });
});

describe('Duplicate, with tasks', () => {
  it('copies the live tasks, one-offs included, undone, and leaves removed ones behind', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    await addTasksToTrip(db, trip.id, { templateIds: ['task-wax-skis'], oneOffs: ['Print the tickets'] }, fresh());
    await setTaskDone(db, (await taskNamed(trip.id, 'Check in online')).id, true, LATER);
    await removeTaskFromTrip(db, (await taskNamed(trip.id, 'Water the plants')).id, LATER);

    const copy = await duplicateTripInDb(db, trip.id, { name: 'Copy', startDate: '2027-06-01', endDate: '2027-06-08' }, fresh());
    const tasks = await tasksOf(copy.id);
    expect(names(tasks)).toEqual(['Check in online', 'Print the tickets', 'Wax the skis']);
    expect(tasks.every((t) => !t.done && !t.removedByUser && t.deletedAt === null && t.tripId === copy.id)).toBe(true);
    expect(tasks.find((t) => t.name === 'Print the tickets')!.templateId).toBeNull();
    // Rule 8: the two added by hand stay touched; the auto-filled one, ticked in the source, is reset.
    expect(tasks.map((t) => [t.name, t.addedByHand, t.touched]).sort()).toEqual([
      ['Check in online', false, false],
      ['Print the tickets', true, true],
      ['Wax the skis', true, true],
    ]);
    // The original is untouched.
    expect(names(await liveTasksOf(trip.id))).toEqual(['Check in online', 'Print the tickets', 'Wax the skis']);
  });

  it('rule 8: on the copy, a Flying task added by hand survives Flying being turned off, and an auto-filled one does not', async () => {
    const db = await freshDb();
    // A flying trip starts with the Flying task Check in online, from auto-fill.
    const trip = await tripWith({ flying: true });
    // A Flying task made after the trip, so it is not on it, then added by hand.
    const powerBank = await addTaskTemplate(db, { name: 'Pack the power bank', tagIds: ['tag-flying'] }, fresh());
    await addTasksToTrip(db, trip.id, { templateIds: [powerBank.id] }, fresh());

    const copy = await duplicateTripInDb(db, trip.id, { name: 'Copy', startDate: '2027-06-01', endDate: '2027-06-08' }, fresh());
    expect((await tasksOf(copy.id)).map((t) => [t.name, t.addedByHand, t.touched]).sort()).toEqual([
      ['Check in online', false, false],
      ['Pack the power bank', true, true],
      ['Water the plants', false, false],
    ]);

    const { counts } = await editWith(copy, { flying: false });
    expect(counts.removedTasks).toBe(1);
    expect(names(await liveTasksOf(copy.id))).toEqual(['Pack the power bank', 'Water the plants']);
  });

  it('rule 8: a Flying task removed and added back by hand is protected on the copy too', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    const checkIn = await taskNamed(trip.id, 'Check in online');
    await removeTaskFromTrip(db, checkIn.id, LATER);
    await addTasksToTrip(db, trip.id, { templateIds: ['task-check-in'] }, fresh());
    expect(await db.tripTasks.get(checkIn.id)).toMatchObject({ deletedAt: null, addedByHand: true });

    const copy = await duplicateTripInDb(db, trip.id, { name: 'Copy', startDate: '2027-06-01', endDate: '2027-06-08' }, fresh());
    expect((await editWith(copy, { flying: false })).counts.removedTasks).toBe(0);
    expect(names(await liveTasksOf(copy.id))).toEqual(['Check in online', 'Water the plants']);
  });

  it('a duplicated trip can have its tasks ticked and removed on its own', async () => {
    const db = await freshDb();
    const trip = await tripWith({ flying: true });
    const copy = await duplicateTripInDb(db, trip.id, { name: 'Copy', startDate: '2027-06-01', endDate: '2027-06-08' }, fresh());
    const copyTask = (await tasksOf(copy.id)).find((t) => t.name === 'Check in online') as TripTask;
    await setTaskDone(db, copyTask.id, true, LATER);
    expect((await taskNamed(trip.id, 'Check in online')).done).toBe(false);
  });
});
