// Checks at launch that the database opens, and shows the error screen if it does
// not (SPEC.md, "Load errors in Housekeeping"). The app is rendered meanwhile, so
// there is no wait. This is needed because a screen's live query never reports a
// database that will not open (see databaseOpens), so the error boundary cannot
// catch that case by itself. A database still opening after 10 seconds counts as
// not opening (SPEC.md, "Friend-ready"), so an empty app never waits for ever.
import { useEffect, useState, type ReactNode } from 'react';
import { db } from '../db/db';
import { databaseOpens } from '../errors/loadFailure';
import { ErrorScreen } from './ErrorScreen';

export function DatabaseGate({ children }: { children: ReactNode }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    databaseOpens(db).then((ok) => {
      if (active && !ok) setFailed(true);
    });
    return () => {
      active = false;
    };
  }, []);

  return failed ? <ErrorScreen /> : children;
}
