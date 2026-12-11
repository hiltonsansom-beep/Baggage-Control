// The welcome screen and the help tour (SPEC.md, "Friend-ready" and "Help"): short
// pages, each with an illustration, a title and one or two sentences. Next goes on,
// Back goes back (every page but the first), and Close leaves the help tour. At first
// launch Skip does what Close does for the help tour. On a phone with no data the
// last page offers three ways to start; otherwise only Done (rule 21).
// The pages, the buttons on each and the choices are in src/welcome/welcome.ts;
// this file shows them.
import { useEffect, useId, useRef, useState } from 'react';
import { saveFailureMessage } from '../storage/errors';
import { Illustration } from '../welcome/illustrations';
import {
  lastPageActions,
  tourButtons,
  tourPages,
  type LastPageOffer,
  type TourMode,
  type WelcomeChoice,
} from '../welcome/welcome';

export function WelcomeScreen({
  mode,
  offer,
  startIndex = 0,
  onChoose,
  onFinish,
  onClose,
}: {
  /** First launch (Skip) or the help tour (Close). Both show the same ten pages. */
  mode: TourMode;
  /** What the last page offers, fixed when the screen opens. */
  offer: LastPageOffer;
  /** The page the tour opens at: the page for the screen the Help button was on. */
  startIndex?: number;
  /** One of the three choices. A failure throws, and its message shows on the page. */
  onChoose: (choice: WelcomeChoice) => Promise<void>;
  /** Skip or Done: the welcome screen is completed. */
  onFinish: () => void;
  /** Close, in the help tour: leave it, changing nothing. */
  onClose: () => void;
}) {
  const pages = tourPages(offer);
  const [index, setIndex] = useState(startIndex);
  // The choice being carried out, if any.
  const [busy, setBusy] = useState<WelcomeChoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);

  // Each new page starts at the top, and a screen reader moves to its title.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    title.current?.focus();
  }, [index]);

  const page = pages[index];
  const buttons = tourButtons(mode, index, pages.length);

  async function choose(choice: WelcomeChoice) {
    setBusy(choice);
    setError(null);
    try {
      await onChoose(choice);
    } catch (e) {
      setError(saveFailureMessage(e));
    }
    setBusy(null);
  }

  return (
    <section className="welcome" aria-labelledby={titleId}>
      {/* Back, the page number and Close share one row, so a page is only a row taller than it would be without them. */}
      <div className="welcome-nav">
        {buttons.back ? (
          <button type="button" className="button secondary compact" disabled={busy !== null} onClick={() => setIndex(index - 1)}>
            Back
          </button>
        ) : (
          <span />
        )}
        <p className="muted small">
          {index + 1} of {pages.length}
        </p>
        {buttons.close ? (
          <button type="button" className="button secondary compact" disabled={busy !== null} onClick={onClose}>
            Close
          </button>
        ) : (
          <span />
        )}
      </div>
      <Illustration name={page.illustration} />
      <header className="screen-header">
        <h1 id={titleId} ref={title} tabIndex={-1}>
          {page.title}
        </h1>
      </header>
      <p>{page.text}</p>

      {error && (
        <p className="notice warn" role="alert">
          {error}
        </p>
      )}

      <div className="stack">
        {buttons.next && (
          <button type="button" className="button primary" onClick={() => setIndex(index + 1)}>
            Next
          </button>
        )}
        {buttons.skip && (
          <button type="button" className="button secondary" onClick={onFinish}>
            Skip
          </button>
        )}
        {/* Rule 21: the three choices on a phone with no data, otherwise only Done. */}
        {buttons.last &&
          lastPageActions(offer).map(({ label, choice }, i) => (
            <button
              key={label}
              type="button"
              className={i === 0 ? 'button primary' : 'button secondary'}
              disabled={busy !== null}
              onClick={() => (choice === null ? onFinish() : void choose(choice))}
            >
              {choice === 'example' && busy === 'example' ? 'Unpacking…' : label}
            </button>
          ))}
      </div>
    </section>
  );
}
