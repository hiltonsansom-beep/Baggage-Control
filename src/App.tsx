import { useCallback, useState } from 'react';
import { TabBar, type TabId } from './components/TabBar';
import { UpdateBanner } from './components/UpdateBanner';
import type { Updates } from './pwa/updates';
import { MasterfileScreen } from './screens/MasterfileScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { TaskLibraryScreen } from './screens/TaskLibraryScreen';
import { TripsScreen } from './screens/TripsScreen';
import { TRIPS_HOME, type TripsRoute } from './screens/tripsRoute';
import './App.css';

export function App({ updates }: { updates: Updates }) {
  const [tab, setTab] = useState<TabId>('trips');
  // Kept here so leaving the Trips tab and coming back returns you to the same place.
  const [tripsRoute, setTripsRoute] = useState<TripsRoute>(TRIPS_HOME);
  const goTrips = useCallback((route: TripsRoute) => {
    setTripsRoute(route);
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="app">
      <main className="screen">
        <UpdateBanner updates={updates} />
        {tab === 'trips' && <TripsScreen route={tripsRoute} go={goTrips} />}
        {tab === 'masterfile' && <MasterfileScreen />}
        {tab === 'tasks' && <TaskLibraryScreen />}
        {tab === 'settings' && <SettingsScreen />}
      </main>
      <TabBar current={tab} onSelect={setTab} />
    </div>
  );
}
