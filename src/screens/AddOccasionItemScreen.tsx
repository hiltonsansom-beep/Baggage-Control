// Add an item to an occasion (SPEC.md, rule 7): pick a master item as the type,
// or enter a one-off name and category, then add a free-text description such
// as colour and brand. Each one becomes its own trip item (a new line, even
// when the trip already has a generic line for the same master item).
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { ScreenHeader } from '../components/ScreenHeader';
import { Sheet } from '../components/Sheet';
import { db } from '../db/db';
import type { Category, MasterItem, Occasion } from '../db/types';
import { choosableCategories } from '../masterfile/categoryManagement';
import { MAX_NAME_LENGTH } from '../masterfile/edit';
import { activeItems, filterItems, groupByCategory, NO_FILTER } from '../masterfile/filter';
import { validateOneOff } from '../rules/addToTrip';
import { isLive, liveContext } from '../rules/context';
import { saveFailureMessage } from '../storage/errors';
import { formatOccasionLabel } from '../trips/format';
import { addOccasionItem, type OccasionItemInput } from '../trips/occasionStore';
import type { TripsRoute } from './tripsRoute';

async function loadData(tripId: string, occasionId: string) {
  const [trip, occasion] = await Promise.all([db.trips.get(tripId), db.occasions.get(occasionId)]);
  if (!trip || !isLive(trip) || !occasion || !isLive(occasion) || occasion.tripId !== tripId) return { occasion: null };
  const [categories, masterItems] = await Promise.all([db.categories.toArray(), db.masterItems.toArray()]);
  return { occasion, categories: categories.filter(isLive).sort((a, b) => a.order - b.order), masterItems };
}

export function AddOccasionItemScreen({ tripId, occasionId, go }: { tripId: string; occasionId: string; go: (route: TripsRoute) => void }) {
  const data = useLiveQuery(() => loadData(tripId, occasionId), [tripId, occasionId]);
  const [query, setQuery] = useState('');
  const [picking, setPicking] = useState<{ master: MasterItem | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const missing = data !== undefined && data.occasion === null;
  useEffect(() => {
    if (missing) go({ name: 'trip', id: tripId, tab: 'occasions' });
  }, [missing, go, tripId]);

  if (!data || !data.occasion) return null;
  const { occasion, categories, masterItems } = data;
  const backToOccasions = () => go({ name: 'trip', id: tripId, tab: 'occasions' });
  const groups = groupByCategory(categories, filterItems(activeItems(masterItems), { ...NO_FILTER, query }));

  return (
    <>
      <ScreenHeader>
        <button type="button" className="button secondary back" onClick={backToOccasions}>
          Back to occasions
        </button>
        <h1>Add item</h1>
        <p className="muted">{formatOccasionLabel(occasion)}</p>
      </ScreenHeader>

      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      <div className="card stack">
        <input
          className="input"
          type="search"
          aria-label="Search items"
          placeholder="Search items"
          value={query}
          autoCapitalize="none"
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="button" className="button secondary" onClick={() => setPicking({ master: null })}>
          Add a one-off item
        </button>
      </div>

      {groups.length === 0 && (
        <div className="card">
          <p className="muted">{query.trim() !== '' ? 'Nothing matches that search. A one-off item might be the answer.' : 'The masterfile has no items yet.'}</p>
        </div>
      )}

      {groups.map(({ category, items }) => (
        <section key={category.id || 'none'} className="group">
          <h2 className="group-title">
            <span>{category.name}</span>
            <span className="count">{items.length}</span>
          </h2>
          <ul className="card list">
            {items.map((master) => (
              <li key={master.id}>
                <button type="button" className="row" onClick={() => setPicking({ master })}>
                  <span className="row-main">
                    <span className="row-name">{master.name}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {picking && (
        <OccasionItemSheet
          occasion={occasion}
          master={picking.master}
          categories={choosableCategories(categories)}
          onAdded={(text) => {
            setPicking(null);
            setNotice(text);
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </>
  );
}

function OccasionItemSheet({
  occasion,
  master,
  categories,
  onAdded,
  onClose,
}: {
  occasion: Occasion;
  /** The master item chosen as the type, or null for a one-off. */
  master: MasterItem | null;
  categories: readonly Category[];
  onAdded: (notice: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? '');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    let input: OccasionItemInput;
    if (master) {
      input = { kind: 'master', masterItemId: master.id, description };
    } else {
      const problem = validateOneOff(name, categoryId, categories.map((c) => c.id));
      if (problem) {
        setError(problem);
        return;
      }
      input = { kind: 'one-off', name, categoryId, description };
    }
    setBusy(true);
    try {
      const item = await addOccasionItem(db, occasion.id, input, liveContext());
      onAdded(`Added “${item.name}${item.occasionDescription ? ` (${item.occasionDescription})` : ''}” to ${occasion.name}.`);
    } catch (e) {
      setError(saveFailureMessage(e));
      setBusy(false);
    }
  }

  return (
    <Sheet title={master ? master.name : 'Add a one-off item'} onClose={onClose}>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="muted small">For {formatOccasionLabel(occasion)}. It is its own line, separate from any {master ? master.name.toLowerCase() : 'matching'} already on the trip.</p>
        {!master && (
          <>
            <label className="field">
              <span className="field-label">Name</span>
              <input
                className="input"
                type="text"
                value={name}
                maxLength={MAX_NAME_LENGTH}
                autoFocus
                autoCapitalize="sentences"
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
              />
            </label>
            <label className="field">
              <span className="field-label">Category</span>
              <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label className="field">
          <span className="field-label">Description</span>
          <input
            className="input"
            type="text"
            value={description}
            autoFocus={master !== null}
            placeholder="Colour, brand, anything that tells it apart"
            autoCapitalize="sentences"
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        {error && (
          <p className="notice warn" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="button primary" disabled={busy}>
          Add to {occasion.name}
        </button>
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
      </form>
    </Sheet>
  );
}
