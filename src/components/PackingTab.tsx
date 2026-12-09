// The Packing tab (SPEC.md, Screens and "Packing tab behaviour"): the
// checklist in category view or bag view, with ticking, hide-ticked, search,
// filters, counts and the cabin warning. All grouping and filtering is done by
// buildPackingView in src/rules/packingView.ts; this file arranges it on screen.
import { useEffect, useRef, useState } from 'react';
import { db } from '../db/db';
import type { Bag, Category, MasterItem, Tag, Trip, TripItem } from '../db/types';
import { saveOneOffToMasterfile, setItemPacked } from '../trips/itemStore';
import { plural } from '../trips/format';
import { emptyDraft } from '../masterfile/edit';
import { selectableTags } from '../masterfile/tagManagement';
import { hasCabinWarning } from '../rules/cabin';
import { isLive, liveContext } from '../rules/context';
import {
  buildPackingView,
  isFilteringPacking,
  NO_PACKING_FILTER,
  TICK_UNDO_MS,
  type PackingFilter,
  type PackingGroup,
  type PackingMode,
} from '../rules/packingView';
import { recallPackingUi, rememberPackingUi, type PackingUi } from '../screens/packingUi';
import type { TripsRoute } from '../screens/tripsRoute';
import { ItemEditor } from './ItemEditor';
import { CABIN_WARNING_TEXT, TripItemSheet } from './TripItemSheet';

type OpenSheet = { kind: 'item'; id: string } | { kind: 'save'; id: string } | null;

