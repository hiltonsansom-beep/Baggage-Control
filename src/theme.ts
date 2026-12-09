// The single theme file (SPEC.md, "Look"): one fixed light theme, standard
// text size, 44pt minimum touch targets. All values are neutral placeholders
// to be replaced later. Nothing else in the project should hard-code colours.
//
// - main.tsx calls applyTheme() to expose these values as CSS variables.
// - vite.config.ts reads the colours for the web manifest and <meta theme-color>.

export const theme = {
  color: {
    background: '#ffffff',
    surface: '#f4f4f5',
    text: '#18181b',
    textMuted: '#52525b',
    border: '#d4d4d8',
    accent: '#475569',
    accentText: '#ffffff',
  },
  font: {
    family:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    size: '17px',
  },
  touchTarget: '44px',
} as const;

export function applyTheme(root: HTMLElement = document.documentElement): void {
  const { color, font, touchTarget } = theme;
  root.style.setProperty('--color-background', color.background);
  root.style.setProperty('--color-surface', color.surface);
  root.style.setProperty('--color-text', color.text);
  root.style.setProperty('--color-text-muted', color.textMuted);
  root.style.setProperty('--color-border', color.border);
  root.style.setProperty('--color-accent', color.accent);
  root.style.setProperty('--color-accent-text', color.accentText);
  root.style.setProperty('--font-family', font.family);
  root.style.setProperty('--font-size', font.size);
  root.style.setProperty('--touch-target', touchTarget);
}
