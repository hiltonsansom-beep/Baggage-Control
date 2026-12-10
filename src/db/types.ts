// Record types from the Records table in SPEC.md.
//
// Conventions (SPEC.md, Records):
// - `id` is a permanent string: UUIDs for records made in the app, readable
//   strings such as `item-wool-socks` for imported ones.
// - `createdAt` and `updatedAt` are ISO 8601 date-time strings.
// - `deletedAt` is an ISO 8601 date-time string, or null when not deleted.
// - Dates without a time (trip and occasion dates) are `YYYY-MM-DD` strings.
// - Optional references (`masterItemId`, `bagId`, `occasionId`, `templateId`)
//   are null when empty.

export interface SyncFields {
  id: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Category extends SyncFields {
  name: string;
  order: number;
  /** Hidden from every category chooser, but kept by trip lines and archived items (rule 20). */
  archived: boolean;
}

export type TagKind = 'activity' | 'system';

export interface Tag extends SyncFields {
  name: string;
  kind: TagKind;
  archived: boolean;
}

export interface MasterItem extends SyncFields {
  name: string;
  categoryId: string;
  order: number;
  tagIds: string[];
  defaultOn: boolean;
  packLast: boolean;
  keepInCabin: boolean;
  archived: boolean;
}

export interface TaskTemplate extends SyncFields {
  name: string;
  tagIds: string[];
  order: number;
  archived: boolean;
}

export interface Trip extends SyncFields {
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  flying: boolean;
  crossingBorders: boolean;
  /** The activity tags chosen for this trip. System tags come from the switches. */
  activeTagIds: string[];
}

export type BagKind = 'cabin' | 'hold' | 'other';

export interface Bag extends SyncFields {
  tripId: string;
  name: string;
  kind: BagKind;
  isOnMe: boolean;
  order: number;
}

export interface TripItem extends SyncFields {
  tripId: string;
  /** null for one-off items. */
  masterItemId: string | null;
  name: string;
  categoryId: string;
  quantity: number;
  /** null when unassigned. */
  bagId: string | null;
  packed: boolean;
  toBuy: boolean;
  note: string;
  packLast: boolean;
  keepInCabin: boolean;
  /** null unless this is an occasion item. */
  occasionId: string | null;
  occasionDescription: string;
  touched: boolean;
  removedByUser: boolean;
}

export interface Occasion extends SyncFields {
  tripId: string;
  name: string;
  date: string;
  /** `HH:MM`, or null when no time is set. */
  time: string | null;
  note: string;
}

export interface TripTask extends SyncFields {
  tripId: string;
  /** null for one-off tasks. */
  templateId: string | null;
  name: string;
  done: boolean;
  order: number;
  touched: boolean;
  removedByUser: boolean;
  /**
   * True for a task added through Add task, from the library or as a one-off,
   * and false otherwise (SPEC.md, Records). Duplicate keeps it, and a copied
   * task with it set stays touched (rule 8).
   */
  addedByHand: boolean;
}

/** Every record list, keyed as in the backup file layout. */
export interface AllRecords {
  categories: Category[];
  tags: Tag[];
  masterItems: MasterItem[];
  taskTemplates: TaskTemplate[];
  trips: Trip[];
  bags: Bag[];
  tripItems: TripItem[];
  occasions: Occasion[];
  tripTasks: TripTask[];
}

export type ListName = keyof AllRecords;

/** The nine lists in the order SPEC.md gives them. */
export const LIST_NAMES: readonly ListName[] = [
  'categories',
  'tags',
  'masterItems',
  'taskTemplates',
  'trips',
  'bags',
  'tripItems',
  'occasions',
  'tripTasks',
];

/** System tag IDs (SPEC.md, System tags). */
export const TAG_FLYING = 'tag-flying';
export const TAG_BORDERS = 'tag-borders';
export const SYSTEM_TAG_IDS: readonly string[] = [TAG_FLYING, TAG_BORDERS];
