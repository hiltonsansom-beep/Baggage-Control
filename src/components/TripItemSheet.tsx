// The trip item sheet (SPEC.md, Screens), opened by tapping a line: quantity,
// bag, category, to buy and note, plus Remove from trip (rule 5) and, for
// one-off lines, a Name field (rule 25) and Save to masterfile (rule 12). An
// occasion item (rule 7) also shows its occasion and lets you edit its description.
// Changing quantity, bag, category, name, to buy or note marks the line touched
// (rule 3); that is done by the store, not here. A new category (rule 22) is passed
// to `onSaved`, so the caller can ask about the Masterfile.
import { useState } from 'react';
import { db } from '../db/db';
import type { Bag, Category, Trip, TripItem } from '../db/types';
import { MAX_NAME_LENGTH } from '../masterfile/edit';
import { hasCabinWarning } from '../rules/cabin';
import { lineCategoryChoices } from '../rules/categoryChange';
import { canRenameLine, MAX_QUANTITY, parseQuantity, QUANTITY_MESSAGE } from '../rules/itemDetails';
import { saveFailureMessage } from '../storage/errors';
import { removeItemFromTrip, saveItemDetails } from '../trips/itemStore';
import { Sheet } from './Sheet';

export const CABIN_WARNING_TEXT = 'Keep in cabin, but this is in a hold bag.';

export function TripItemSheet({
  item,
  trip,
  bags,
  categories,
  occasionLabel,
  onSaved,
  onSaveToMasterfile,
  onRemoved,
  onClose,
}: {
  item: TripItem;
  trip: Pick<Trip, 'flying'>;
  /** The trip's live bags, in order. */
  bags: readonly Bag[];
  /** Every category, archived ones included. The chooser offers only those rule 20 allows. */
  categories: readonly Category[];
  /** For an occasion item: the occasion's name and date. */
  occasionLabel?: string;
  /** Called once the sheet is saved: the new category's ID when the category changed (rule 22), otherwise null. */
  onSaved: (changedCategoryId: string | null) => void | Promise<void>;
  /** Offered only for one-off lines. It is given the line's current name: the Name field's text when it is tapped (rule 25). */
  onSaveToMasterfile?: (name: string) => void;
  onRemoved: (name: string) => void;
  onClose: () => void;
}) {
  // Rule 25: only a one-off line has a Name field.
  const canRename = canRenameLine(item);
  const [name, setName] = useState(item.name);
  const [quantityText, setQuantityText] = useState(String(item.quantity));
  // A bag that has gone is shown as Unassigned, so the select never holds a value it cannot show.
  const [bagId, setBagId] = useState<string | null>(bags.some((b) => b.id === item.bagId) ? item.bagId : null);
  const [categoryId, setCategoryId] = useState(item.categoryId);
  const [toBuy, setToBuy] = useState(item.toBuy);
  const [note, setNote] = useState(item.note);
  const [description, setDescription] = useState(item.occasionDescription);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const warn = hasCabinWarning(trip.flying, { keepInCabin: item.keepInCabin, bagId }, bags);
  const isOccasionItem = item.occasionId !== null;
  const facts = [item.packLast ? 'Pack last' : '', item.keepInCabin ? 'Keep in cabin' : ''].filter(Boolean).join(' · ');
  const categoryChoices = lineCategoryChoices(categories, item.categoryId);

  function step(delta: number) {
    const current = parseQuantity(quantityText) ?? item.quantity;
    setQuantityText(String(Math.min(MAX_QUANTITY, Math.max(1, current + delta))));
    setError(null);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(saveFailureMessage(e));
      setBusy(false);
    }
  }

  function save() {
    const quantity = parseQuantity(quantityText);
    if (quantity === null) {
      setError(QUANTITY_MESSAGE);
      return;
    }
    void run(async () => {
      await saveItemDetails(
        db,
        item.id,
        { quantity, bagId, categoryId, toBuy, note, ...(canRename ? { name } : {}), ...(isOccasionItem ? { description } : {}) },
        new Date().toISOString(),
      );
      await onSaved(categoryId === item.categoryId ? null : categoryId);
    });
  }

  function remove() {
    void run(async () => {
      await removeItemFromTrip(db, item.id, new Date().toISOString());
      onRemoved(item.name);
    });
  }

  return (
    <Sheet title={item.name} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {occasionLabel && <p className="row-occasion small">{occasionLabel}</p>}
        {facts && <p className="muted small">{facts}</p>}

        {canRename && (
          <label className="field">
            <span className="field-label">Name</span>
            <input
              className="input"
              type="text"
              value={name}
              maxLength={MAX_NAME_LENGTH}
              autoCapitalize="sentences"
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
            />
          </label>
        )}

        {isOccasionItem && (
          <label className="field">
            <span className="field-label">Description</span>
            <input
              className="input"
              type="text"
              value={description}
              placeholder="Colour, brand, anything that tells it apart"
              autoCapitalize="sentences"
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
        )}

        <div className="field" role="group" aria-labelledby="item-quantity-label">
          <span id="item-quantity-label" className="field-label">
            Quantity
          </span>
          <div className="stepper">
            <button type="button" className="button secondary" aria-label="One fewer" onClick={() => step(-1)}>
              −
            </button>
            <input
              className="input"
              type="text"
              inputMode="numeric"
              aria-labelledby="item-quantity-label"
              value={quantityText}
              onChange={(e) => {
                setQuantityText(e.target.value);
                setError(null);
              }}
            />
            <button type="button" className="button secondary" aria-label="One more" onClick={() => step(1)}>
              +
            </button>
          </div>
        </div>

        <label className="field">
          <span className="field-label">Bag</span>
          <select className="input" value={bagId ?? ''} onChange={(e) => setBagId(e.target.value || null)}>
            <option value="">Unassigned</option>
            {bags.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        {warn && (
          <p className="notice warn" role="status">
            {CABIN_WARNING_TEXT}
          </p>
        )}

        <label className="field">
          <span className="field-label">Category</span>
          <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {categoryChoices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="check-row">
          <input type="checkbox" checked={toBuy} onChange={(e) => setToBuy(e.target.checked)} />
          <span>To buy</span>
        </label>

        <label className="field">
          <span className="field-label">Note</span>
          <textarea className="input" rows={2} value={note} autoCapitalize="sentences" onChange={(e) => setNote(e.target.value)} />
        </label>

        {error && (
          <p className="notice warn" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="button primary" disabled={busy}>
          Save
        </button>
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        {onSaveToMasterfile && (
          <>
            <button
              type="button"
              className="button secondary"
              // The line's current name: what is in the Name field, or the saved name if that is empty (rule 25).
              onClick={() => onSaveToMasterfile(name.trim() === '' ? item.name : name.trim())}
              disabled={busy}
            >
              Save to masterfile
            </button>
            <p className="muted small">This is a one-off line. It lives on this trip only until you save it to the masterfile.</p>
          </>
        )}
        <button type="button" className="button secondary warn-text" onClick={remove} disabled={busy}>
          Remove from trip
        </button>
      </form>
    </Sheet>
  );
}
