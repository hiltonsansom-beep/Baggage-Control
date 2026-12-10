// The test setup has no DOM (see SPEC.md, Backlog), so this follows React's own
// steps by hand: when something below a boundary throws while rendering, React
// calls getDerivedStateFromError, merges the result into the boundary's state and
// renders it again. The boundary in the real app is checked in a browser.
import { createElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

const children = createElement('p', null, 'the app');
const fallback = createElement('p', null, 'the error screen');

function newBoundary(): ErrorBoundary {
  return new ErrorBoundary({ children, fallback });
}

/** What React does when a screen throws while it renders: no longer an error, the boundary is now in its failed state. */
function render(boundary: ErrorBoundary, screen: () => void): ReactNode {
  try {
    screen();
  } catch (error) {
    // React gives the thrown value to getDerivedStateFromError, then renders the boundary again.
    void error;
    boundary.state = { ...boundary.state, ...ErrorBoundary.getDerivedStateFromError() };
  }
  return boundary.render();
}

describe('ErrorBoundary', () => {
  it('shows the app while nothing has failed', () => {
    expect(render(newBoundary(), () => {})).toBe(children);
  });

  it('shows the error screen in place of the app when a screen throws while loading', () => {
    const loadingFailed = () => {
      throw new Error('The query failed');
    };
    expect(render(newBoundary(), loadingFailed)).toBe(fallback);
  });

  it('shows the error screen when the database cannot be opened, whatever the error is', () => {
    const versionError = () => {
      throw Object.assign(new Error('The requested version is lower than the existing one'), { name: 'VersionError' });
    };
    expect(render(newBoundary(), versionError)).toBe(fallback);
  });

  it('stays on the error screen once it has failed, rather than going back to a broken app', () => {
    const boundary = newBoundary();
    render(boundary, () => {
      throw new Error('boom');
    });
    expect(boundary.render()).toBe(fallback);
  });
});
