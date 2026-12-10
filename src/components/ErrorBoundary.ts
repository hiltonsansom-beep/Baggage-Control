// Shows `fallback` in place of `children` once anything below it throws while
// rendering. A screen whose data fails to load throws while rendering too, because
// useLiveQuery rethrows the failed query, so this also covers a database that
// cannot be opened. Without it React removes the whole app and the page goes blank.
// (SPEC.md, "Load errors in Housekeeping".)
//
// It has no JSX, so a plain .ts test can check it without a DOM.
import { Component, type ReactNode } from 'react';

interface Props {
  fallback: ReactNode;
  children: ReactNode;
}

interface State {
  failed: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
