import Dexie, { type EntityTable } from 'dexie';
import type {
  AllRecords,
  Bag,
  Category,
  MasterItem,
  Occasion,
  Tag,
  TaskTemplate,
  Trip,
  TripItem,
  TripTask,
} from './types';
import { LIST_NAMES } from './types';

export const DB_NAME = 'baggage-control';

export class BaggageControlDB extends Dexie {
  categories!: EntityTable<Category, 'id'>;
  tags!: EntityTable<Tag, 'id'>;
  masterItems!: EntityTable<MasterItem, 'id'>;
  taskTemplates!: EntityTable<TaskTemplate, 'id'>;
  trips!: EntityTable<Trip, 'id'>;
  bags!: EntityTable<Bag, 'id'>;
  tripItems!: EntityTable<TripItem, 'id'>;
  occasions!: EntityTable<Occasion, 'id'>;
  tripTasks!: EntityTable<TripTask, 'id'>;

  constructor(name: string = DB_NAME) {
    super(name);
    // Only indexed fields are listed here; every other field is still stored.
    // `id` is the primary key. `*tagIds` is a multi-entry index for tag lookups.
    // Table names match the backup file's list names.
    this.version(1).stores({
      categories: 'id, order',
      tags: 'id, kind',
      masterItems: 'id, categoryId, *tagIds',
      taskTemplates: 'id, *tagIds',
      trips: 'id, startDate, endDate',
      bags: 'id, tripId',
      tripItems: 'id, tripId, masterItemId',
      occasions: 'id, tripId',
      tripTasks: 'id, tripId',
    });
    // Version 2 (phase 7): trip tasks gain `addedByHand`. No index changes. Tasks
    // stored before it have none, and SPEC.md treats a missing one as false.
    this.version(2)
      .stores({})
      .upgrade((tx) =>
        tx
          .table('tripTasks')
          .toCollection()
          .modify((task: Partial<TripTask>) => {
            if (task.addedByHand === undefined) task.addedByHand = false;
          }),
      );
    // Version 3 (Friend-ready): categories gain `archived` (rule 20). No index
    // changes. Categories stored before it have none, which means not archived.
    this.version(3)
      .stores({})
      .upgrade((tx) =>
        tx
          .table('categories')
          .toCollection()
          .modify((category: Partial<Category>) => {
            if (category.archived === undefined) category.archived = false;
          }),
      );
  }

  /** The Dexie table for each backup list name. */
  tableFor<K extends keyof AllRecords>(name: K) {
    return this.table<AllRecords[K][number], string>(name);
  }

  /** True when no table holds any record at all. */
  async isEmpty(): Promise<boolean> {
    const counts = await Promise.all(LIST_NAMES.map((name) => this.tableFor(name).count()));
    return counts.every((count) => count === 0);
  }
}

export const db = new BaggageControlDB();
