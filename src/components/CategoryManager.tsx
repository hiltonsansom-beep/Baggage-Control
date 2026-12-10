// Category management for Settings (SPEC.md, "Friend-ready" and rule 20):
// add, rename, archive and restore. The decisions are in
// src/masterfile/categoryManagement.ts; this file only shows them.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/db';
import type { Category } from '../db/types';
import {
  activeItemCount,
  archiveBlockedMessage,
  archivedCategories,
  choosableCategories,
  createCategory,
  MAX_CATEGORY_NAME_LENGTH,
  renameCategory,
  restoreCategory,
  validateCategoryName,
} from '../masterfile/categoryManagement';
import { archiveCategoryInDb, saveCategory } from '../masterfile/store';
import { isLive, liveContext } from '../rules/context';
import { saveFailureMessage } from '../storage/errors';
import { Sheet } from './Sheet';

async function loadCategories() {
  const [categories, items] = await Promise.all([db.categories.toArray(), db.masterItems.toArray()]);
  return { categories: categories.filter(isLive), items };
}

export function CategoryManager() {
  const data = useLiveQuery(loadCategories, []);
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<Category | null>(null);
  const [message, setMessage] = useState<{ text: string; problem: boolean } | null>(null);

  if (!data) return null;
  const { categories, items } = data;
  const active = choosableCategories(categories);
  const archived = archivedCategories(categories);
  const usedBy = (category: Category) => {
    const n = activeItemCount(category.id, items);
    return n === 1 ? '1 item' : `${n} items`;
  };

  const done = (text: string) => setMessage({ text, problem: false });

  async function add() {
    const problem = validateCategoryName(newName, categories);
    if (problem) {
      setAddError(problem);
      return;
    }
    const category = createCategory(newName, categories, liveContext());
    try {
      await saveCategory(db, category);
    } catch (e) {
      setAddError(saveFailureMessage(e));
      return;
    }
    setNewName('');
    setAddError(null);
    done(`Created “${category.name}”. New items can go in it now.`);
  }

  /** Archive and Restore have no form to show a message in, so it shows above the list. */
  async function archive(category: Category) {
    try {
      const result = await archiveCategoryInDb(db, category.id, new Date().toISOString());
      setMessage(
        result.ok
          ? { text: `Archived “${category.name}”. It stays on existing trips, and you can restore it below.`, problem: false }
          : { text: archiveBlockedMessage(category.name, result.activeItems), problem: true },
      );
    } catch (e) {
      setMessage({ text: saveFailureMessage(e), problem: true });
    }
  }

  async function restore(category: Category) {
    try {
      await saveCategory(db, restoreCategory(category, new Date().toISOString()));
      done(`Restored “${category.name}”.`);
    } catch (e) {
      setMessage({ text: saveFailureMessage(e), problem: true });
    }
  }

  return (
    <div className="stack">
      {message && (
        <p className={message.problem ? 'notice warn' : 'notice'} role={message.problem ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}

      {active.length > 0 ? (
        <ul className="card list">
          {active.map((category) => (
            <li key={category.id}>
              <div className="row">
                <span className="row-main">
                  <span className="row-name">{category.name}</span>
                  <span className="row-sub muted small">{usedBy(category)}</span>
                </span>
                <button
                  type="button"
                  className="button secondary compact"
                  aria-label={`Rename ${category.name}`}
                  onClick={() => setRenaming(category)}
                >
                  Rename
                </button>
                <button
                  type="button"
                  className="button secondary compact"
                  aria-label={`Archive ${category.name}`}
                  onClick={() => void archive(category)}
                >
                  Archive
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No categories yet. Add your first below, then add items to it in the Masterfile.</p>
      )}

      <form
        className="card stack"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <label className="field">
          <span className="field-label">New category</span>
          <input
            className="input"
            type="text"
            value={newName}
            maxLength={MAX_CATEGORY_NAME_LENGTH + 10}
            placeholder="For example, Medicines and first aid"
            autoCapitalize="sentences"
            onChange={(e) => {
              setNewName(e.target.value);
              setAddError(null);
            }}
          />
        </label>
        {addError && (
          <p className="notice warn" role="alert">
            {addError}
          </p>
        )}
        <button type="submit" className="button primary">
          Add category
        </button>
      </form>

      {archived.length > 0 && (
        <>
          <h3 className="group-title">Archived categories</h3>
          <ul className="card list">
            {archived.map((category) => (
              <li key={category.id}>
                <div className="row">
                  <span className="row-main">
                    <span className="row-name">{category.name}</span>
                    <span className="row-sub muted small">Hidden from category choices</span>
                  </span>
                  <button
                    type="button"
                    className="button secondary compact"
                    aria-label={`Restore ${category.name}`}
                    onClick={() => void restore(category)}
                  >
                    Restore
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {renaming && (
        <RenameSheet
          category={renaming}
          categories={categories}
          onClose={() => setRenaming(null)}
          onSave={async (name) => {
            await saveCategory(db, renameCategory(renaming, name, new Date().toISOString()));
            done(`Renamed to “${name.trim()}”.`);
            setRenaming(null);
          }}
        />
      )}
    </div>
  );
}

function RenameSheet({
  category,
  categories,
  onSave,
  onClose,
}: {
  category: Category;
  categories: readonly Category[];
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(category.name);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const problem = validateCategoryName(name, categories, category.id);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      await onSave(name);
    } catch (e) {
      setError(saveFailureMessage(e));
    }
  }

  return (
    <Sheet title="Rename category" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="field">
          <span className="field-label">Name</span>
          <input
            className="input"
            type="text"
            value={name}
            autoFocus
            autoCapitalize="sentences"
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
          />
        </label>
        {error && (
          <p className="notice warn" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="button primary">
          Save
        </button>
        <button type="button" className="button secondary" onClick={onClose}>
          Cancel
        </button>
      </form>
    </Sheet>
  );
}
