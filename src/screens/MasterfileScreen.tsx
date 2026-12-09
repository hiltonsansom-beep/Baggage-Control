// Phase 1: an import prompt when the database is empty, otherwise a plain list
// of items grouped by category. The full Masterfile screen comes in phase 2.
import { useLiveQuery } from 'dexie-react-hooks';
import { ImportBackup } from '../components/ImportBackup';
import { db } from '../db/db';
import type { Category, MasterItem } from '../db/types';
import { isLive } from '../rules/context';

interface Group {
  category: Category;
  items: MasterItem[];
}

async function loadMasterfile() {
  const [categories, items] = await Promise.all([db.categories.toArray(), db.masterItems.toArray()]);
  const liveCategories = categories.filter(isLive).sort((a, b) => a.order - b.order);
  const liveItems = items.filter(isLive);
  const active = liveItems
    .filter((m) => !m.archived)
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  const groups: Group[] = liveCategories.map((category) => ({
    category,
    items: active.filter((m) => m.categoryId === category.id),
  }));
  return {
    groups,
    activeCount: active.length,
    archivedCount: liveItems.length - active.length,
    categoryCount: liveCategories.length,
  };
}

export function MasterfileScreen() {
  const isEmpty = useLiveQuery(() => db.isEmpty(), []);
  const data = useLiveQuery(loadMasterfile, []);

  if (isEmpty === undefined || data === undefined) return null;

  if (isEmpty) {
    return (
      <>
        <header className="screen-header">
          <h1>Masterfile</h1>
        </header>
        <div className="card stack">
          <h2>Nothing here yet</h2>
          <p className="muted">
            Import your seed.json file to bring in your items, categories and tags. It stays on this
            phone.
          </p>
          <ImportBackup chooseLabel="Import seed.json" />
        </div>
      </>
    );
  }

  return (
    <>
      <header className="screen-header">
        <h1>Masterfile</h1>
        <p className="muted">
          {data.activeCount} {data.activeCount === 1 ? 'item' : 'items'} in {data.categoryCount}{' '}
          {data.categoryCount === 1 ? 'category' : 'categories'}
          {data.archivedCount > 0 && `, plus ${data.archivedCount} archived`}
        </p>
      </header>
      {data.groups.map(({ category, items }) => (
        <section key={category.id} className="group">
          <h2 className="group-title">
            {category.name} <span className="count">{items.length}</span>
          </h2>
          {items.length > 0 ? (
            <ul className="card list">
              {items.map((item) => (
                <li key={item.id}>{item.name}</li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Nothing in this category.</p>
          )}
        </section>
      ))}
    </>
  );
}
