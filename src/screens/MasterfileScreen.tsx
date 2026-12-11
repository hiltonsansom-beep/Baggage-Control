// The Masterfile (SPEC.md, Screens): all active items grouped by category,
// with search and filters, add and edit, archive, select mode for bulk edit,
// and an archived view with restore. All decisions live in src/masterfile/;
// this file only arranges them on screen.
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { ChoiceSheet, type Choice } from '../components/ChoiceSheet';
import { ImportBackup } from '../components/ImportBackup';
import { ItemEditor } from '../components/ItemEditor';
import { ScreenHeader } from '../components/ScreenHeader';
import { db } from '../db/db';
import type { MasterItem } from '../db/types';
import { addTagToItems, countWithTag, moveItemsToCategory, removeTagFromItems } from '../masterfile/bulk';
import { choosableCategories, editorCategories } from '../masterfile/categoryManagement';
import { archiveItem, createMasterItem, restoreItem, updateMasterItem, type ItemDraft } from '../masterfile/edit';
import {
  activeItems,
  archivedItems,
  filterItems,
  groupByCategory,
  isFiltering,
  NO_FILTER,
  type MasterfileFilter,
} from '../masterfile/filter';
import { saveMasterItems } from '../masterfile/store';
import { selectableTags } from '../masterfile/tagManagement';
import { liveContext } from '../rules/context';
import { saveFailureMessage } from '../storage/errors';

type View = 'active' | 'archived';
type Editor = { mode: 'add' } | { mode: 'edit'; id: string } | null;
type Picker = 'add-tag' | 'remove-tag' | 'move' | null;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function loadAll() {
  const [categories, tags, items] = await Promise.all([
    db.categories.toArray(),
    db.tags.toArray(),
    db.masterItems.toArray(),
  ]);
  return { categories, tags, items };
}

