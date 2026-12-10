// Rule 19 (SPEC.md): restoring removed lines and tasks. The pure rule functions:
// which removed lines and tasks are offered, what a restored record looks like,
// and what the Add to trip screen and the Add task sheet show. The database side
// is in src/trips/restoreStore.test.ts.
//
// Item, tag and category names are the ones the project owner asked for in
// examples (see src/test/packingFixture.ts): Passport, Power bank, Swim shorts,
// Ski goggles, the Ski and Beach tags and the Peptides and injection kit category.
import { describe, expect, it } from 'vitest';
import type { Occasion, TaskTemplate, TripItem, TripTask } from '../db/types';
import { NOW, testContext } from '../test/fixture';
import { packingRecords } from '../test/packingFixture';
import { addToTripView, removedLines, restoreRemovedLines } from './addToTrip';
import { tripItemFromMaster } from './autofill';
import { addTaskView, removedOneOffTasks, restoreOneOffTasks } from './tripTasks';

const { categories, masterItems } = packingRecords();
const master = (id: string) => masterItems.find((m) => m.id === id)!;

/** Times in order: at(1) is earlier than at(2), and so on. */
const at = (n: number) => `2027-03-0${n}T10:00:00.000Z`;
const RESTORED = '2027-03-09T08:00:00.000Z';

// ---- Lines ----

const generic = (masterId: string, extra: Partial<TripItem> = {}): TripItem => ({
  ...tripItemFromMaster(master(masterId), 'trip-1', testContext()),
  id: `line-${masterId}`,
  ...extra,
});
/** A one-off line: no master item, no occasion. Always touched, as it was added by hand. */
const oneOff = (id: string, name: string, extra: Partial<TripItem> = {}): TripItem => ({
  ...generic('item-power-bank'),
  id,
  name,
  masterItemId: null,
  touched: true,
  ...extra,
});
const occasionItem = (id: string, occasionId: string, masterId: string, description: string, extra: Partial<TripItem> = {}): TripItem => ({
  ...generic(masterId),
  id,
  occasionId,
  occasionDescription: description,
  touched: true,
  ...extra,
});
/** As Remove sets it (rule 5). */
const removedAt = (item: TripItem, time: string): TripItem => ({ ...item, deletedAt: time, removedByUser: true, updatedAt: time });

const occasion = (id: string, name: string, extra: Partial<Occasion> = {}): Occasion => ({
  id,
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
  tripId: 'trip-1',
  name,
  date: '2027-03-03',
  time: null,
  note: '',
  ...extra,
});
const wedding = occasion('occ-wedding', 'Wedding');
const ids = (lines: { line: TripItem }[]) => lines.map((l) => l.line.id).sort();

describe('rule 19: which removed lines Add to trip offers besides masterfile lines', () => {
  it('offers a one-off line and an occasion item the user removed', () => {
    const goggles = removedAt(oneOff('one-off-goggles', 'Ski goggles'), at(2));
    const shorts = removedAt(occasionItem('occ-shorts', wedding.id, 'item-swim-shorts', 'Navy'), at(3));
    const offered = removedLines([goggles, shorts], [wedding]);
    expect(offered.map((o) => [o.line.id, o.kind, o.occasion?.id ?? null])).toEqual([
      ['one-off-goggles', 'one-off', null],
      ['occ-shorts', 'occasion', 'occ-wedding'],
    ]);
  });

  it('offers nothing that is still on the trip, nothing the user did not remove, and no generic line', () => {
    const live = oneOff('live', 'Ski goggles');
    // deletedAt set but not by the user: the sort of record rule 4 or a deleted trip leaves behind.
    const notByUser = { ...oneOff('not-by-user', 'Ski goggles'), deletedAt: at(2), removedByUser: false };
    const genericRemoved = removedAt(generic('item-passport'), at(2));
    expect(removedLines([live, notByUser, genericRemoved], [wedding])).toEqual([]);
  });

  it('never offers an occasion item that was deleted along with its occasion', () => {
    // Rule 16 sets deletedAt on the occasion and its items, and not removedByUser.
    const deletedWith = { ...occasionItem('occ-shorts', wedding.id, 'item-swim-shorts', 'Navy'), deletedAt: at(4), updatedAt: at(4) };
    const deletedWedding = { ...wedding, deletedAt: at(4), updatedAt: at(4) };
    expect(removedLines([deletedWith], [deletedWedding])).toEqual([]);
    // Even if its occasion were still live, it was not removed by the user.
    expect(removedLines([deletedWith], [wedding])).toEqual([]);
  });

  it('stops offering an occasion item the user removed once its occasion has been deleted', () => {
    const shorts = removedAt(occasionItem('occ-shorts', wedding.id, 'item-swim-shorts', 'Navy'), at(2));
    expect(ids(removedLines([shorts], [wedding]))).toEqual(['occ-shorts']);
    expect(removedLines([shorts], [{ ...wedding, deletedAt: at(4) }])).toEqual([]);
    expect(removedLines([shorts], [])).toEqual([]); // no such occasion at all
  });

  it('does not match an occasion item to an occasion of another trip', () => {
    const shorts = removedAt(occasionItem('occ-shorts', wedding.id, 'item-swim-shorts', 'Navy'), at(2));
    expect(removedLines([shorts], [{ ...wedding, tripId: 'trip-2' }])).toEqual([]);
  });
});

