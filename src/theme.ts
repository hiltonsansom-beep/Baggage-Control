// The single theme file (SPEC.md, "Look"): one fixed light theme, standard
// text size, 44pt minimum touch targets.
//
// Direction: soft minimalism, quiet luxury, Mediterranean travel. Mostly ivory
// and white, with olive used sparingly for the things that matter (primary
// buttons, the active tab, progress).
//
// - main.tsx calls applyTheme() to expose these values as CSS variables.
// - vite.config.ts reads the colours for the web manifest and <meta theme-color>.
// - Nothing else in the project should hard-code colours, sizes or radii.
//
// Contrast notes (WCAG AA needs 4.5:1 for small text):
//   text on background 11.5, textMuted on background 5.0, accentText on accent 5.7,
//   accent on background 5.2, warningText on background 5.2.
//   `accentSoft` (sage, 2.1:1) and `warning` (terracotta, 3.7:1) are NOT for text:
//   use them for fills, borders and icons only.

export const theme = {
  color: {
    background: '#F7F5EF', // Soft Ivory: main app background
    surface: '#FFFFFF', // Pure White: cards, inputs, sheets
    surfaceAlt: '#DFD2BE', // Warm Sand: secondary cards, category backgrounds
    text: '#30352D', // Deep Charcoal: text and headings
    textMuted: '#666B5E', // secondary text
    border: '#E6DFD0', // hairlines, a light tint of sand
    accent: '#626B46', // Signature Olive: primary buttons, active tab
    accentText: '#FFFFFF', // text on olive
    accentSoft: '#A6AD92', // Soft Sage: progress fill, illustrations (no text)
    warning: '#AA7057', // Muted Terracotta: warning fills, borders, icons (no text)
    warningText: '#8F5A43', // deeper terracotta for warning text
  },
  font: {
    family:
      '"Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
    size: '17px', // standard body text
    sizeSmall: '14px', // counts, captions, tab labels
    sizeHeading: '20px', // section headings
    sizeTitle: '30px', // screen titles
    weightBody: '500',
    weightStrong: '700',
  },
  radius: {
    control: '12px', // buttons, inputs
    card: '18px', // cards, sheets
    pill: '999px', // chips, progress bars
  },
  space: {
    xs: '4px',
    s: '8px',
    m: '16px',
    l: '24px',
    xl: '32px',
  },
  shadow: {
    card: '0 1px 2px rgba(48, 53, 45, 0.05), 0 4px 16px rgba(48, 53, 45, 0.04)',
  },
  border: {
    hairline: '1px', // dividers and card outlines
    strong: '2px', // focus rings and selection circles
  },
  focusOffset: '2px', // the gap between a control and its focus ring
  sheetMaxHeight: '90vh', // for browsers without dynamic viewport units
  sheetMaxHeightDynamic: '90dvh', // follows the iPhone's address bar, so a sheet is never taller than the screen
  letterSpacingHeading: '-0.02em',
  touchTarget: '44px',
  illustrationHeight: '112px', // welcome screen pictures: small enough that every page fits an iPhone screen
} as const;

export function applyTheme(root: HTMLElement = document.documentElement): void {
  const { color, font, radius, space, shadow, border, focusOffset, sheetMaxHeight, sheetMaxHeightDynamic, letterSpacingHeading, touchTarget, illustrationHeight } = theme;
  const vars: Record<string, string> = {
    '--color-background': color.background,
    '--color-surface': color.surface,
    '--color-surface-alt': color.surfaceAlt,
    '--color-text': color.text,
    '--color-text-muted': color.textMuted,
    '--color-border': color.border,
    '--color-accent': color.accent,
    '--color-accent-text': color.accentText,
    '--color-accent-soft': color.accentSoft,
    '--color-warning': color.warning,
    '--color-warning-text': color.warningText,
    '--font-family': font.family,
    '--font-size': font.size,
    '--font-size-small': font.sizeSmall,
    '--font-size-heading': font.sizeHeading,
    '--font-size-title': font.sizeTitle,
    '--font-weight-body': font.weightBody,
    '--font-weight-strong': font.weightStrong,
    '--radius-control': radius.control,
    '--radius-card': radius.card,
    '--radius-pill': radius.pill,
    '--space-xs': space.xs,
    '--space-s': space.s,
    '--space-m': space.m,
    '--space-l': space.l,
    '--space-xl': space.xl,
    '--shadow-card': shadow.card,
    '--border-hairline': border.hairline,
    '--border-strong': border.strong,
    '--focus-offset': focusOffset,
    '--sheet-max-height': sheetMaxHeight,
    '--sheet-max-height-dynamic': sheetMaxHeightDynamic,
    '--letter-spacing-heading': letterSpacingHeading,
    '--touch-target': touchTarget,
    '--illustration-height': illustrationHeight,
  };
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
}
