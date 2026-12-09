// The trip's Tasks tab (SPEC.md, Screens, and "Tasks in phase 6"): a done-of-total
// count, Add task, and the live tasks with a tick. Tapping a task's circle ticks
// it (rule 3). Tapping the task opens a sheet to rename or remove it. The count
// covers tasks only and is never part of the packed count (rule 9).
import { useState } from 'react';
import { db } from '../db/db';
import type { Tag, TaskTemplate, TripTask } from '../db/types';
import { taskCount } from '../rules/tripTasks';
import { setTaskDone } from '../trips/taskStore';
import { AddTaskSheet } from './AddTaskSheet';
import { TripTaskSheet } from './TripTaskSheet';

export function TasksTab({
  tripId,
  tasks,
  allTasks,
  templates,
  tags,
}: {
  tripId: string;
  /** The trip's live tasks, in order. */
  tasks: TripTask[];
  /** All of the trip's tasks, deleted ones included, so Add task can offer ones removed earlier. */
  allTasks: TripTask[];
  templates: TaskTemplate[];
  tags: Tag[];
}) {
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; problem: boolean } | null>(null);

  const count = taskCount(tasks);
  const openTask = openId ? tasks.find((t) => t.id === openId) : undefined;

  async function toggle(task: TripTask) {
    try {
      await setTaskDone(db, task.id, !task.done, new Date().toISOString());
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : String(e), problem: true });
    }
  }

  return (
    <>
      {notice && (
        <p className={notice.problem ? 'notice warn' : 'notice'} role={notice.problem ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}

      <div className="card-row">
        <span className="strong">
          {count.done} of {count.total} done
        </span>
      </div>

      <button type="button" className="button primary" onClick={() => setAdding(true)}>
        Add task
      </button>

      {tasks.length === 0 ? (
        <div className="card">
          <p className="muted">No tasks on this trip. Add one from the library, or make up a one-off.</p>
        </div>
      ) : (
        <ul className="card list">
          {tasks.map((task) => (
            <li key={task.id}>
              <div className="line">
                <button
                  type="button"
                  className="tick"
                  role="checkbox"
                  aria-checked={task.done}
                  aria-label={`${task.name}, ${task.done ? 'done' : 'not done'}`}
                  onClick={() => void toggle(task)}
                >
                  <span className="check" data-on={task.done} aria-hidden="true">
                    {task.done ? '✓' : ''}
                  </span>
                </button>
                <button type="button" className="row" onClick={() => setOpenId(task.id)}>
                  <span className="row-main">
                    <span className="row-name" data-done={task.done}>
                      {task.name}
                    </span>
                  </span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {adding && <AddTaskSheet tripId={tripId} templates={templates} tasks={allTasks} tags={tags} onClose={() => setAdding(false)} />}

      {openTask && (
        <TripTaskSheet
          key={openTask.id}
          task={openTask}
          onRemoved={(removed) => {
            setOpenId(null);
            setNotice({
              text: removed.templateId === null ? `Removed “${removed.name}”.` : `Removed “${removed.name}”. You can add it back from Add task.`,
              problem: false,
            });
          }}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}