describe('rule 19: restoring a removed line', () => {
  const goggles = removedAt(oneOff('one-off-goggles', 'Ski goggles', { quantity: 3, note: 'Mirror lens', bagId: 'bag-1', toBuy: true, packed: true }), at(2));
  const shorts = removedAt(occasionItem('occ-shorts', wedding.id, 'item-swim-shorts', 'Navy', { quantity: 2, note: 'Linen', packed: true }), at(3));
  const input = (lineIds: string[], extra: object = {}) => ({
    tripId: 'trip-1',
    lineIds,
    tripItems: [goggles, shorts],
    occasions: [wedding],
    ctx: testContext(RESTORED),
    ...extra,
  });

  it('brings a one-off line back as the same record: flags and tick cleared, everything else kept, touched', () => {
    const [back] = restoreRemovedLines(input(['one-off-goggles']));
    expect(back).toEqual({ ...goggles, deletedAt: null, removedByUser: false, packed: false, touched: true, updatedAt: RESTORED });
    expect(back).toMatchObject({ id: 'one-off-goggles', createdAt: goggles.createdAt, quantity: 3, note: 'Mirror lens', bagId: 'bag-1', toBuy: true });
  });

  it('brings an occasion item back as the same record, keeping its occasion and description', () => {
    const [back] = restoreRemovedLines(input(['occ-shorts']));
    expect(back).toEqual({ ...shorts, deletedAt: null, removedByUser: false, packed: false, touched: true, updatedAt: RESTORED });
    expect(back).toMatchObject({ occasionId: 'occ-wedding', occasionDescription: 'Navy', quantity: 2, note: 'Linen' });
  });

  it('marks a restored line touched even if it was not touched when removed (it is added by hand, rule 3)', () => {
    const untouched = removedAt(oneOff('quiet', 'Ski goggles', { touched: false }), at(2));
    const [back] = restoreRemovedLines(input(['quiet'], { tripItems: [untouched] }));
    expect(back.touched).toBe(true);
  });

  it('restores several at once, and skips an id listed twice', () => {
    expect(restoreRemovedLines(input(['one-off-goggles', 'occ-shorts', 'one-off-goggles'])).map((l) => l.id)).toEqual(['one-off-goggles', 'occ-shorts']);
  });

  it('skips anything that is not on offer: unknown, already live, or an occasion that has gone', () => {
    expect(restoreRemovedLines(input(['nope']))).toEqual([]);
    expect(restoreRemovedLines(input(['one-off-goggles'], { tripItems: [{ ...goggles, deletedAt: null, removedByUser: false }] }))).toEqual([]);
    expect(restoreRemovedLines(input(['occ-shorts'], { occasions: [{ ...wedding, deletedAt: at(5) }] }))).toEqual([]);
  });

  it('never restores a line from another trip', () => {
    expect(restoreRemovedLines(input(['one-off-goggles'], { tripId: 'trip-2' }))).toEqual([]);
  });
});

