import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useState } from 'react';
import { TabBar, type TabId } from './components/TabBar';
import { UpdateBanner } from './components/UpdateBanner';
import { WelcomeScreen } from './components/WelcomeScreen';
import { db } from './db/db';
import type { Updates } from './pwa/updates';
import { MasterfileScreen } from './screens/MasterfileScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { TaskLibraryScreen } from './screens/TaskLibraryScreen';
import { TripsScreen } from './screens/TripsScreen';
import { TRIPS_HOME, type TripsRoute } from './screens/tripsRoute';
import {
  chooseWelcomeStart,
  lastPageOffer,
  offerWhenReopened,
  readWelcomeDone,
  recordWelcomeDone,
  shouldShowWelcomeAtLaunch,
  type LastPageOffer,
  type WelcomeChoice,
} from './welcome/welcome';
import './App.css';

/**
 * The welcome screen (SPEC.md, "Friend-ready"): 'checking' while the launch check
 * waits to learn whether the phone holds data, 'closed', or open with what its
 * last page offers.
 */
type Welcome = 'checking' | 'closed' | { offer: LastPageOffer };

export function App({ updates }: { updates: Updates }) {
  const [tab, setTab] = useState<TabId>('trips');
  // Kept here so leaving the Trips tab and coming back returns you to the same place.
  const [tripsRoute, setTripsRoute] = useState<TripsRoute>(TRIPS_HOME);
  // Set by the welcome screen's Import a backup, so Settings opens at the import screen.
  const [settingsImport, setSettingsImport] = useState(false);
  const isEmpty = useLiveQuery(() => db.isEmpty(), []);
  // Completed earlier, so it never shows at launch and there is nothing to wait for.
  const [welcome, setWelcome] = useState<Welcome>(() => (readWelcomeDone() ? 'closed' : 'checking'));

  // At launch: shown when the phone holds no data and the welcome screen has not been completed.
  useEffect(() => {
    if (welcome !== 'checking' || isEmpty === undefined) return;
    setWelcome(shouldShowWelcomeAtLaunch(isEmpty, readWelcomeDone()) ? { offer: lastPageOffer(!isEmpty) } : 'closed');
  }, [welcome, isEmpty]);

  const goTrips = useCallback((route: TripsRoute) => {
    setTripsRoute(route);
    window.scrollTo(0, 0);
  }, []);

  function selectTab(next: TabId) {
    setSettingsImport(false);
    setTab(next);
  }

  /** From Settings. Rule 21: the choices only while the phone holds no data. Until that is known, only Done. */
  function openWelcome() {
    setSettingsImport(false);
    setWelcome({ offer: offerWhenReopened(isEmpty) });
  }

  /** Skip or Done. */
  function closeWelcome() {
    recordWelcomeDone();
    setWelcome('closed');
    window.scrollTo(0, 0);
  }

  async function chooseStart(choice: WelcomeChoice) {
    const outcome = await chooseWelcomeStart(choice, db);
    if (outcome.kind === 'phoneHasData') {
      // Rule 21: data arrived some other way, so nothing was written and only Done is offered.
      setWelcome({ offer: 'done' });
      return;
    }
    setSettingsImport(outcome.importScreen);
    setTab(outcome.tab);
    setWelcome('closed');
    window.scrollTo(0, 0);
  }

  // Until the launch check knows whether the phone holds data, show nothing rather than a screen that may vanish.
  if (welcome === 'checking') return null;

  if (welcome !== 'closed') {
    return (
      <div className="app">
        <main className="screen welcome-screen">
          <UpdateBanner updates={updates} />
          <WelcomeScreen offer={welcome.offer} onChoose={chooseStart} onClose={closeWelcome} />
        </main>
      </div>
    );
  }

  return (
    <div className="app">
      <main className="screen">
        <UpdateBanner updates={updates} />
        {tab === 'trips' && <TripsScreen route={tripsRoute} go={goTrips} />}
        {tab === 'masterfile' && <MasterfileScreen />}
        {tab === 'tasks' && <TaskLibraryScreen />}
        {tab === 'settings' && (
          <SettingsScreen startWithImport={settingsImport} onOpenWelcome={openWelcome} />
        )}
      </main>
      <TabBar current={tab} onSelect={selectTab} />
    </div>
  );
}
