// The Help button (SPEC.md, "Help", and rule 24): a question mark at the top right
// of every full screen. It opens the help tour at the page for the screen on show.
// App knows which screen that is (src/welcome/help.ts) and provides what to do;
// the button only asks. It sits in ScreenHeader, so no screen has to place it.
import { createContext, useContext } from 'react';

/** Opens the help tour at the page for the screen on show. Provided by App. */
export const HelpContext = createContext<(() => void) | null>(null);

export function HelpButton() {
  const openHelp = useContext(HelpContext);
  return (
    <button type="button" className="help-button" aria-label="Help" onClick={() => openHelp?.()}>
      <span aria-hidden="true">?</span>
    </button>
  );
}