describe('the Add to trip view: the Removed earlier list', () => {
  const powerBankRemoved = removedAt(generic('item-power-bank'), at(1));
  const shortsRemoved = removedAt(occasionItem('occ-shorts', wedding.id, 'item-swim-shorts', 'Navy'), at(3));
  const gogglesRemoved = removedAt(oneOff('one-off-goggles', 'Ski goggles'), at(2));
  const everything = [powerBankRemoved, gogglesRemoved, shortsRemoved];
  const view = (query = '', lines: TripItem[] = everything, occasions: Occasion[] = [wedding]) =>
    addToTripView(categories, masterItems, lines, occasions, query);

  it('lists masterfile lines, one-off lines and occasion items together, latest removed first', () => {
    expect(view().removed.map((e) => [e.kind, e.id])).toEqual([
      ['occasion', 'occ-shorts'],
      ['one-off', 'one-off-goggles'],
      ['master', 'item-power-bank'],
    ]);
    expect(view().removedTotal).toBe(3);
  });

  it('breaks a tie on the time removed by name', () => {
    const together = [removedAt(oneOff('b', 'Swim shorts'), at(2)), removedAt(oneOff('a', 'Passport'), at(2))];
    expect(view('', together).removed.map((e) => e.name)).toEqual(['Passport', 'Swim shorts']);
  });

  it('lists a masterfile line removed earlier once: in Removed earlier, not again in its category', () => {
    const { removed, groups } = view();
    expect(removed.filter((e) => e.id === 'item-power-bank')).toHaveLength(1);
    const inGroups = groups.flatMap((g) => g.items.map((i) => i.master.id));
    expect(inGroups).not.toContain('item-power-bank');
    // Everything else is still offered by category, and nothing there is marked removed.
    expect(inGroups.sort()).toEqual(['item-passport', 'item-ski-goggles', 'item-swim-shorts']);
    expect(groups.every((g) => g.items.every((i) => !i.removedEarlier))).toBe(true);
  });

  it('keeps a master item that has only an occasion item in its category, since no generic line was removed', () => {
    const { groups } = view('', [shortsRemoved]);
    expect(groups.flatMap((g) => g.items.map((i) => i.master.id))).toContain('item-swim-shorts');
  });

  it('searches the name, an occasion item’s description and its occasion’s name', () => {
    expect(view('goggles').removed.map((e) => e.id)).toEqual(['one-off-goggles']);
    expect(view('navy').removed.map((e) => e.id)).toEqual(['occ-shorts']); // description
    expect(view('wedding').removed.map((e) => e.id)).toEqual(['occ-shorts']); // occasion name
    expect(view('power').removed.map((e) => e.id)).toEqual(['item-power-bank']);
  });

  it('counts every removed line in removedTotal even when the search narrows the list', () => {
    const narrowed = view('goggles');
    expect(narrowed.removed).toHaveLength(1);
    expect(narrowed.removedTotal).toBe(3);
    const none = view('zzz');
    expect(none.removed).toEqual([]);
    expect(none.removedTotal).toBe(3);
  });

  it('is empty when nothing has been removed', () => {
    const { removed, removedTotal, groups } = view('', []);
    expect(removed).toEqual([]);
    expect(removedTotal).toBe(0);
    expect(groups.flatMap((g) => g.items)).toHaveLength(4);
  });

  it('leaves out an occasion item whose occasion has been deleted', () => {
    expect(view('', [shortsRemoved], [{ ...wedding, deletedAt: at(5) }]).removed).toEqual([]);
  });
});

// ---- Tasks ----

const template = (id: string, name: string, order: number, extra: Partial<TaskTemplate> = {}): TaskTemplate => ({
  id,
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
  name,
  tagIds: [],
  order,
  archived: false,
  ...extra,
});
const library = [template('task-print', 'Print the tickets', 1), template('task-plants', 'Water the plants', 2), template('task-old', 'Retired task', 3, { archived: true })];

