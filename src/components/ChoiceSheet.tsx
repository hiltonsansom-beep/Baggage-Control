// A sheet with a list of choices, used by bulk edit to pick a tag or a category.
import { Sheet } from './Sheet';

export interface Choice {
  id: string;
  label: string;
  /** Small text after the label, such as a count. */
  detail?: string;
}

export function ChoiceSheet({
  title,
  choices,
  emptyMessage,
  onChoose,
  onClose,
}: {
  title: string;
  choices: readonly Choice[];
  emptyMessage: string;
  onChoose: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      {choices.length === 0 ? (
        <p className="muted">{emptyMessage}</p>
      ) : (
        <ul className="choice-list">
          {choices.map((c) => (
            <li key={c.id}>
              <button type="button" className="choice" onClick={() => onChoose(c.id)}>
                <span>{c.label}</span>
                {c.detail && <span className="count">{c.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="button secondary" onClick={onClose}>
        Cancel
      </button>
    </Sheet>
  );
}
