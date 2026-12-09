import { useState } from 'react';
import { TabBar, type TabId } from './components/TabBar';
import { MasterfileScreen } from './screens/MasterfileScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { TaskLibraryScreen } from './screens/TaskLibraryScreen';
import { TripsScreen } from './screens/TripsScreen';
import './App.css';

export function App() {
  const [tab, setTab] = useState<TabId>('trips');
  return (
    <div className="app">
      <main className="screen">
        {tab === 'trips' && <TripsScreen />}
        {tab === 'masterfile' && <MasterfileScreen />}
        {tab === 'tasks' && <TaskLibraryScreen />}
        {tab === 'settings' && <SettingsScreen />}
      </main>
      <TabBar current={tab} onSelect={setTab} />
    </div>
  );
}