const task = (id: string, name: string, extra: Partial<TripTask> = {}): TripTask => ({
  id,
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
  tripId: 'trip-1',
  templateId: null,
  name,
  done: false,
  order: 1,
  touched: true,
  removedByUser: false,
  addedByHand: true,
  ...extra,
});
const taskRemoved = (t: TripTask, time: string): TripTask => ({ ...t, deletedAt: time, removedByUser: true, updatedAt: time });

describe('rule 19: removed one-off tasks', () => {
  const lost = taskRemoved(task('one-off', 'Book the taxi', { done: true, order: 7 }), at(2));

  it('are offered when the user removed them, and only then', () => {
    const live = task('live', 'Book the taxi');
    const notByUser = { ...task('x', 'Book the taxi'), deletedAt: at(2) };
    const fromTemplate = taskRemoved(task('t', 'Print the tickets', { templateId: 'task-print' }), at(2));
    expect(removedOneOffTasks([lost, live, notByUser, fromTemplate]).map((t) => t.id)).toEqual(['one-off']);
  });

  it('come back as the same task: flags and tick cleared, name and order kept, touched and added by hand', () => {
    const [back] = restoreOneOffTasks({ tripId: 'trip-1', taskIds: ['one-off'], tripTasks: [lost], ctx: testContext(RESTORED) });
    expect(back).toEqual({ ...lost, deletedAt: null, removedByUser: false, done: false, touched: true, addedByHand: true, updatedAt: RESTORED });
    expect(back).toMatchObject({ id: 'one-off', name: 'Book the taxi', order: 7 });
  });

  it('are marked added by hand even if the record says they were not', () => {
    const odd = taskRemoved(task('odd', 'Book the taxi', { addedByHand: false, touched: false }), at(2));
    const [back] = restoreOneOffTasks({ tripId: 'trip-1', taskIds: ['odd'], tripTasks: [odd], ctx: testContext(RESTORED) });
    expect(back).toMatchObject({ addedByHand: true, touched: true });
  });

  it('skip anything not on offer, an id listed twice, and another trip’s task', () => {
    const run = (taskIds: string[], tripId = 'trip-1', tripTasks = [lost]) =>
      restoreOneOffTasks({ tripId, taskIds, tripTasks, ctx: testContext(RESTORED) });
    expect(run(['nope'])).toEqual([]);
    expect(run(['one-off', 'one-off'])).toHaveLength(1);
    expect(run(['one-off'], 'trip-2')).toEqual([]);
    expect(run(['one-off'], 'trip-1', [{ ...lost, deletedAt: null }])).toEqual([]);
  });
});

describe('the Add task view: the Removed earlier list', () => {
  const printRemoved = taskRemoved(task('t-print', 'Print the tickets', { templateId: 'task-print', addedByHand: false, touched: false }), at(2));
  const taxiRemoved = taskRemoved(task('one-off', 'Book the taxi'), at(3));

  it('lists removed library tasks and removed one-off tasks together, latest first', () => {
    const { removed } = addTaskView(library, [printRemoved, taxiRemoved]);
    expect(removed.map((e) => [e.kind, e.id, e.name])).toEqual([
      ['one-off', 'one-off', 'Book the taxi'],
      ['template', 'task-print', 'Print the tickets'],
    ]);
    expect(removed[1].template?.id).toBe('task-print');
    expect(removed[0].template).toBeNull();
  });

  it('keeps a library task removed earlier out of From the library, and offers the rest of the library', () => {
    const { fromLibrary } = addTaskView(library, [printRemoved]);
    expect(fromLibrary.map((t) => t.id)).toEqual(['task-plants']); // not the archived one, not the removed one
  });

  it('does not offer a removed library task whose template has been archived', () => {
    const archived = library.map((t) => (t.id === 'task-print' ? { ...t, archived: true } : t));
    expect(addTaskView(archived, [printRemoved]).removed).toEqual([]);
  });

  it('is empty when nothing has been removed', () => {
    const { removed, fromLibrary } = addTaskView(library, []);
    expect(removed).toEqual([]);
    expect(fromLibrary.map((t) => t.id)).toEqual(['task-print', 'task-plants']);
  });
});
