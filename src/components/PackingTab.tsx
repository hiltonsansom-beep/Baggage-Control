// The Packing tab (SPEC.md, Screens and "Packing tab behaviour"): the
// checklist in category view or bag view, with ticking, hide-ticked, search,
// filters, counts and the cabin warning, plus select mode, Remove for a category
// group and Undo (SPEC.md, "Bulk actions on the Packing tab in phase 7b"), and groups
// that collapse (rule 26). All grouping and filtering is done by buildPackingView in
// src/rules/packingView.ts, every bulk decision by src/rules/packingBulk.ts and every
// collapse decision by src/rules/packingCollapse.ts; this file arranges them.
import { useEffect, useRef, useState } from 'react';
import { db } from '../db/db';
import type { Bag, Category, MasterItem, Occasion, Tag, Trip, TripItem } from '../db/types';
import { moveLinesToBagInDb, removeCategoryInDb, removeLinesInDb, undoBulk } from '../trips/bulkStore';
import { setItemPacked } from '../trips/itemStore';
import { describeCategoryRemoved, describeLinesMoved, describeLinesRemoved, formatOccasionLabel, plural } from '../trips/format';
import { choosableCategories } from '../masterfile/categoryManagement';
import { selectableTags } from '../masterfile/tagManagement';
import { BAG_KIND_LABEL } from '../rules/bagEdit';
import { hasCabinWarning } from '../rules/cabin';
import { lineText } from '../rules/lineText';
import { BULK_UNDO_MS, onScreenLineIds, selectedOnScreen } from '../rules/packingBulk';
import { collapseGroups, expandGroups, toggleGroup } from '../rules/packingCollapse';
import {
  buildPackingView,
  isFilteringPacking,
  NO_PACKING_FILTER,
  TICK_UNDO_MS,
  type PackingFilter,
  type PackingGroup,
  type PackingMode,
} from '../rules/packingView';
import { readCollapsedGroups, writeCollapsedGroups } from '../screens/collapsedGroups';
import { recallPackingUi, rememberPackingUi, type PackingUi } from '../screens/packingUi';
import type { TripsRoute } from '../screens/tripsRoute';
import { saveFailureMessage } from '../storage/errors';
import { ChoiceSheet } from './ChoiceSheet';
import { ItemSheetFlow } from './ItemSheetFlow';
import { PackingGroupHead } from './PackingGroupHead';
import { CABIN_WARNING_TEXT } from './TripItemSheet';

