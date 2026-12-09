// Where the user is within the Trips tab. Held by App so that switching to
// another tab and back does not lose your place.

export type TripTab = 'packing' | 'bags' | 'occasions' | 'tasks';

export type TripsRoute =
  | { name: 'list' }
  | { name: 'new' }
  | { name: 'trip'; id: string; tab: TripTab; message?: string }
  | { name: 'edit'; id: string }
  | { name: 'add'; id: string }
  | { name: 'occasion-item'; id: string; occasionId: string };

export const TRIPS_HOME: TripsRoute = { name: 'list' };
