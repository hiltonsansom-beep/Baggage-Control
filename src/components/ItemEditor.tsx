// Add or edit a master item: name, category, tags, default on, pack last and
// keep in cabin. Used from the Masterfile in a sheet.
import { useState } from 'react';
import type { Category, MasterItem, Tag } from '../db/types';
import { draftFromItem, emptyDraft, validateDraft, type ItemDraft } from '../masterfile/edit';
import { saveFailureMessage } from '../storage/errors';
import { Sheet } from './Sheet';

export function ItemEditor({
  item,
  categories,
  tags,
  defaultCategoryId,
  initialDraft,
  title,
  submitLabel,
  onSave,
  onArchive,
  onClose,
}: {
  /** The item being edited, or null when adding. */
  item: MasterItem | null;
  categories: readonly Category[];
  /** Tags the user can pick (active ones). */
  tags: readonly Tag[];
  defaultCategoryId: string;
  /** Starting values when adding, for example the name of a one-off being saved to the masterfile. */
  initialDraft?: ItemDraft;
  /** Defaults to "Edit item" or "Add item". */
  title?: string;
  /** Defaults to "Save changes" or "Add item". */
  submitLabel?: string;
  onSave: (draft: ItemDraft) => Promise<void>;
  onArchive?: () => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<ItemDraft>(() =>
    item ? draftFromItem(item) : (initialDraft ?? emptyDraft(defaultCategoryId)),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // An item may carry a tag that has since been archived. Show it, labelled, so it can be removed.
  const pickable = new Set(tags.map((t) => t.id));
  const carriedButHidden = (item?.tagIds ?? []).filter((id) => !pickable.has(id));

  const set = <K extends keyof ItemDraft>(key: K, value: ItemDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const toggleTag = (id: string) =>
    set('tagIds', draft.tagIds.includes(id) ? draft.tagIds.filter((t) => t !== id) : [...draft.tagIds, id]);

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
    const problem = validateDraft(draft, categories.map((c) => c.id));
    if (problem) {
      setError(problem);
      return;
    }
    void run(() => onSave(draft));
  }

  return (
    <Sheet title={title ?? (item ? 'Edit item' : 'Add item')} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="field">
          <span className="field-label">Name</span>
          <input
            className="input"
            type="text"
            value={draft.name}
            autoFocus={!item}
            autoCapitalize="sentences"
            onChange={(e) => set('name', e.target.value)}
          />
        </label>

        <label className="field">
          <span className="field-label">Category</span>
          <select className="input" value={draft.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <fieldset className="field">
          <legend className="field-label">Tags</legend>
          <div className="chips">
            {tags.map((t) => (
              <button
                key={t.id}
                type="button"
                className="chip-toggle"
                aria-pressed={draft.tagIds.includes(t.id)}
                onClick={() => toggleTag(t.id)}
              >
                {t.name}
              </button>
            ))}
            {carriedButHidden.map((id) => (
              <button
                key={id}
                type="button"
                className="chip-toggle"
                aria-pressed={draft.tagIds.includes(id)}
                onClick={() => toggleTag(id)}
              >
                Archived tag
              </button>
            ))}
          </div>
          <p className="muted small">
            An item with no tags suits every trip. With tags, it joins trips that share at least one.
          </p>
        </fieldset>

        <label className="check-row">
          <input type="checkbox" checked={draft.defaultOn} onChange={(e) => set('defaultOn', e.target.checked)} />
          <span>Add to new trips automatically</span>
        </label>
        <label className="check-row">
          <input type="checkbox" checked={draft.packLast} onChange={(e) => set('packLast', e.target.checked)} />
          <span>Pack last</span>
        </label>
        <label className="check-row">
          <input type="checkbox" checked={draft.keepInCabin} onChange={(e) => set('keepInCabin', e.target.checked)} />
          <span>Keep in cabin bag</span>
        </label>

        {error && (
          <p className="notice warn" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="button primary" disabled={busy}>
          {submitLabel ?? (item ? 'Save changes' : 'Add item')}
        </button>
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        {item && onArchive && (
          <button type="button" className="button secondary warn-text" onClick={() => void run(onArchive)} disabled={busy}>
            Archive item
          </button>
        )}
      </form>
    </Sheet>
  );
}
