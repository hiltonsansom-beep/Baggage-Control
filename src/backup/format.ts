// Reads and checks a backup file in the layout from SPEC.md, "Backup file
// layout". Pure: no database access, so it can be tested on its own.
import type { AllRecords, ListName } from '../db/types';
import { LIST_NAMES } from '../db/types';
import { isDateString } from '../rules/dates';

export const BACKUP_FORMAT = 'packing-app-backup';
export const BACKUP_VERSION = 1;

export type RecordCounts = Record<ListName, number>;

export type ParseResult =
  | { ok: true; records: AllRecords; counts: RecordCounts }
  | { ok: false; errors: string[] };

/** Stop listing problems after this many; one is usually enough to act on. */
const MAX_ERRORS = 8;

type FieldType =
  | 'string'
  | 'number'
  | 'boolean'
  | 'stringArray'
  | 'date'
  | 'nullableString'
  | { oneOf: readonly string[] };

interface FieldSpec {
  type: FieldType;
  /** Value used when the field is missing. Without one, a missing field is an error. */
  missing?: unknown;
}

// Field rules per list, from the Records table. Optional references (and an
// occasion's time) are null when empty; a missing or "" value is read as null.
const FIELDS: { [K in ListName]: Record<string, FieldSpec> } = {
  categories: {
    name: { type: 'string' },
    order: { type: 'number' },
    // Added in the Friend-ready phase. seed.json, the example list and older exports have none; it is read as false.
    archived: { type: 'boolean', missing: false },
  },
  tags: {
    name: { type: 'string' },
    kind: { type: { oneOf: ['activity', 'system'] } },
    archived: { type: 'boolean', missing: false },
  },
  masterItems: {
    name: { type: 'string' },
    categoryId: { type: 'string' },
    order: { type: 'number' },
    tagIds: { type: 'stringArray' },
    defaultOn: { type: 'boolean' },
    packLast: { type: 'boolean' },
    keepInCabin: { type: 'boolean' },
    archived: { type: 'boolean' },
  },
  taskTemplates: {
    name: { type: 'string' },
    tagIds: { type: 'stringArray' },
    order: { type: 'number' },
    archived: { type: 'boolean' },
  },
  trips: {
    name: { type: 'string' },
    destination: { type: 'string' },
    startDate: { type: 'date' },
    endDate: { type: 'date' },
    flying: { type: 'boolean' },
    crossingBorders: { type: 'boolean' },
    activeTagIds: { type: 'stringArray' },
  },
  bags: {
    tripId: { type: 'string' },
    name: { type: 'string' },
    kind: { type: { oneOf: ['cabin', 'hold', 'other'] } },
    isOnMe: { type: 'boolean' },
    order: { type: 'number' },
  },
  tripItems: {
    tripId: { type: 'string' },
    masterItemId: { type: 'nullableString', missing: null },
    name: { type: 'string' },
    categoryId: { type: 'string' },
    quantity: { type: 'number' },
    bagId: { type: 'nullableString', missing: null },
    packed: { type: 'boolean' },
    toBuy: { type: 'boolean' },
    note: { type: 'string' },
    packLast: { type: 'boolean' },
    keepInCabin: { type: 'boolean' },
    occasionId: { type: 'nullableString', missing: null },
    occasionDescription: { type: 'string' },
    touched: { type: 'boolean' },
    removedByUser: { type: 'boolean' },
  },
  occasions: {
    tripId: { type: 'string' },
    name: { type: 'string' },
    date: { type: 'date' },
    time: { type: 'nullableString', missing: null },
    note: { type: 'string' },
  },
  tripTasks: {
    tripId: { type: 'string' },
    templateId: { type: 'nullableString', missing: null },
    name: { type: 'string' },
    done: { type: 'boolean' },
    order: { type: 'number' },
    touched: { type: 'boolean' },
    removedByUser: { type: 'boolean' },
    // Added in phase 7. Files made before it have none; it is read as false.
    addedByHand: { type: 'boolean', missing: false },
  },
};

// References between records. Each must name an existing record in the target list.
const REFERENCES: { list: ListName; field: string; target: ListName; many?: boolean }[] = [
  { list: 'masterItems', field: 'categoryId', target: 'categories' },
  { list: 'masterItems', field: 'tagIds', target: 'tags', many: true },
  { list: 'taskTemplates', field: 'tagIds', target: 'tags', many: true },
  { list: 'trips', field: 'activeTagIds', target: 'tags', many: true },
  { list: 'bags', field: 'tripId', target: 'trips' },
  { list: 'tripItems', field: 'tripId', target: 'trips' },
  { list: 'tripItems', field: 'masterItemId', target: 'masterItems' },
  { list: 'tripItems', field: 'categoryId', target: 'categories' },
  { list: 'tripItems', field: 'bagId', target: 'bags' },
  { list: 'tripItems', field: 'occasionId', target: 'occasions' },
  { list: 'occasions', field: 'tripId', target: 'trips' },
  { list: 'tripTasks', field: 'tripId', target: 'trips' },
  { list: 'tripTasks', field: 'templateId', target: 'taskTemplates' },
];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkValue(value: unknown, type: FieldType): { ok: true; value: unknown } | { ok: false; expected: string } {
  if (typeof type === 'object') {
    return typeof value === 'string' && type.oneOf.includes(value)
      ? { ok: true, value }
      : { ok: false, expected: `one of ${type.oneOf.map((v) => `"${v}"`).join(', ')}` };
  }
  switch (type) {
    case 'string':
      return typeof value === 'string' ? { ok: true, value } : { ok: false, expected: 'text' };
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
        ? { ok: true, value }
        : { ok: false, expected: 'a number' };
    case 'boolean':
      return typeof value === 'boolean' ? { ok: true, value } : { ok: false, expected: 'true or false' };
    case 'stringArray':
      return Array.isArray(value) && value.every((v) => typeof v === 'string')
        ? { ok: true, value: [...value] }
        : { ok: false, expected: 'a list of IDs' };
    case 'date':
      return isDateString(value) ? { ok: true, value } : { ok: false, expected: 'a YYYY-MM-DD date' };
    case 'nullableString':
      if (value === null || value === '') return { ok: true, value: null };
      return typeof value === 'string' ? { ok: true, value } : { ok: false, expected: 'text or null' };
  }
}