export function PackingTab({
  trip,
  bags,
  items,
  categories,
  masterItems,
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
  masterItems: MasterItem[];
  tags: Tag[];
  /** The trip's live occasions. */
  occasions: Occasion[];
  go: (route: TripsRoute) => void;
}) {
  const [ui, setUi] = useState<PackingUi>(() => recallPackingUi(trip.id));
  useEffect(() => rememberPackingUi(trip.id, ui), [trip.id, ui]);

  // Rule 26: the collapsed groups are kept on the phone, per trip, so they survive closing the app.
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => readCollapsedGroups(trip.id));
  function changeCollapsed(next: ReadonlySet<string>) {
    setCollapsed(next);
    writeCollapsedGroups(trip.id, next);
  }

  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; problem: boolean } | null>(null);

  // Select mode, as on the Masterfile. Selected lines are remembered by id, and an action only
  // ever acts on the selected lines that are on screen.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [choosingBag, setChoosingBag] = useState(false);
  // What the last bulk action did, and the lines as they were before it, for Undo.
  const [bulkMessage, setBulkMessage] = useState<{ text: string; before: readonly TripItem[] } | null>(null);
  const bulkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bulkBusy = useRef(false);
  useEffect(
    () => () => {
      if (bulkTimer.current !== null) clearTimeout(bulkTimer.current);
    },
    [],
  );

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
      setNotice({ text: saveFailureMessage(e), problem: true });
    }
  }

  // The category filter offers only categories that are not archived (rule 20), as the tag filter does for tags.
  const filterCategories = choosableCategories(categories);
  const pickableTags = selectableTags(tags);
  // A filter pointing at a category or tag that is no longer there is ignored.
  const filter: PackingFilter = {
    ...ui.filter,
    categoryId: filterCategories.some((c) => c.id === ui.filter.categoryId) ? ui.filter.categoryId : null,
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
    occasions,
    filter,
    hideTicked: ui.hideTicked,
    lingering,
    collapsed,
  });
  // While a search or filter is on, every group is shown (all groups on screen match) and the controls are off (rule 26).
  // Otherwise the groups on screen are all of the view's groups, so they are the ones Collapse all and Expand all cover.
  const groupKeys = groups.map((g) => g.key);

  const lookup = {
    categoryName: (id: string) => categories.find((c) => c.id === id)?.name ?? 'No category',
    bagName: (id: string) => bags.find((b) => b.id === id)?.name,
    occasionLabel: (id: string) => {
      const occasion = occasions.find((o) => o.id === id);
      return occasion ? formatOccasionLabel(occasion) : undefined;
    },
  };

  const openItem = openId ? items.find((i) => i.id === openId) : undefined;

  // Only lines on screen can be acted on: a selected line that a search, filter or hide-ticked has hidden is left alone.
  const onScreen = onScreenLineIds(groups);
  const chosen = selectedOnScreen(selected, groups);
  const allChosen = onScreen.size > 0 && chosen.size === onScreen.size;

  function toggleSelect(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function endSelecting() {
    setSelecting(false);
    setSelected(new Set());
    setChoosingBag(false);
  }

  function closeBulkMessage() {
    if (bulkTimer.current !== null) clearTimeout(bulkTimer.current);
    bulkTimer.current = null;
    setBulkMessage(null);
  }

  /** Shows what a bulk action did. A newer message replaces the one before, so only the latest action can be undone. */
  function showBulkMessage(text: string, before: readonly TripItem[]) {
    closeBulkMessage();
    setBulkMessage({ text, before });
    bulkTimer.current = setTimeout(closeBulkMessage, BULK_UNDO_MS);
  }

  /** One bulk action at a time, so a double tap cannot replace the Undo message with a "nothing changed" one. */
  async function runBulk(action: () => Promise<void>) {
    if (bulkBusy.current) return;
    bulkBusy.current = true;
    try {
      await action();
    } catch (e) {
      setNotice({ text: saveFailureMessage(e), problem: true });
    } finally {
      bulkBusy.current = false;
    }
  }

  /** Removed lines leave the selection, so Undo does not bring them back already selected. */
  function forget(removed: readonly TripItem[]) {
    const gone = new Set(removed.map((line) => line.id));
    setSelected((current) => new Set([...current].filter((id) => !gone.has(id))));
  }

  function removeSelected() {
    const ids = chosen;
    void runBulk(async () => {
      const outcome = await removeLinesInDb(db, trip.id, ids, new Date().toISOString());
      forget(outcome.before);
      showBulkMessage(describeLinesRemoved(outcome.changed), outcome.before);
    });
  }

  function moveSelected(bagId: string) {
    setChoosingBag(false);
    const ids = chosen;
    const bagName = bags.find((b) => b.id === bagId)?.name ?? 'that bag';
    void runBulk(async () => {
      const outcome = await moveLinesToBagInDb(db, trip.id, ids, bagId, new Date().toISOString());
      showBulkMessage(describeLinesMoved(outcome.changed, bagName), outcome.before);
    });
  }

  function removeCategory(categoryId: string, name: string) {
    void runBulk(async () => {
      const outcome = await removeCategoryInDb(db, trip.id, categoryId, new Date().toISOString());
      forget(outcome.before);
      showBulkMessage(describeCategoryRemoved(outcome.changed, name, outcome.leftInPlace), outcome.before);
    });
  }

  async function undoLastBulk() {
    const last = bulkMessage;
    if (!last || last.before.length === 0) return;
    closeBulkMessage();
    try {
      await undoBulk(db, last.before);
    } catch (e) {
      setNotice({ text: saveFailureMessage(e), problem: true });
    }
  }

  function renderLine(item: TripItem) {
    const warn = hasCabinWarning(trip.flying, item, bags);
    const text = lineText(item, ui.mode, lookup);
    const body = (
      <>
        <span className="row-main">
          <span className="row-name" data-packed={item.packed}>
            {item.name}
          </span>
          {text.description && <span className="row-desc">{text.description}</span>}
          {text.detail && <span className="row-sub muted small">{text.detail}</span>}
          {text.occasion && <span className="row-occasion small">{text.occasion}</span>}
          {warn && <span className="row-warn">{CABIN_WARNING_TEXT}</span>}
        </span>
        {item.quantity > 1 && <span className="count">× {item.quantity}</span>}
      </>
    );
    if (selecting) {
      // In select mode the whole line is one tap target that selects it, and a selection circle takes the place of the packed circle.
      const on = chosen.has(item.id);
      return (
        <li key={item.id}>
          <button type="button" className="row" role="checkbox" aria-checked={on} onClick={() => toggleSelect(item.id)}>
            <span className="tick" aria-hidden="true">
              <span className="check" data-on={on}>
                {on ? '✓' : ''}
              </span>
            </span>
            {body}
          </button>
        </li>
      );
    }
    return (
      <li key={item.id}>
        <div className="line">
          <button
            type="button"
            className="tick"
            role="checkbox"
            aria-checked={item.packed}
            aria-label={`${item.name}${text.description ? ` (${text.description})` : ''}, ${item.packed ? 'packed' : 'not packed'}`}
            onClick={() => void toggleTick(item)}
          >
            <span className="check" data-on={item.packed} aria-hidden="true">
              {item.packed ? '✓' : ''}
            </span>
          </button>
          <button type="button" className="row" onClick={() => setOpenId(item.id)}>
            {body}
          </button>
        </div>
      </li>
    );
  }

  function renderGroup(group: PackingGroup) {
    const nothingShown = group.lines.length === 0 && group.lastLines.length === 0;
    return (
      <section key={group.key} className="group">
        <PackingGroupHead
          group={group}
          toggleOff={filtering}
          showRemove={!selecting && group.categoryId !== null}
          onToggle={() => changeCollapsed(toggleGroup(collapsed, group.key))}
          onRemove={() => removeCategory(group.categoryId!, group.title)}
        />
        {!group.collapsed && (
          <ul className="card list">
            {group.lines.map(renderLine)}
            {group.lastLines.length > 0 && <li className="list-divider">Pack last</li>}
            {group.lastLines.map(renderLine)}
            {nothingShown && <li className="list-note muted small">Ticked lines are hidden.</li>}
          </ul>
        )}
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
          <button
            type="button"
            className="button secondary"
            aria-pressed={selecting}
            onClick={() => (selecting ? endSelecting() : setSelecting(true))}
          >
            Select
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
                {filterCategories.map((c) => (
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

      {selecting && (
        <div className="selectbar card stack" role="toolbar" aria-label="Bulk actions">
          <div className="selectbar-top">
            <span className="strong">{chosen.size} selected</span>
            <button type="button" className="button secondary" onClick={() => setSelected(allChosen ? new Set() : onScreen)}>
              {allChosen ? 'Select none' : 'Select all'}
            </button>
            <button type="button" className="button secondary" onClick={endSelecting}>
              Done
            </button>
          </div>
          <div className="button-row">
            <button type="button" className="button secondary warn-text" disabled={chosen.size === 0} onClick={removeSelected}>
              Remove
            </button>
            <button type="button" className="button primary" disabled={chosen.size === 0} onClick={() => setChoosingBag(true)}>
              Move to bag
            </button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="card">
          <p className="muted">Nothing on this trip yet. Nothing to forget, either.</p>
        </div>
      ) : groups.length === 0 ? (
        <div className="card">
          <p className="muted">Nothing matches. Try fewer filters, or a shorter search.</p>
        </div>
      ) : (
        <>
          <div className="button-row">
            <button type="button" className="button secondary" disabled={filtering} onClick={() => changeCollapsed(collapseGroups(collapsed, groupKeys))}>
              Collapse all
            </button>
            <button type="button" className="button secondary" disabled={filtering} onClick={() => changeCollapsed(expandGroups(collapsed, groupKeys))}>
              Expand all
            </button>
          </div>
          {groups.map(renderGroup)}
        </>
      )}

      {openItem && (
        <ItemSheetFlow
          key={openItem.id}
          item={openItem}
          trip={trip}
          bags={bags}
          categories={categories}
          tags={tags}
          occasionLabel={openItem.occasionId === null ? undefined : (lookup.occasionLabel(openItem.occasionId) ?? undefined)}
          onNotice={(text) => setNotice({ text, problem: false })}
          onClose={() => setOpenId(null)}
        />
      )}

      {choosingBag && (
        <ChoiceSheet
          title={`Move ${plural(chosen.size, 'line', 'lines')} to`}
          choices={bags.map((b) => ({ id: b.id, label: b.name, detail: BAG_KIND_LABEL[b.kind] }))}
          emptyMessage="This trip has no bags."
          onChoose={moveSelected}
          onClose={() => setChoosingBag(false)}
        />
      )}

      {bulkMessage && (
        <div className="undo-bar" role="status">
          <p>{bulkMessage.text}</p>
          {bulkMessage.before.length > 0 && (
            <button type="button" className="button primary compact" onClick={() => void undoLastBulk()}>
              Undo
            </button>
          )}
        </div>
      )}
    </>
  );
}
