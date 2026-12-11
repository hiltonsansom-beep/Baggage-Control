// The Name field on the trip item sheet (SPEC.md, rule 25), rendered to markup as the browser would
// get it: there for a one-off line, one-off occasion items included, and not there for a line linked
// to a master item. Typing and saving are checked by hand (there is no DOM test setup yet, see the
// Backlog); the saving itself is tested in src/trips/renameStore.test.ts.
import 'fake-indexeddb/auto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { TripItem } from '../db/types';
import { MAX_NAME_LENGTH } from '../masterfile/edit';
import { tripItemFromMaster } from '../rules/autofill';
import { categoryRecords } from '../test/categoryFixture';
import { testContext } from '../test/fixture';
import { ItemSheetFlow } from './ItemSheetFlow';
import { TripItemSheet } from './TripItemSheet';

const { categories, masterItems, tags } = categoryRecords();
const noop = () => {};

function linked(masterId: string, extra: Partial<TripItem> = {}): TripItem {
  const master = masterItems.find((m) => m.id === masterId)!;
  return { ...tripItemFromMaster(master, 'trip-1', testContext()), id: `line-${masterId}`, ...extra };
}
/** A one-off line, made only for these tests. */
const oneOff = (extra: Partial<TripItem> = {}): TripItem => ({ ...linked('item-power-bank'), id: 'oneoff-test', masterItemId: null, name: 'Test one-off', ...extra });

const sheet = (item: TripItem, withSaveToMasterfile = item.masterItemId === null) =>
  renderToStaticMarkup(
    createElement(TripItemSheet, {
      item,
      trip: { flying: false },
      bags: [],
      categories,
      onSaved: noop,
      onSaveToMasterfile: withSaveToMasterfile ? noop : undefined,
      onRemoved: noop,
      onClose: noop,
    }),
  );
const flow = (item: TripItem) =>
  renderToStaticMarkup(createElement(ItemSheetFlow, { item, trip: { flying: false }, bags: [], categories, tags, onNotice: noop, onClose: noop }));

/** Where a field's label is in the markup, or -1. */
const at = (html: string, label: string) => html.search(new RegExp(`<span[^>]*class="field-label">${label}</span>`));
const hasField = (html: string, label: string) => at(html, label) >= 0;
const hasName = (html: string) => hasField(html, 'Name');

describe('a one-off line has a Name field', () => {
  it('shows it, filled with the line’s name, as a text field of at most 60 characters', () => {
    const html = sheet(oneOff());
    expect(hasName(html)).toBe(true);
    const field = html.match(/<label class="field"><span class="field-label">Name<\/span>(<input[^>]*>)<\/label>/)![1];
    expect(field).toContain('value="Test one-off"');
    expect(field).toContain('type="text"');
    expect(field).toMatch(new RegExp(`maxLength="${MAX_NAME_LENGTH}"`, 'i'));
  });

  it('puts it first, above Quantity, Bag, Category and Note', () => {
    const html = sheet(oneOff());
    expect(at(html, 'Name')).toBeGreaterThan(-1);
    for (const later of ['Quantity', 'Bag', 'Category', 'Note']) expect(at(html, 'Name')).toBeLessThan(at(html, later));
  });

  it('keeps the sheet’s title as the line’s saved name', () => {
    expect(sheet(oneOff())).toMatch(/<h2 id="[^"]*">Test one-off<\/h2>/);
  });

  it('offers Save to masterfile as before, and Name does not replace any other field', () => {
    const html = sheet(oneOff());
    expect(html).toContain('Save to masterfile');
    for (const label of ['Quantity', 'Bag', 'Category', 'Note']) expect(hasField(html, label)).toBe(true);
    expect(html).toContain('To buy');
  });
});

describe('a one-off occasion item has a Name field too, above its Description', () => {
  it('shows both, Name first', () => {
    const html = sheet(oneOff({ occasionId: 'occ-1', occasionDescription: 'Black' }));
    expect(hasName(html)).toBe(true);
    expect(hasField(html, 'Description')).toBe(true);
    expect(at(html, 'Name')).toBeLessThan(at(html, 'Description'));
    expect(html).toContain('value="Black"');
  });
});

describe('a line linked to a master item has no Name field (rule 25)', () => {
  it('Power bank: no Name field, and every other field as before', () => {
    const html = sheet(linked('item-power-bank'));
    expect(hasName(html)).toBe(false);
    expect(html).not.toMatch(/value="Power bank"/);
    for (const label of ['Quantity', 'Bag', 'Category', 'Note']) expect(hasField(html, label)).toBe(true);
  });

  it('Ski goggles and Passport have none either', () => {
    expect(hasName(sheet(linked('item-ski-goggles')))).toBe(false);
    expect(hasName(sheet(linked('item-passport')))).toBe(false);
  });

  it('an occasion item made from a master item has a Description but no Name field', () => {
    const html = sheet(linked('item-power-bank', { occasionId: 'occ-1', occasionDescription: 'Spare' }));
    expect(hasName(html)).toBe(false);
    expect(hasField(html, 'Description')).toBe(true);
  });

  it('a one-off that has been saved to the masterfile is linked, so it has none from then on', () => {
    expect(hasName(sheet(oneOff({ masterItemId: 'item-power-bank' })))).toBe(false);
  });

  it('is not offered Save to masterfile either, as before', () => {
    expect(sheet(linked('item-power-bank'), false)).not.toContain('Save to masterfile');
  });
});

describe('the sheet as the Packing tab and an occasion open it (ItemSheetFlow)', () => {
  it('a one-off line has the Name field and Save to masterfile', () => {
    const html = flow(oneOff());
    expect(hasName(html)).toBe(true);
    expect(html).toContain('Save to masterfile');
  });

  it('Power bank has neither the Name field nor Save to masterfile', () => {
    const html = flow(linked('item-power-bank'));
    expect(hasName(html)).toBe(false);
    expect(html).not.toContain('Save to masterfile');
  });

  it('a one-off occasion item has the Name field, and a linked occasion item does not', () => {
    expect(hasName(flow(oneOff({ occasionId: 'occ-1', occasionDescription: 'Black' })))).toBe(true);
    expect(hasName(flow(linked('item-power-bank', { occasionId: 'occ-1', occasionDescription: 'Black' })))).toBe(false);
  });
});