/**
 * Parses backup file text. Checks the format and version, every record's
 * fields, unique IDs and references between records. Fills a missing
 * createdAt or updatedAt with `now`, and a missing deletedAt with null.
 * Fields not in the layout are dropped.
 */
export function parseBackup(text: string, now: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['This file is not valid JSON, so it cannot be a Baggage Control backup.'] };
  }
  if (!isPlainObject(data) || data.format !== BACKUP_FORMAT) {
    return {
      ok: false,
      errors: [`This is not a Baggage Control backup. Its "format" should be "${BACKUP_FORMAT}".`],
    };
  }
  if (data.version !== BACKUP_VERSION) {
    const newer = typeof data.version === 'number' && data.version > BACKUP_VERSION;
    return {
      ok: false,
      errors: [
        newer
          ? `This backup is version ${data.version}, made by a newer version of the app. This one reads version ${BACKUP_VERSION}.`
          : `This backup's "version" should be ${BACKUP_VERSION}.`,
      ],
    };
  }

  const errors: string[] = [];
  const add = (message: string) => {
    if (errors.length < MAX_ERRORS) errors.push(message);
  };

  const records = {} as Record<ListName, Record<string, unknown>[]>;
  for (const list of LIST_NAMES) {
    const raw = data[list];
    if (!Array.isArray(raw)) {
      add(`The list "${list}" is missing. Every backup has all nine lists, even empty ones.`);
      records[list] = [];
      continue;
    }
    const seen = new Set<string>();
    records[list] = raw.map((entry, index) => {
      const where = `${list} #${index + 1}`;
      if (!isPlainObject(entry)) {
        add(`${where} is not a record.`);
        return {};
      }
      const id = entry.id;
      const label = typeof id === 'string' && id !== '' ? `${list} "${id}"` : where;
      if (typeof id !== 'string' || id === '') {
        add(`${where} has no id.`);
      } else if (seen.has(id)) {
        add(`${label} appears more than once. IDs must be unique within a list.`);
      } else {
        seen.add(id);
      }

      const out: Record<string, unknown> = { id };
      for (const stamp of ['createdAt', 'updatedAt'] as const) {
        const value = entry[stamp];
        if (value === undefined) out[stamp] = now;
        else if (typeof value === 'string') out[stamp] = value;
        else add(`${label}: "${stamp}" should be a date-time.`);
      }
      const deletedAt = entry.deletedAt;
      if (deletedAt === undefined || deletedAt === null) out.deletedAt = null;
      else if (typeof deletedAt === 'string') out.deletedAt = deletedAt;
      else add(`${label}: "deletedAt" should be a date-time or null.`);

      for (const [field, spec] of Object.entries(FIELDS[list])) {
        const value = entry[field];
        if (value === undefined && 'missing' in spec) {
          out[field] = spec.missing;
          continue;
        }
        if (value === undefined) {
          add(`${label} is missing "${field}".`);
          continue;
        }
        const checked = checkValue(value, spec.type);
        if (checked.ok) out[field] = checked.value;
        else add(`${label}: "${field}" should be ${checked.expected}.`);
      }
      return out;
    });
  }

  if (errors.length === 0) {
    const idsByList = Object.fromEntries(
      LIST_NAMES.map((list) => [list, new Set(records[list].map((r) => r.id as string))]),
    ) as Record<ListName, Set<string>>;
    for (const ref of REFERENCES) {
      for (const record of records[ref.list]) {
        const value = record[ref.field];
        const ids = ref.many ? (value as string[]) : value === null ? [] : [value as string];
        for (const id of ids) {
          if (!idsByList[ref.target].has(id)) {
            add(`${ref.list} "${record.id as string}": "${ref.field}" refers to "${id}", which is not in "${ref.target}".`);
          }
        }
      }
    }
  }

  if (errors.length > 0) return { ok: false, errors };

  const all = records as unknown as AllRecords;
  const counts = Object.fromEntries(LIST_NAMES.map((list) => [list, all[list].length])) as RecordCounts;
  return { ok: true, records: all, counts };
}
