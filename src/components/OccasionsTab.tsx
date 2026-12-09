// The Occasions tab (SPEC.md, Screens, rule 7 and "Occasions in phase 5"): the
// trip's occasions in date then time order, each with its note and its items,
// with Edit and Add item. Tapping an item opens the usual item sheet.
import { useState } from 'react';
import { db } from '../db/db';
import type { Bag, Category, Occasion, Tag, Trip, TripItem } from '../db/types';
import type { TripsRoute } from '../screens/tripsRoute';
import { hasCabinWarning } from '../rules/cabin';
import { liveContext } from '../rules/context';
import { occasionItemsOf, sortOccasions } from '../rules/occasions';
import { formatDate, formatOccasionLabel, occasionDateWarningText, plural } from '../trips/format';
import { addOccasion, deleteOccasion, saveOccasion } from '../trips/occasionStore';
import { ItemSheetFlow } from './ItemSheetFlow';
import { OccasionSheet } from './OccasionSheet';
import { CABIN_WARNING_TEXT } from './TripItemSheet';

type Editor = { mode: 'add' } | { mode: 'edit'; id: string } | null;

export function OccasionsTab({
  trip,
  bags,
  items,
  categories,
  tags,
  occasions,
  go,
}: {
  trip: Trip;
  /** The trip's live bags, in order. */
  bags: Bag[];
  /** The trip's live lines. */
  items: TripItem[];
  categories: Category[];
  tags: Tag[];
  /** The trip's live occasions. */
  occasions: Occasion[];
  go: (route: TripsRoute) => void;
}) {
  const [editor, setEditor] = useState<Editor>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const sorted = sortOccasions(occasions);
  const editing = editor?.mode === 'edit' ? sorted.find((o) => o.id === editor.id) : undefined;
  const openItem = openId ? items.find((i) => i.id === openId) : undefined;
  const openOccasion = openItem?.occasionId ? occasions.find((o) => o.id === openItem.occasionId) : undefined;
  const bagName = (id: string | null) => (id === null ? undefined : bags.find((b) => b.id === id)?.name);

  return (
    <>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      <button type="button" className="button primary" onClick={() => setEditor({ mode: 'add' })}>
        Add occasion
      </button>

      {sorted.length === 0 && (
        <div className="card">
          <p className="muted">No occasions yet. Weddings, dinners and anything with a dress code live here.</p>
        </div>
      )}

      {sorted.map((occasion) => {
        const own = occasionItemsOf(occasion.id, items);
        // Rule 17: worked out from the trip's dates as they are now, so it follows any change to them.
        const dateWarning = occasionDateWarningText(occasion.date, trip);
        return (
          <section key={occasion.id} className="card stack">
            <div className="card-row">
              <h2>{occasion.name}</h2>
              <button type="button" className="button secondary compact" aria-label={`Edit ${occasion.name}`} onClick={() => setEditor({ mode: 'edit', id: occasion.id })}>
                Edit
              </button>
            </div>
            <p className="muted small">{[formatDate(occasion.date), occasion.time].filter(Boolean).join(' · ')}</p>
            {dateWarning && <p className="row-warn">{dateWarning}</p>}
            {occasion.note && <p>{occasion.note}</p>}

            {own.length === 0 ? (
              <p className="muted small">No items yet.</p>
            ) : (
              <ul className="list flush">
                {own.map((item) => {
                  const sub = [bagName(item.bagId), item.packed ? 'Packed' : '', item.toBuy ? 'To buy' : '', item.note].filter(Boolean).join(' · ');
                  return (
                    <li key={item.id}>
                      <button type="button" className="row" onClick={() => setOpenId(item.id)}>
                        <span className="row-main">
                          <span className="row-name" data-packed={item.packed}>
                            {item.name}
                          </span>
                          {item.occasionDescription && <span className="row-desc">{item.occasionDescription}</span>}
                          {sub && <span className="row-sub muted small">{sub}</span>}
                          {hasCabinWarning(trip.flying, item, bags) && <span className="row-warn">{CABIN_WARNING_TEXT}</span>}
                        </span>
                        {item.quantity > 1 && <span className="count">× {item.quantity}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <button
              type="button"
              className="button secondary"
              aria-label={`Add item to ${occasion.name}`}
              onClick={() => go({ name: 'occasion-item', id: trip.id, occasionId: occasion.id })}
            >
              Add item
            </button>
          </section>
        );
      })}

      {editor?.mode === 'add' && (
        <OccasionSheet
          key="add"
          occasion={null}
          trip={trip}
          itemCount={0}
          onSave={async (draft) => {
            const occasion = await addOccasion(db, trip.id, draft, liveContext());
            setEditor(null);
            setNotice(`Added “${occasion.name}”.`);
          }}
          onClose={() => setEditor(null)}
        />
      )}

      {editing && (
        <OccasionSheet
          key={editing.id}
          occasion={editing}
          trip={trip}
          itemCount={occasionItemsOf(editing.id, items).length}
          onSave={async (draft) => {
            const saved = await saveOccasion(db, editing.id, draft, new Date().toISOString());
            setEditor(null);
            setNotice(`Saved “${saved.name}”.`);
          }}
          onDelete={async () => {
            const { items: removed } = await deleteOccasion(db, editing.id, new Date().toISOString());
            setEditor(null);
            setNotice(removed === 0 ? `Deleted “${editing.name}”.` : `Deleted “${editing.name}” and ${plural(removed, 'item', 'items')}.`);
          }}
          onClose={() => setEditor(null)}
        />
      )}

      {openItem && (
        <ItemSheetFlow
          key={openItem.id}
          item={openItem}
          trip={trip}
          bags={bags}
          categories={categories}
          tags={tags}
          occasionLabel={openOccasion ? formatOccasionLabel(openOccasion) : undefined}
          onNotice={setNotice}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}
