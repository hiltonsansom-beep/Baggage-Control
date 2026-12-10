// Tag management for Settings (SPEC.md, Screens): activity tags can be
// created, renamed and archived. The two system tags are shown but fixed.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db/db';
import type { Tag } from '../db/types';
import { saveTag } from '../masterfile/store';
import {
  archivedTags,
  archiveTag,
  createActivityTag,
  isSystemTag,
  MAX_TAG_NAME_LENGTH,
  renameTag,
  restoreTag,
  validateTagName,
} from '../masterfile/tagManagement';
import { isLive, liveContext } from '../rules/context';
import { saveFailureMessage } from '../storage/errors';
import { Sheet } from './Sheet';

async function loadTags() {
  const [tags, items] = await Promise.all([db.tags.toArray(), db.masterItems.toArray()]);
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.deletedAt !== null) continue;
    for (const id of item.tagIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return { tags: tags.filter(isLive), counts };
}

const byName = (a: Tag, b: Tag) => a.name.localeCompare(b.name);

export function TagManager() {
  const data = useLiveQuery(loadTags, []);
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<Tag | null>(null);
  const [message, setMessage] = useState<{ text: string; problem: boolean } | null>(null);

  if (!data) return null;
  const { tags, counts } = data;
  const system = tags.filter(isSystemTag).sort(byName);
  const activity = tags.filter((t) => !isSystemTag(t) && !t.archived).sort(byName);
  const archived = archivedTags(tags);
  const usedBy = (tag: Tag) => {
    const n = counts.get(tag.id) ?? 0;
    return n === 1 ? '1 item' : `${n} items`;
  };

  const done = (text: string) => setMessage({ text, problem: false });

  async function add() {
    const problem = validateTagName(newName, tags);
    if (problem) {
      setAddError(problem);
      return;
    }
    const tag = createActivityTag(newName, liveContext());
    try {
      await saveTag(db, tag);
    } catch (e) {
      setAddError(saveFailureMessage(e));
      return;
    }
    setNewName('');
    setAddError(null);
    done(`Created “${tag.name}”.`);
  }

  /** Archive and Restore have no form to show an error in, so a failure shows as a message above the list. */
  async function change(next: Tag, text: string) {
    try {
      await saveTag(db, next);
      done(text);
    } catch (e) {
      setMessage({ text: saveFailureMessage(e), problem: true });
    }
  }

  const archive = (tag: Tag) =>
    change(archiveTag(tag, new Date().toISOString()), `Archived “${tag.name}”. Items keep it, and you can restore it below.`);
  const restore = (tag: Tag) => change(restoreTag(tag, new Date().toISOString()), `Restored “${tag.name}”.`);

  return (
    <div className="stack">
      {message && (
        <p className={message.problem ? 'notice warn' : 'notice'} role={message.problem ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}

      <ul className="card list">
        {system.map((tag) => (
          <li key={tag.id}>
            <div className="row">
              <span className="row-main">
                <span className="row-name">{tag.name}</span>
                <span className="row-sub muted small">Set by a trip’s switch · {usedBy(tag)}</span>
              </span>
              <span className="count">Fixed</span>
            </div>
          </li>
        ))}
        {activity.map((tag) => (
          <li key={tag.id}>
            <div className="row">
              <span className="row-main">
                <span className="row-name">{tag.name}</span>
                <span className="row-sub muted small">{usedBy(tag)}</span>
              </span>
              <button type="button" className="button secondary compact" aria-label={`Rename ${tag.name}`} onClick={() => setRenaming(tag)}>
                Rename
              </button>
              <button type="button" className="button secondary compact" aria-label={`Archive ${tag.name}`} onClick={() => void archive(tag)}>
                Archive
              </button>
            </div>
          </li>
        ))}
      </ul>
      {activity.length === 0 && <p className="muted">No activity tags yet. Add one below, such as Ski or Beach, and trips can use it.</p>}

      <form
        className="card stack"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <label className="field">
          <span className="field-label">New activity tag</span>
          <input
            className="input"
            type="text"
            value={newName}
            maxLength={MAX_TAG_NAME_LENGTH + 10}
            placeholder="For example, Hiking"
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
          Add tag
        </button>
      </form>

      {archived.length > 0 && (
        <>
          <h3 className="group-title">Archived tags</h3>
          <ul className="card list">
            {archived.map((tag) => (
              <li key={tag.id}>
                <div className="row">
                  <span className="row-main">
                    <span className="row-name">{tag.name}</span>
                    <span className="row-sub muted small">{usedBy(tag)}</span>
                  </span>
                  <button type="button" className="button secondary compact" aria-label={`Restore ${tag.name}`} onClick={() => void restore(tag)}>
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
          tag={renaming}
          tags={tags}
          onClose={() => setRenaming(null)}
          onSave={async (name) => {
            await saveTag(db, renameTag(renaming, name, new Date().toISOString()));
            done(`Renamed to “${name.trim()}”.`);
            setRenaming(null);
          }}
        />
      )}
    </div>
  );
}

function RenameSheet({
  tag,
  tags,
  onSave,
  onClose,
}: {
  tag: Tag;
  tags: readonly Tag[];
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(tag.name);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const problem = validateTagName(name, tags, tag.id);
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
    <Sheet title="Rename tag" onClose={onClose}>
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
