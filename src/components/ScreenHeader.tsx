// The header every full screen starts with: its title and details, with the Help
// button at the top right (SPEC.md, rule 24). Pop-up sheets and the help tour
// itself do not use it, so they have no Help button.
import type { ReactNode } from 'react';
import { HelpButton } from './HelpButton';

export function ScreenHeader({ children }: { children: ReactNode }) {
  return (
    <header className="screen-header has-help">
      {children}
      <HelpButton />
    </header>
  );
}