export function PackingTab({
  trip,
  bags,
  items,
  categories,
  masterItems,
  tags,
  go,
}: {
  trip: Trip;
  /** The trip's live bags, in order. */
  bags: Bag[];
  /** The trip's live lines. */
  items: TripItem[];
  categories: Category[];
  masterItems: MasterItem[];
  tags: Tag[];
  go: (route: TripsRoute) => void;
}) {
  const [ui, setUi] = useState<PackingUi>(() => recallPackingUi(trip.id));
  useEffect(() => rememberPackingUi(trip.id, ui), [trip.id, ui]);

  const [sheet, setSheet] = useState<OpenSheet>(null);
  const [notice, setNotice] = useState<{ text: string; problem: boolean } | null>(null);

  // Lines ticked a moment ago stay visible when hide-ticked is on, so a mis-tap can be undone.
  const [lingering, setLingering] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);

  function stopLingering(id: string) {
    const timer = timers.current.get(id);
    if (timer !== undefined) clearTimeout(timer);
    timers.current.delete(id);
    setLingering((current) => {
      if (!current.has(id)) return current;
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  }

  async function toggleTick(item: TripItem) {
    const packed = !item.packed;
    if (packed) {
      // Start lingering before the write, so the line never flickers out and back.
      stopLingering(item.id);
      setLingering((current) => new Set(current).add(item.id));
      timers.current.set(item.id, setTimeout(() => stopLingering(item.id), TICK_UNDO_MS));
    } else {
      stopLingering(item.id);
    }
    try {
      await setItemPacked(db, item.id, packed, new Date().toISOString());
    } catch (e) {
      stopLingering(item.id);
      setNotice({ text: e instanceof Error ? e.message : String(e), problem: true });
    }
  }

  const liveCategories = categories.filter(isLive).sort((a, b) => a.order - b.order);
  const pickableTags = selectableTags(tags);
  // A filter pointing at a category or tag that is no longer there is ignored.
  const filter: PackingFilter = {
    ...ui.filter,
    categoryId: liveCategories.some((c) => c.id === ui.filter.categoryId) ? ui.filter.categoryId : null,
    tagId: pickableTags.some((t) => t.id === ui.filter.tagId) ? ui.filter.tagId : null,
  };
  const filtering = isFilteringPacking(filter);
  const searchOrFilterOn = filter.query.trim() !== '' || filter.categoryId !== null || filter.tagId !== null;
  const setFilter = (change: Partial<PackingFilter>) => setUi((cur) => ({ ...cur, filter: { ...cur.filter, ...change } }));

  const groups = buildPackingView({
    mode: ui.mode,
    flying: trip.flying,
    categories,
    masterItems,
    bags,
    items,
    filter,
    hideTicked: ui.hideTicked,
    lingering,
  });

  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? 'No category';
  const bagName = (id: string | null) => (id === null ? undefined : bags.find((b) => b.id === id)?.name);

  const subline = (item: TripItem) =>
    [ui.mode === 'category' ? bagName(item.bagId) : categoryName(item.categoryId), item.toBuy ? 'To buy' : '', item.note]
      .filter((part): part is string => Boolean(part))
      .join(' · ');

  const sheetItem = sheet ? items.find((i) => i.id === sheet.id) : undefined;

  function renderLine(item: TripItem) {
    const warn = hasCabinWarning(trip.flying, item, bags);
    const sub = subline(item);
    return (
      <li key={item.id}>
        <div className="line">
          <button
            type="button"
            className="tick"
            role="checkbox"
            aria-checked={item.packed}
            aria-label={`${item.name}, ${item.packed ? 'packed' : 'not packed'}`}
            onClick={() => void toggleTick(item)}
          >
            <span className="check" data-on={item.packed} aria-hidden="true">
              {item.packed ? '✓' : ''}
            </span>
          </button>
          <button type="button" className="row" onClick={() => setSheet({ kind: 'item', id: item.id })}>
            <span className="row-main">
              <span className="row-name" data-packed={item.packed}>
                {item.name}
              </span>
              {sub && <span className="row-sub muted small">{sub}</span>}
              {warn && <span className="row-warn">{CABIN_WARNING_TEXT}</span>}
            </span>
            {item.quantity > 1 && <span className="count">× {item.quantity}</span>}
          </button>
        </div>
      </li>
    );
  }

  function renderGroup(group: PackingGroup) {
    const nothingShown = group.lines.length === 0 && group.lastLines.length === 0;
    return (
      <section key={group.key} className="group">
        <h2 className="group-title">
          <span>{group.title}</span>
          <span className="group-counts">
            {group.warnings > 0 && <span className="warn-text small">{plural(group.warnings, 'cabin warning', 'cabin warnings')}</span>}
            <span className="count">
              {group.packed} of {group.total}
            </span>
          </span>
        </h2>
        <ul className="card list">
          {group.lines.map(renderLine)}
          {group.lastLines.length > 0 && <li className="list-divider">Pack last</li>}
          {group.lastLines.map(renderLine)}
          {nothingShown && <li className="list-note muted small">Ticked lines are hidden.</li>}
        </ul>
      </section>
    );
  }

  const modes: { id: PackingMode; label: string }[] = [
    { id: 'category', label: 'By category' },
    { id: 'bag', label: 'By bag' },
  ];

  return (
    <>
      {notice && (
        <p className={notice.problem ? 'notice warn' : 'notice'} role={notice.problem ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}

      <div className="card stack">
        <div className="segmented two" role="group" aria-label="Group lines by">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              className="segment"
              aria-pressed={ui.mode === m.id}
              onClick={() => setUi((cur) => ({ ...cur, mode: m.id }))}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="toggle-row">
          <label className="switch-row">
            <span className="row-name">Hide ticked</span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={ui.hideTicked}
              onChange={(e) => setUi((cur) => ({ ...cur, hideTicked: e.target.checked }))}
            />
          </label>
          <button type="button" className="chip-toggle" aria-pressed={filter.toBuy} onClick={() => setFilter({ toBuy: !filter.toBuy })}>
            To buy
          </button>
        </div>

        <div className="button-row">
          <button
            type="button"
            className="button secondary"
            aria-expanded={ui.filtersOpen}
            data-active={searchOrFilterOn}
            onClick={() => setUi((cur) => ({ ...cur, filtersOpen: !cur.filtersOpen }))}
          >
            Search &amp; filter
            {searchOrFilterOn && <span className="visually-hidden"> (on)</span>}
          </button>
          <button type="button" className="button primary" onClick={() => go({ name: 'add', id: trip.id })}>
            Add to trip
          </button>
        </div>

        {ui.filtersOpen && (
          <>
            <input
              className="input"
              type="search"
              aria-label="Search lines"
              placeholder="Search lines"
              value={ui.filter.query}
              autoCapitalize="none"
              onChange={(e) => setFilter({ query: e.target.value })}
            />
            <div className="filter-row">
              <select
                className="input"
                aria-label="Filter by category"
                value={filter.categoryId ?? ''}
                onChange={(e) => setFilter({ categoryId: e.target.value || null })}
              >
                <option value="">All categories</option>
                {liveCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select className="input" aria-label="Filter by tag" value={filter.tagId ?? ''} onChange={(e) => setFilter({ tagId: e.target.value || null })}>
                <option value="">All tags</option>
                {pickableTags.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
        {filtering && (
          <button type="button" className="button secondary" onClick={() => setUi((cur) => ({ ...cur, filter: NO_PACKING_FILTER }))}>
            Clear search and filters
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="card">
          <p className="muted">Nothing on this trip yet. Nothing to forget, either.</p>
        </div>
      ) : groups.length === 0 ? (
        <div className="card">
          <p className="muted">Nothing matches. Try fewer filters, or a shorter search.</p>
        </div>
      ) : (
        groups.map(renderGroup)
      )}

      {sheet?.kind === 'item' && sheetItem && (
        <TripItemSheet
          key={sheetItem.id}
          item={sheetItem}
          trip={trip}
          bags={bags}
          categoryName={categoryName(sheetItem.categoryId)}
          onSaveToMasterfile={sheetItem.masterItemId === null ? () => setSheet({ kind: 'save', id: sheetItem.id }) : undefined}
          onRemoved={(name) => {
            setSheet(null);
            setNotice({ text: `Removed “${name}”. Add to trip brings it back.`, problem: false });
          }}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet?.kind === 'save' && sheetItem && (
        <ItemEditor
          key={`save-${sheetItem.id}`}
          item={null}
          categories={liveCategories}
          tags={pickableTags}
          defaultCategoryId={sheetItem.categoryId}
          initialDraft={{
            ...emptyDraft(liveCategories.some((c) => c.id === sheetItem.categoryId) ? sheetItem.categoryId : (liveCategories[0]?.id ?? '')),
            name: sheetItem.name,
          }}
          title="Save to masterfile"
          submitLabel="Save to masterfile"
          onSave={async (draft) => {
            await saveOneOffToMasterfile(db, sheetItem.id, draft, liveContext());
            setSheet(null);
            setNotice({ text: `Saved “${draft.name.trim()}” to the masterfile.`, problem: false });
          }}
          onClose={() => setSheet({ kind: 'item', id: sheetItem.id })}
        />
      )}
    </>
  );
}
