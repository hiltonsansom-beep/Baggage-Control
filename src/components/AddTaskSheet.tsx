// Add task (SPEC.md, "Tasks in phase 6"): the active library templates that are
// not on the trip, including ones removed earlier, and a one-off task with a
// name. Tapping a template adds it and the sheet stays open for more. Every task
// added here is touched from the moment it is added (rule 18) and a task removed
// earlier comes back as the same task; both are done by the store, not here.
import { useState } from 'react';
import { db } from '../db/db';
import type { Tag, TaskTemplate, TripTask } from '../db/types';
import { liveContext } from '../rules/context';
import { MAX_TASK_NAME_LENGTH, validateTaskName } from '../rules/taskTemplates';
import { addableTemplates } from '../rules/tripTasks';
import { addTasksToTrip } from '../trips/taskStore';
import { Sheet } from './Sheet';

export function AddTaskSheet({
  tripId,
  templates,
  tasks,
  tags,
  onClose,
}: {
  tripId: string;
  /** Every task template. The sheet works out which ones can be added. */
  templates: readonly TaskTemplate[];
  /** All of the trip's tasks, deleted ones included. */
  tasks: readonly TripTask[];
  tags: readonly Tag[];
  onClose: () => void;
}) {
  const [oneOff, setOneOff] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const addable = addableTemplates(templates, tasks);
  const tagName = new Map(tags.map((t) => [t.id, t.name]));
  const tagsOf = (template: TaskTemplate) =>
    template.tagIds.length === 0 ? 'Every trip' : template.tagIds.map((id) => tagName.get(id) ?? 'Unknown tag').join(' · ');

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function addTemplate(template: TaskTemplate) {
    void run(async () => {
      await addTasksToTrip(db, tripId, { templateIds: [template.id] }, liveContext());
      setNotice(`Added “${template.name}”.`);
    });
  }

  function addOneOff() {
    const problem = validateTaskName(oneOff);
    if (problem) {
      setError(problem);
      return;
    }
    const name = oneOff.trim();
    void run(async () => {
      await addTasksToTrip(db, tripId, { templateIds: [], oneOffs: [name] }, liveContext());
      setOneOff('');
      setNotice(`Added “${name}”.`);
    });
  }

  return (
    <Sheet title="Add task" onClose={onClose}>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      <div className="stack">
        <h3>From the library</h3>
        {addable.length === 0 ? (
          <p className="muted">Everything in the library is already on this trip.</p>
        ) : (
          <ul className="choice-list">
            {addable.map(({ template, removedEarlier }) => (
              <li key={template.id}>
                <button type="button" className="choice" disabled={busy} onClick={() => addTemplate(template)}>
                  <span className="row-main">
                    <span className="row-name">{template.name}</span>
                    <span className="row-sub muted small">{tagsOf(template)}</span>
                  </span>
                  {removedEarlier && <span className="count">Removed earlier</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          addOneOff();
        }}
      >
        <h3>One-off task</h3>
        <label className="field">
          <span className="field-label">Name</span>
          <input
            className="input"
            type="text"
            value={oneOff}
            maxLength={MAX_TASK_NAME_LENGTH}
            placeholder="For example, Print the tickets"
            autoCapitalize="sentences"
            onChange={(e) => {
              setOneOff(e.target.value);
              setError(null);
            }}
          />
        </label>
        <button type="submit" className="button secondary" disabled={busy}>
          Add one-off task
        </button>
      </form>

      {error && (
        <p className="notice warn" role="alert">
          {error}
        </p>
      )}

      <button type="button" className="button primary" onClick={onClose}>
        Done
      </button>
    </Sheet>
  );
}
