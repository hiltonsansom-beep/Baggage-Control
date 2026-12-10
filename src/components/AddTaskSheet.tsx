// Add task (SPEC.md, "Tasks in phase 6" and phase 8): a Removed earlier list of
// removed library tasks and removed one-off tasks (rule 19), the active library
// templates that are not on the trip, and a one-off task with a name. Tapping a
// row adds or restores it and the sheet stays open for more. Every task added
// here is touched from the moment it is added (rule 18) and a task removed
// earlier comes back as the same task; both are done by the store, not here.
import { useState } from 'react';
import { db } from '../db/db';
import type { Tag, TaskTemplate, TripTask } from '../db/types';
import { liveContext } from '../rules/context';
import { MAX_TASK_NAME_LENGTH, validateTaskName } from '../rules/taskTemplates';
import { addTaskView } from '../rules/tripTasks';
import { saveFailureMessage } from '../storage/errors';
import { describeAddTaskEmpty, describeTaskAdded } from '../trips/format';
import { addTasksToTrip, type AddTasksInput } from '../trips/taskStore';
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

  const view = addTaskView(templates, tasks);
  const empty = describeAddTaskEmpty(
    view,
    templates.some((t) => t.deletedAt === null && !t.archived),
  );
  const tagName = new Map(tags.map((t) => [t.id, t.name]));
  const tagsOf = (template: TaskTemplate) =>
    template.tagIds.length === 0 ? 'Every trip' : template.tagIds.map((id) => tagName.get(id) ?? 'Unknown tag').join(' · ');

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(saveFailureMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /** Adds one task, or brings one back, and says which it was. */
  function add(name: string, input: AddTasksInput) {
    void run(async () => {
      const counts = await addTasksToTrip(db, tripId, input, liveContext());
      setNotice(describeTaskAdded(name, counts.revived > 0));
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
      setNotice(describeTaskAdded(name, false));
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
        <h3>Removed earlier</h3>
        {empty.removed ? (
          <p className="muted">{empty.removed}</p>
        ) : (
          <ul className="choice-list">
            {view.removed.map((entry) => (
              <li key={`${entry.kind}:${entry.id}`}>
                <button
                  type="button"
                  className="choice"
                  disabled={busy}
                  onClick={() =>
                    add(entry.name, entry.kind === 'template' ? { templateIds: [entry.id] } : { templateIds: [], taskIds: [entry.id] })
                  }
                >
                  <span className="row-main">
                    <span className="row-name">{entry.name}</span>
                    <span className="row-sub muted small">{entry.template ? tagsOf(entry.template) : 'One-off task'}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="stack">
        <h3>From the library</h3>
        {empty.fromLibrary ? (
          <p className="muted">{empty.fromLibrary}</p>
        ) : (
          <ul className="choice-list">
            {view.fromLibrary.map((template) => (
              <li key={template.id}>
                <button type="button" className="choice" disabled={busy} onClick={() => add(template.name, { templateIds: [template.id] })}>
                  <span className="row-main">
                    <span className="row-name">{template.name}</span>
                    <span className="row-sub muted small">{tagsOf(template)}</span>
                  </span>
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