export function MasterfileScreen() {
  const isEmpty = useLiveQuery(() => db.isEmpty(), []);
  const data = useLiveQuery(loadAll, []);

  const [view, setView] = useState<View>('active');
  const [filter, setFilter] = useState<MasterfileFilter>(NO_FILTER);
  const [editor, setEditor] = useState<Editor>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [picker, setPicker] = useState<Picker>(null);
  const [message, setMessage] = useState<{ text: string; problem: boolean } | null>(null);

  // Every live category, archived ones included, so items keep showing under their category.
  const categories = useMemo(
    () => (data ? data.categories.filter((c) => c.deletedAt === null).sort((a, b) => a.order - b.order) : []),
    [data],
  );
  // Rule 20: the filter, the editor and Move offer only categories that are not archived.
  const choosable = useMemo(() => (data ? choosableCategories(data.categories) : []), [data]);
  const pickableTags = useMemo(() => (data ? selectableTags(data.tags) : []), [data]);
  const tagName = useMemo(() => new Map((data?.tags ?? []).map((t) => [t.id, t.name])), [data]);

  // A filter that points at a tag or category that is no longer there is ignored.
  const effective: MasterfileFilter = {
    ...filter,
    categoryId: choosable.some((c) => c.id === filter.categoryId) ? filter.categoryId : null,
    tagId: pickableTags.some((t) => t.id === filter.tagId) ? filter.tagId : null,
  };

  const active = useMemo(() => activeItems(data?.items ?? []), [data]);
  const archived = useMemo(() => archivedItems(data?.items ?? []), [data]);
  const source = view === 'active' ? active : archived;
  const visible = useMemo(() => filterItems(source, effective), [source, effective.query, effective.categoryId, effective.tagId]);
  const groups = useMemo(() => groupByCategory(categories, visible), [categories, visible]);

  // Bulk actions only ever apply to what is on screen: a selected item that a
  // filter has hidden is left out, so nothing changes out of sight.
  const selectedVisible = useMemo(() => {
    const visibleIds = new Set(visible.map((i) => i.id));
    return new Set([...selected].filter((id) => visibleIds.has(id)));
  }, [selected, visible]);

  if (isEmpty === undefined || data === undefined) return null;

  if (isEmpty) {
    return (
      <>
        <ScreenHeader>
          <h1>Masterfile</h1>
        </ScreenHeader>
        <div className="card stack">
          <h2>Nothing here yet</h2>
          <p className="muted">
            Import your seed.json file to bring in your items, categories and tags, or a backup you exported earlier
            to bring everything back. It stays on this phone.
          </p>
          <ImportBackup
            chooseLabel="Import seed.json or a backup"
            onImported={(counts) =>
              setMessage({
                text: `Imported ${plural(counts.masterItems, 'item', 'items')} in ${plural(counts.categories, 'category', 'categories')}. All present and correct.`,
                problem: false,
              })
            }
          />
        </div>
      </>
    );
  }

  const filtering = isFiltering(effective);
  const editing = editor?.mode === 'edit' ? data.items.find((i) => i.id === editor.id) ?? null : null;

  async function save(items: MasterItem[], text: string) {
    try {
      await saveMasterItems(db, items);
      setMessage({ text, problem: false });
    } catch (e) {
      setMessage({ text: saveFailureMessage(e), problem: true });
    }
  }

  async function saveEditor(draft: ItemDraft) {
    const ctx = liveContext();
    if (editor?.mode === 'edit' && editing) {
      await saveMasterItems(db, [updateMasterItem(editing, draft, data!.items, ctx.now)]);
      setMessage({ text: `Saved “${draft.name.trim()}”.`, problem: false });
    } else {
      await saveMasterItems(db, [createMasterItem(draft, data!.items, ctx)]);
      setMessage({ text: `Added “${draft.name.trim()}”.`, problem: false });
    }
    setEditor(null);
  }

  async function archiveEditing() {
    if (!editing) return;
    await saveMasterItems(db, [archiveItem(editing, new Date().toISOString())]);
    setMessage({ text: `Archived “${editing.name}”. You can restore it from the archived view.`, problem: false });
    setEditor(null);
  }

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
    setPicker(null);
  }

  async function bulkTag(kind: 'add' | 'remove', tagId: string) {
    setPicker(null);
    const now = new Date().toISOString();
    const name = tagName.get(tagId) ?? 'tag';
    const changed = (kind === 'add' ? addTagToItems : removeTagFromItems)(data!.items, selectedVisible, tagId, now);
    const text =
      changed.length === 0
        ? kind === 'add'
          ? `Those items already have “${name}”.`
          : `None of those items have “${name}”.`
        : `${kind === 'add' ? 'Added' : 'Removed'} “${name}” ${kind === 'add' ? 'to' : 'from'} ${plural(changed.length, 'item', 'items')}.`;
    await save(changed, text);
  }

  async function bulkMove(categoryId: string) {
    setPicker(null);
    const changed = moveItemsToCategory(data!.items, selectedVisible, categoryId, new Date().toISOString());
    const name = categories.find((c) => c.id === categoryId)?.name ?? 'category';
    await save(
      changed,
      changed.length === 0 ? `Those items are already in ${name}.` : `Moved ${plural(changed.length, 'item', 'items')} to ${name}.`,
    );
  }

  const tagChoices = (): Choice[] => pickableTags.map((t) => ({ id: t.id, label: t.name }));
  const removeChoices = (): Choice[] =>
    pickableTags
      .map((t) => ({ tag: t, n: countWithTag(data.items, selectedVisible, t.id) }))
      .filter(({ n }) => n > 0)
      .map(({ tag, n }) => ({ id: tag.id, label: tag.name, detail: String(n) }));

  const subline = (item: MasterItem) =>
    [
      ...item.tagIds.map((id) => tagName.get(id) ?? 'Unknown tag'),
      ...(item.defaultOn ? [] : ['Off by default']),
      ...(item.packLast ? ['Pack last'] : []),
      ...(item.keepInCabin ? ['Cabin'] : []),
    ].join(' · ');

  const summary = filtering
    ? `${visible.length} of ${plural(source.length, 'item', 'items')}`
    : view === 'active'
      ? `${plural(active.length, 'item', 'items')} in ${plural(choosable.length, 'category', 'categories')}`
      : `${plural(archived.length, 'archived item', 'archived items')}`;

  return (
    <>
      <ScreenHeader>
        <h1>{view === 'active' ? 'Masterfile' : 'Archived items'}</h1>
        <p className="muted">{summary}</p>
      </ScreenHeader>

      {message && (
        <p className={message.problem ? 'notice warn' : 'notice'} role={message.problem ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}

      <div className="card stack">
        <input
          className="input"
          type="search"
          aria-label="Search items"
          placeholder="Search items"
          value={filter.query}
          autoCapitalize="none"
          onChange={(e) => setFilter({ ...filter, query: e.target.value })}
        />
        <div className="filter-row">
          <select
            className="input"
            aria-label="Filter by category"
            value={effective.categoryId ?? ''}
            onChange={(e) => setFilter({ ...filter, categoryId: e.target.value || null })}
          >
            <option value="">All categories</option>
            {choosable.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            className="input"
            aria-label="Filter by tag"
            value={effective.tagId ?? ''}
            onChange={(e) => setFilter({ ...filter, tagId: e.target.value || null })}
          >
            <option value="">All tags</option>
            {pickableTags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        {filtering && (
          <button type="button" className="button secondary" onClick={() => setFilter(NO_FILTER)}>
            Clear search and filters
          </button>
        )}
        <div className="button-row">
          {view === 'active' ? (
            <>
              <button
                type="button"
                className="button primary"
                disabled={choosable.length === 0}
                onClick={() => setEditor({ mode: 'add' })}
              >
                Add item
              </button>
              <button
                type="button"
                className="button secondary"
                aria-pressed={selecting}
                onClick={() => (selecting ? endSelecting() : setSelecting(true))}
              >
                Select
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  endSelecting();
                  setView('archived');
                }}
              >
                Archived{archived.length > 0 ? ` (${archived.length})` : ''}
              </button>
            </>
          ) : (
            <button type="button" className="button secondary" onClick={() => setView('active')}>
              Back to items
            </button>
          )}
        </div>
      </div>

      {selecting && view === 'active' && (
        <div className="selectbar card stack" role="toolbar" aria-label="Bulk edit">
          <div className="selectbar-top">
            <span className="strong">{selectedVisible.size} selected</span>
            <button
              type="button"
              className="button secondary"
              onClick={() => setSelected(selectedVisible.size === visible.length ? new Set() : new Set(visible.map((i) => i.id)))}
            >
              {selectedVisible.size === visible.length && visible.length > 0 ? 'Select none' : 'Select all'}
            </button>
            <button type="button" className="button secondary" onClick={endSelecting}>
              Done
            </button>
          </div>
          <div className="button-row">
            <button type="button" className="button primary" disabled={selectedVisible.size === 0} onClick={() => setPicker('add-tag')}>
              Add tag
            </button>
            <button type="button" className="button primary" disabled={selectedVisible.size === 0} onClick={() => setPicker('remove-tag')}>
              Remove tag
            </button>
            <button type="button" className="button primary" disabled={selectedVisible.size === 0} onClick={() => setPicker('move')}>
              Move
            </button>
          </div>
        </div>
      )}

      {groups.length === 0 && (
        <div className="card stack">
          {filtering ? (
            <p className="muted">Nothing matches. Try fewer filters, or a shorter search.</p>
          ) : view === 'active' && choosable.length === 0 ? (
            <p className="muted">No categories yet. Add them in Settings, then add your items here.</p>
          ) : view === 'active' ? (
            <p className="muted">No items yet. Add the first one and the suitcase is on its way.</p>
          ) : (
            <p className="muted">Nothing archived. Everything is still in rotation.</p>
          )}
        </div>
      )}

      {groups.map(({ category, items }) => (
        <section key={category.id || 'none'} className="group">
          <h2 className="group-title">
            {category.name} <span className="count">{items.length}</span>
          </h2>
          <ul className="card list">
            {items.map((item) => (
              <li key={item.id}>
                {view === 'archived' ? (
                  <div className="row">
                    <span className="row-main">
                      <span className="row-name">{item.name}</span>
                      <span className="row-sub muted small">{subline(item)}</span>
                    </span>
                    <button
                      type="button"
                      className="button secondary compact"
                      aria-label={`Restore ${item.name}`}
                      onClick={() => void save([restoreItem(item, new Date().toISOString())], `Restored “${item.name}”.`)}
                    >
                      Restore
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="row"
                    role={selecting ? 'checkbox' : undefined}
                    aria-checked={selecting ? selectedVisible.has(item.id) : undefined}
                    onClick={() => (selecting ? toggleSelect(item.id) : setEditor({ mode: 'edit', id: item.id }))}
                  >
                    {selecting && (
                      <span className="check" data-on={selectedVisible.has(item.id)} aria-hidden="true">
                        {selectedVisible.has(item.id) ? '✓' : ''}
                      </span>
                    )}
                    <span className="row-main">
                      <span className="row-name">{item.name}</span>
                      <span className="row-sub muted small">{subline(item)}</span>
                    </span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {editor && (editor.mode === 'add' || editing) && (
        <ItemEditor
          key={editor.mode === 'edit' ? editor.id : 'add'}
          item={editing}
          categories={editorCategories(categories, editing?.categoryId ?? null)}
          tags={pickableTags}
          defaultCategoryId={effective.categoryId ?? choosable[0]?.id ?? ''}
          onSave={saveEditor}
          onArchive={editing ? archiveEditing : undefined}
          onClose={() => setEditor(null)}
        />
      )}

      {picker === 'add-tag' && (
        <ChoiceSheet
          title={`Add a tag to ${plural(selectedVisible.size, 'item', 'items')}`}
          choices={tagChoices()}
          emptyMessage="There are no tags yet. Create one in Settings."
          onChoose={(id) => void bulkTag('add', id)}
          onClose={() => setPicker(null)}
        />
      )}
      {picker === 'remove-tag' && (
        <ChoiceSheet
          title={`Remove a tag from ${plural(selectedVisible.size, 'item', 'items')}`}
          choices={removeChoices()}
          emptyMessage="None of the selected items have a tag to remove."
          onChoose={(id) => void bulkTag('remove', id)}
          onClose={() => setPicker(null)}
        />
      )}
      {picker === 'move' && (
        <ChoiceSheet
          title={`Move ${plural(selectedVisible.size, 'item', 'items')} to`}
          choices={choosable.map((c) => ({ id: c.id, label: c.name }))}
          emptyMessage="There are no categories."
          onChoose={(id) => void bulkMove(id)}
          onClose={() => setPicker(null)}
        />
      )}
    </>
  );
}
