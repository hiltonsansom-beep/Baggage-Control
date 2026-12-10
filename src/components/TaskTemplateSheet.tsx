// Add or edit a task template in the Task library: a name and tags. Tags are
// the two system tags and the active activity tags, as for master items. Archive
// lives here, in the edit sheet. Used from the Task library screen.
import { useState } from 'react';
import type { Tag, TaskTemplate } from '../db/types';
import {
  draftFromTemplate,
  emptyTemplateDraft,
  MAX_TASK_NAME_LENGTH,
  validateTemplateDraft,
  type TaskTemplateDraft,
} from '../rules/taskTemplates';
import { saveFailureMessage } from '../storage/errors';
import { Sheet } from './Sheet';

export function TaskTemplateSheet({
  template,
  tags,
  onSave,
  onArchive,
  onClose,
}: {
  /** The template being edited, or null when adding. */
  template: TaskTemplate | null;
  /** Tags the user can pick: the system tags and the active activity tags. */
  tags: readonly Tag[];
  onSave: (draft: TaskTemplateDraft) => Promise<void>;
  onArchive?: () => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<TaskTemplateDraft>(() => (template ? draftFromTemplate(template) : emptyTemplateDraft()));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // A template may carry a tag that has since been archived. Show it, labelled, so it can be removed.
  const pickable = new Set(tags.map((t) => t.id));
  const carriedButHidden = (template?.tagIds ?? []).filter((id) => !pickable.has(id));

  const toggleTag = (id: string) => {
    setDraft((d) => ({ ...d, tagIds: d.tagIds.includes(id) ? d.tagIds.filter((t) => t !== id) : [...d.tagIds, id] }));
    setError(null);
  };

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
    const problem = validateTemplateDraft(draft);
    if (problem) {
      setError(problem);
      return;
    }
    void run(() => onSave(draft));
  }

  return (
    <Sheet title={template ? 'Edit task' : 'Add task'} onClose={onClose}>
      <form
        className="stack"
        noValidate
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
            maxLength={MAX_TASK_NAME_LENGTH}
            placeholder="For example, Book airport parking"
            autoFocus={!template}
            autoCapitalize="sentences"
            onChange={(e) => {
              setDraft((d) => ({ ...d, name: e.target.value }));
              setError(null);
            }}
          />
        </label>

        <fieldset className="field">
          <legend className="field-label">Tags</legend>
          <div className="chips">
            {tags.map((t) => (
              <button key={t.id} type="button" className="chip-toggle" aria-pressed={draft.tagIds.includes(t.id)} onClick={() => toggleTag(t.id)}>
                {t.name}
              </button>
            ))}
            {carriedButHidden.map((id) => (
              <button key={id} type="button" className="chip-toggle" aria-pressed={draft.tagIds.includes(id)} onClick={() => toggleTag(id)}>
                Archived tag
              </button>
            ))}
          </div>
          <p className="muted small">A task with no tags suits every trip. With tags, it joins trips that share at least one.</p>
        </fieldset>

        {error && (
          <p className="notice warn" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="button primary" disabled={busy}>
          {template ? 'Save changes' : 'Add task'}
        </button>
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        {template && onArchive && (
          <button type="button" className="button secondary warn-text" onClick={() => void run(onArchive)} disabled={busy}>
            Archive task
          </button>
        )}
      </form>
    </Sheet>
  );
}
