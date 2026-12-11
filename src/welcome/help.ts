// Which help page the Help button opens (SPEC.md, "Help", and rule 24). It is
// worked out from the tab and the place within the Trips tab, which App already
// holds, so every screen shares one answer and none has to say its own.
import type { TabId } from '../components/TabBar';
import type { TripsRoute } from '../screens/tripsRoute';
import type { HelpTopic } from './welcome';

/**
 * The help topic for the screen on show, or null for a screen with no topic of
 * its own, which opens the first page. Archived views and the import screens are
 * part of their tab, so they open its page.
 */
export function helpTopicFor(tab: TabId, route: TripsRoute): HelpTopic | null {
  switch (tab) {
    case 'masterfile':
      return 'masterfile';
    case 'tasks':
      return 'occasions';
    case 'settings':
      return 'backup';
    case 'trips':
      switch (route.name) {
        case 'list':
        case 'new':
        case 'edit':
          return 'trips';
        case 'add':
          return 'packing';
        case 'trip':
          return route.tab === 'packing' || route.tab === 'bags' ? 'packing' : 'occasions';
        case 'occasion-item':
          return 'occasions';
      }
  }
}
