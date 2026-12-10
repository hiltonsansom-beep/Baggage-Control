// The welcome screen (SPEC.md, "Friend-ready"): six short pages, each with an
// illustration, a title, one or two sentences, Next and Skip. On a phone with no
// data the last page offers three ways to start; otherwise only Done (rule 21).
// The pages and the choices are in src/welcome/welcome.ts; this file shows them.
import { useEffect, useId, useRef, useState } from 'react';
import { saveFailureMessage } from '../storage/errors';
import { Illustration } from '../welcome/illustrations';
import { lastPageActions, welcomePages, type LastPageOffer, type WelcomeChoice } from '../welcome/welcome';

export function WelcomeScreen({
  offer,
  onChoose,
  onClose,
}: {
  /** What the last page offers, fixed when the screen opens. */
  offer: LastPageOffer;
  /** One of the three choices. A failure throws, and its message shows on the page. */
  onChoose: (choice: WelcomeChoice) => Promise<void>;
  /** Skip or Done. */
  onClose: () => void;
}) {
  const pages = welcomePages(offer);
  const [index, setIndex] = useState(0);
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
  const last = index === pages.length - 1;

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
      <Illustration name={page.illustration} />
      <header className="screen-header">
        <p className="muted small">
          {index + 1} of {pages.length}
        </p>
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
        {!last && (
          <>
            <button type="button" className="button primary" onClick={() => setIndex(index + 1)}>
              Next
            </button>
            <button type="button" className="button secondary" onClick={onClose}>
              Skip
            </button>
          </>
        )}
        {/* Rule 21: the three choices on a phone with no data, otherwise only Done. */}
        {last &&
          lastPageActions(offer).map(({ label, choice }, i) => (
            <button
              key={label}
              type="button"
              className={i === 0 ? 'button primary' : 'button secondary'}
              disabled={busy !== null}
              onClick={() => (choice === null ? onClose() : void choose(choice))}
            >
              {choice === 'example' && busy === 'example' ? 'Unpacking…' : label}
            </button>
          ))}
      </div>
    </section>
  );
}
