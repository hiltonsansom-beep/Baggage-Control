// The sheet for one trip task, opened by tapping it: rename it (which marks it
// touched if the name changed, rule 3) or remove it from the trip (sets
// deletedAt and removedByUser, with no confirmation, as in rule 5). The store
// makes those changes; this only collects the name.
import { useState } from 'react';
import { db } from '../db/db';
import type { TripTask } from '../db/types';
import { MAX_TASK_NAME_LENGTH, validateTaskName } from '../rules/taskTemplates';
import { removeTaskFromTrip, renameTask } from '../trips/taskStore';
import { Sheet } from './Sheet';

export function TripTaskSheet({
  task,
  onRemoved,
  onClose,
}: {
  task: TripTask;
  onRemoved: (task: TripTask) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(task.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  function save() {
    const problem = validateTaskName(name);
    if (problem) {
      setError(problem);
      return;
    }
    void run(async () => {
      await renameTask(db, task.id, name, new Date().toISOString());
      onClose();
    });
  }

  function remove() {
    void run(async () => {
      const removed = await removeTaskFromTrip(db, task.id, new Date().toISOString());
      onRemoved(removed);
    });
  }

  return (
    <Sheet title="Edit task" onClose={onClose}>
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
            value={name}
            maxLength={MAX_TASK_NAME_LENGTH}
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

        <button type="submit" className="button primary" disabled={busy}>
          Save changes
        </button>
        <button type="button" className="button secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="button secondary warn-text" onClick={remove} disabled={busy}>
          Remove task
        </button>
        <p className="muted small">
          {task.templateId === null
            ? 'This is a one-off task, so it cannot be added back once removed.'
            : 'You can add it back from Add task.'}
        </p>
      </form>
    </Sheet>
  );
}
