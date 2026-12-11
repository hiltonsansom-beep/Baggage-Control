import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { HelpContext } from './components/HelpButton';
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
import { helpTopicFor } from './welcome/help';
import {
  chooseWelcomeStart,
  lastPageOffer,
  offerWhenReopened,
  readWelcomeDone,
  recordWelcomeDone,
  shouldShowWelcomeAtLaunch,
  startPageIndex,
  tourPages,
  type HelpTopic,
  type LastPageOffer,
  type TourMode,
  type WelcomeChoice,
} from './welcome/welcome';
import './App.css';

/**
 * The welcome screen and the help tour (SPEC.md, "Friend-ready" and "Help"): 'checking'
 * while the launch check waits to learn whether the phone holds data, 'closed', or open
 * with its mode, what its last page offers and the topic of the page it opens at.
 */
type Welcome = 'checking' | 'closed' | { mode: TourMode; offer: LastPageOffer; topic: HelpTopic | null };

export function App({ updates }: { updates: Updates }) {
  const [tab, setTab] = useState<TabId>('trips');
  // Kept here so leaving the Trips tab and coming back returns you to the same place.
  const [tripsRoute, setTripsRoute] = useState<TripsRoute>(TRIPS_HOME);
  // Set by the welcome screen's Import a backup, so Settings opens at the import screen.
  const [settingsImport, setSettingsImport] = useState(false);
  const isEmpty = useLiveQuery(() => db.isEmpty(), []);
  // Completed earlier, so it never shows at launch and there is nothing to wait for.
  const [welcome, setWelcome] = useState<Welcome>(() => (readWelcomeDone() ? 'closed' : 'checking'));
  // Where the page was scrolled to when the help tour opened, so Close puts it back.
  const scrolledTo = useRef(0);
  // Changed when a start choice finishes, so the app starts afresh, as it did when the welcome screen replaced it.
  const [appKey, setAppKey] = useState(0);

  // At launch: shown when the phone holds no data and the welcome screen has not been completed.
  useEffect(() => {
    if (welcome !== 'checking' || isEmpty === undefined) return;
    setWelcome(
      shouldShowWelcomeAtLaunch(isEmpty, readWelcomeDone())
        ? { mode: 'launch', offer: lastPageOffer(!isEmpty), topic: null }
        : 'closed',
    );
  }, [welcome, isEmpty]);

  const touring = welcome !== 'checking' && welcome !== 'closed';
  // A tour starts at the top. When it closes, the screen under a help tour is put back where it was.
  useEffect(() => {
    window.scrollTo(0, touring ? 0 : scrolledTo.current);
  }, [touring]);

  const goTrips = useCallback((route: TripsRoute) => {
    setTripsRoute(route);
    window.scrollTo(0, 0);
  }, []);

  function selectTab(next: TabId) {
    setSettingsImport(false);
    setTab(next);
  }

  /**
   * The Help button, and How Baggage Control works in Settings (with no topic, so the first page).
   * Rule 21: the choices only while the phone holds no data. Until that is known, only Done.
   */
  function openHelp(topic: HelpTopic | null) {
    setSettingsImport(false);
    scrolledTo.current = window.scrollY;
    setWelcome({ mode: 'help', offer: offerWhenReopened(isEmpty), topic });
  }

  /** Skip or Done: the welcome screen is completed. */
  function finishWelcome() {
    recordWelcomeDone();
    setWelcome('closed');
  }

  /** Close, in the help tour: back to the screen it was opened from, with nothing changed or recorded. */
  function closeHelp() {
    setWelcome('closed');
  }

  async function chooseStart(choice: WelcomeChoice) {
    const outcome = await chooseWelcomeStart(choice, db);
    if (outcome.kind === 'phoneHasData') {
      // Rule 21: data arrived some other way, so nothing was written and only Done is offered.
      setWelcome((current) => (current === 'checking' || current === 'closed' ? current : { ...current, offer: 'done' }));
      return;
    }
    setSettingsImport(outcome.importScreen);
    setTab(outcome.tab);
    scrolledTo.current = 0;
    setAppKey((key) => key + 1);
    setWelcome('closed');
  }

  // Until the launch check knows whether the phone holds data, show nothing rather than a screen that may vanish.
  if (welcome === 'checking') return null;

  const tour = welcome === 'closed' ? null : welcome;
  const tourScreen = tour && (
    <div className="app">
      <main className="screen welcome-screen">
        <UpdateBanner updates={updates} />
        <WelcomeScreen
          mode={tour.mode}
          offer={tour.offer}
          startIndex={startPageIndex(tourPages(tour.mode, tour.offer), tour.topic)}
          onChoose={chooseStart}
          onFinish={finishWelcome}
          onClose={closeHelp}
        />
      </main>
    </div>
  );

  // The first-launch tour is shown in place of the app, as before. The help tour is shown over an app that stays
  // loaded but hidden, so Close finds the screen as it was left: its search, filters, form entries and scroll.
  if (tour?.mode === 'launch') return tourScreen;

  return (
    <>
      <HelpContext.Provider value={() => openHelp(helpTopicFor(tab, tripsRoute))}>
        <div className="app" key={appKey} hidden={tour !== null}>
          <main className="screen">
            <UpdateBanner updates={updates} />
            {tab === 'trips' && <TripsScreen route={tripsRoute} go={goTrips} />}
            {tab === 'masterfile' && <MasterfileScreen />}
            {tab === 'tasks' && <TaskLibraryScreen />}
            {tab === 'settings' && (
              <SettingsScreen startWithImport={settingsImport} onOpenWelcome={() => openHelp(null)} />
            )}
          </main>
          <TabBar current={tab} onSelect={selectTab} />
        </div>
      </HelpContext.Provider>
      {tourScreen}
    </>
  );
}
