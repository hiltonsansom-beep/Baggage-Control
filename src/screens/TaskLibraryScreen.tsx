// The Task library (SPEC.md, Screens, and "Tasks in phase 6"): task templates
// with their tags, in order. Add, edit and archive, with an archived view and
// restore. All decisions live in src/rules/taskTemplates.ts and
// src/trips/taskStore.ts; this file only arranges them on screen.
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { ScreenHeader } from '../components/ScreenHeader';
import { TaskTemplateSheet } from '../components/TaskTemplateSheet';
import { db } from '../db/db';
import type { TaskTemplate } from '../db/types';
import { selectableTags } from '../masterfile/tagManagement';
import { liveContext } from '../rules/context';
import { activeTemplates, archivedTemplates, type TaskTemplateDraft } from '../rules/taskTemplates';
import { saveFailureMessage } from '../storage/errors';
import { plural } from '../trips/format';
import { addTaskTemplate, archiveTaskTemplate, restoreTaskTemplate, saveTaskTemplate } from '../trips/taskStore';

type View = 'active' | 'archived';
type Editor = { mode: 'add' } | { mode: 'edit'; id: string } | null;

async function loadLibrary() {
  const [templates, tags] = await Promise.all([db.taskTemplates.toArray(), db.tags.toArray()]);
  return { templates, tags };
}

export function TaskLibraryScreen() {
  const data = useLiveQuery(loadLibrary, []);
  const [view, setView] = useState<View>('active');
  const [editor, setEditor] = useState<Editor>(null);
  const [message, setMessage] = useState<{ text: string; problem: boolean } | null>(null);

  if (!data) return null;
  const active = activeTemplates(data.templates);
  const archived = archivedTemplates(data.templates);
  const shown = view === 'active' ? active : archived;
  const pickableTags = selectableTags(data.tags);
  const tagName = new Map(data.tags.map((t) => [t.id, t.name]));
  const editing = editor?.mode === 'edit' ? active.find((t) => t.id === editor.id) ?? null : null;

  const subline = (template: TaskTemplate) =>
    template.tagIds.length === 0 ? 'Every trip' : template.tagIds.map((id) => tagName.get(id) ?? 'Unknown tag').join(' · ');

  async function saveEditor(draft: TaskTemplateDraft) {
    if (editor?.mode === 'edit' && editing) {
      await saveTaskTemplate(db, editing.id, draft, new Date().toISOString());
      setMessage({ text: `Saved “${draft.name.trim()}”.`, problem: false });
    } else {
      await addTaskTemplate(db, draft, liveContext());
      setMessage({ text: `Added “${draft.name.trim()}”.`, problem: false });
    }
    setEditor(null);
  }

  async function archiveEditing() {
    if (!editing) return;
    await archiveTaskTemplate(db, editing.id, new Date().toISOString());
    setMessage({ text: `Archived “${editing.name}”. You can restore it from the archived view.`, problem: false });
    setEditor(null);
  }

  async function restore(template: TaskTemplate) {
    try {
      await restoreTaskTemplate(db, template.id, new Date().toISOString());
      setMessage({ text: `Restored “${template.name}”.`, problem: false });
    } catch (e) {
      setMessage({ text: saveFailureMessage(e), problem: true });
    }
  }

  return (
    <>
      <ScreenHeader>
        <h1>{view === 'active' ? 'Task library' : 'Archived tasks'}</h1>
        <p className="muted">
          {view === 'active' ? plural(active.length, 'task', 'tasks') : plural(archived.length, 'archived task', 'archived tasks')}
        </p>
      </ScreenHeader>

      {message && (
        <p className={message.problem ? 'notice warn' : 'notice'} role={message.problem ? 'alert' : 'status'}>
          {message.text}
        </p>
      )}

      <div className="button-row">
        {view === 'active' ? (
          <>
            <button type="button" className="button primary" onClick={() => setEditor({ mode: 'add' })}>
              Add task
            </button>
            <button type="button" className="button secondary" onClick={() => setView('archived')}>
              Archived{archived.length > 0 ? ` (${archived.length})` : ''}
            </button>
          </>
        ) : (
          <button type="button" className="button secondary" onClick={() => setView('active')}>
            Back to tasks
          </button>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="card">
          <p className="muted">
            {view === 'active'
              ? 'No tasks yet. Add one and every new trip it suits will remember it for you.'
              : 'Nothing archived. Every task is still in rotation.'}
          </p>
        </div>
      ) : (
        <ul className="card list">
          {shown.map((template) => (
            <li key={template.id}>
              {view === 'archived' ? (
                <div className="row">
                  <span className="row-main">
                    <span className="row-name">{template.name}</span>
                    <span className="row-sub muted small">{subline(template)}</span>
                  </span>
                  <button type="button" className="button secondary compact" aria-label={`Restore ${template.name}`} onClick={() => void restore(template)}>
                    Restore
                  </button>
                </div>
              ) : (
                <button type="button" className="row" onClick={() => setEditor({ mode: 'edit', id: template.id })}>
                  <span className="row-main">
                    <span className="row-name">{template.name}</span>
                    <span className="row-sub muted small">{subline(template)}</span>
                  </span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {editor && (editor.mode === 'add' || editing) && (
        <TaskTemplateSheet
          key={editor.mode === 'edit' ? editor.id : 'add'}
          template={editing}
          tags={pickableTags}
          onSave={saveEditor}
          onArchive={editing ? archiveEditing : undefined}
          onClose={() => setEditor(null)}
        />
      )}
    </>
  );
}
