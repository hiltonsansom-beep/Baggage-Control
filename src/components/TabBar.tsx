// The bottom bar from SPEC.md, Navigation: Trips, Masterfile, Task library, Settings.

export type TabId = 'trips' | 'masterfile' | 'tasks' | 'settings';

const TABS: { id: TabId; label: string }[] = [
  { id: 'trips', label: 'Trips' },
  { id: 'masterfile', label: 'Masterfile' },
  { id: 'tasks', label: 'Task library' },
  { id: 'settings', label: 'Settings' },
];

export function TabBar({ current, onSelect }: { current: TabId; onSelect: (tab: TabId) => void }) {
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          className="tab"
          aria-current={tab.id === current ? 'page' : undefined}
          onClick={() => onSelect(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </nav>
  );
}
