// The welcome screen's illustrations (SPEC.md, "Friend-ready", "Help" and "Look"):
// simple flat drawings in inline SVG, made here in code, with no images, fonts or
// icons from anywhere else. Every colour comes from src/theme.ts: Soft Sage for
// the main shapes, Warm Sand, Sand Hairline and Pure White for the rest, Signature
// Olive only for small accents, and Muted Terracotta only for the warning mark.
//
// They are decorative, so screen readers skip them (aria-hidden): the page's title
// and sentences say what they show. The numbers are positions in the drawing's own
// coordinates (the viewBox), not sizes on screen; the size on screen is set by the
// theme through the welcome-art class.
import type { ReactNode } from 'react';
import { theme } from '../theme';
import type { IllustrationName } from './welcome';

const c = theme.color;

/** The frame every illustration shares: a soft round backdrop behind the subject. */
function Art({ children }: { children: ReactNode }) {
  return (
    <svg className="welcome-art" viewBox="0 0 160 120" aria-hidden="true" focusable="false">
      <circle cx="80" cy="60" r="54" fill={c.border} />
      {children}
    </svg>
  );
}

/** The Masterfile: a checklist on a clipboard, two rows ticked. */
function Checklist() {
  const tick = (y: number) => (
    <>
      <circle cx="64" cy={y} r="6" fill={c.accentSoft} />
      <path d={`M61 ${y} l2 2.5 l4 -5`} fill="none" stroke={c.surface} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
  return (
    <Art>
      <rect x="50" y="18" width="60" height="86" rx="8" fill={c.surface} />
      <rect x="66" y="12" width="28" height="12" rx="4" fill={c.accentSoft} />
      {tick(42)}
      <rect x="75" y="39" width="26" height="6" rx="3" fill={c.surfaceAlt} />
      {tick(62)}
      <rect x="75" y="59" width="22" height="6" rx="3" fill={c.surfaceAlt} />
      <circle cx="64" cy="82" r="5" fill="none" stroke={c.accentSoft} strokeWidth="2" />
      <rect x="75" y="79" width="18" height="6" rx="3" fill={c.surfaceAlt} />
    </Art>
  );
}

/** One luggage tag, pointing left, with a hole and two lines of writing. */
function Tag({ fill }: { fill: string }) {
  return (
    <>
      <path d="M46 62 L60 46 H114 V78 H60 Z" fill={fill} stroke={fill} strokeWidth="6" strokeLinejoin="round" />
      <circle cx="61" cy="62" r="4" fill={c.border} />
      <rect x="74" y="55" width="32" height="5" rx="2.5" fill={c.surface} />
      <rect x="74" y="65" width="22" height="5" rx="2.5" fill={c.surface} />
    </>
  );
}

/** Tags and switches: two luggage tags, one behind the other, on an olive string. */
function Tags() {
  return (
    <Art>
      <g transform="rotate(-14 80 60) translate(4 -12)">
        <Tag fill={c.surfaceAlt} />
      </g>
      <g transform="rotate(8 80 60) translate(0 10)">
        <Tag fill={c.accentSoft} />
        <path d="M61 62 C 48 62, 38 54, 32 40" fill="none" stroke={c.accent} strokeWidth="2" strokeLinecap="round" />
      </g>
    </Art>
  );
}

/** Bags and the cabin warning: a holdall with a terracotta warning mark on its corner. */
function BagWarning() {
  const triangle = 'M118 64 L137 98 H99 Z';
  return (
    <Art>
      <path d="M58 54 C 58 30, 96 30, 96 54" fill="none" stroke={c.accentSoft} strokeWidth="6" strokeLinecap="round" />
      <rect x="32" y="50" width="88" height="46" rx="23" fill={c.accentSoft} />
      <rect x="50" y="58" width="54" height="4" rx="2" fill={c.surfaceAlt} />
      <rect x="62" y="70" width="30" height="16" rx="6" fill={c.surfaceAlt} />
      {/* A ring in the backdrop colour sets the mark apart from the bag. */}
      <path d={triangle} fill={c.border} stroke={c.border} strokeWidth="14" strokeLinejoin="round" />
      <path d={triangle} fill={c.warning} stroke={c.warning} strokeWidth="6" strokeLinejoin="round" />
      <rect x="116" y="73" width="4" height="13" rx="2" fill={c.surface} />
      <circle cx="118" cy="91.5" r="2.5" fill={c.surface} />
    </Art>
  );
}

/** Occasions and tasks: a calendar with one day marked in olive. */
function Calendar() {
  const days = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
      const marked = row === 1 && col === 2;
      days.push(
        <rect key={`${row}-${col}`} x={52 + col * 15} y={56 + row * 13} width="10" height="8" rx="2" fill={marked ? c.accent : c.surfaceAlt} />,
      );
    }
  }
  return (
    <Art>
      <rect x="42" y="28" width="76" height="72" rx="10" fill={c.surface} />
      <path d="M42 38 a10 10 0 0 1 10 -10 h56 a10 10 0 0 1 10 10 v8 h-76 z" fill={c.accentSoft} />
      <rect x="58" y="20" width="6" height="16" rx="3" fill={c.accent} />
      <rect x="96" y="20" width="6" height="16" rx="3" fill={c.accent} />
      {days}
    </Art>
  );
}

/** Backups: a document with a folded corner, and a round badge with an arrow down into a tray. */
function SavedFile() {
  return (
    <Art>
      <path d="M56 16 h32 l20 20 v62 a6 6 0 0 1 -6 6 h-46 a6 6 0 0 1 -6 -6 v-76 a6 6 0 0 1 6 -6 z" fill={c.surface} />
      <path d="M88 16 v14 a6 6 0 0 0 6 6 h14 z" fill={c.surfaceAlt} />
      <rect x="60" y="48" width="30" height="5" rx="2.5" fill={c.surfaceAlt} />
      <rect x="60" y="60" width="38" height="5" rx="2.5" fill={c.surfaceAlt} />
      <rect x="60" y="72" width="24" height="5" rx="2.5" fill={c.surfaceAlt} />
      <circle cx="106" cy="88" r="22" fill={c.border} />
      <circle cx="106" cy="88" r="18" fill={c.accentSoft} />
      <path d="M106 77 v13 M100 85 l6 6 l6 -6 M98 97 h16" fill="none" stroke={c.surface} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </Art>
  );
}

/** The last page: a suitcase, ready to go. */
function Suitcase() {
  return (
    <Art>
      <path d="M66 32 v-8 a6 6 0 0 1 6 -6 h16 a6 6 0 0 1 6 6 v8" fill="none" stroke={c.accentSoft} strokeWidth="6" strokeLinecap="round" />
      <rect x="36" y="32" width="88" height="62" rx="12" fill={c.accentSoft} />
      <rect x="54" y="32" width="7" height="62" fill={c.surfaceAlt} />
      <rect x="99" y="32" width="7" height="62" fill={c.surfaceAlt} />
      <circle cx="80" cy="63" r="10" fill={c.surface} />
      <circle cx="80" cy="63" r="4" fill={c.accent} />
      <circle cx="50" cy="99" r="4.5" fill={c.accent} />
      <circle cx="110" cy="99" r="4.5" fill={c.accent} />
    </Art>
  );
}

/** Masterfile or trip: a document, linked by a dotted olive line to a suitcase. */
function DocumentSuitcase() {
  return (
    <Art>
      <path d="M30 14 h30 l16 16 v46 a6 6 0 0 1 -6 6 h-40 a6 6 0 0 1 -6 -6 v-56 a6 6 0 0 1 6 -6 z" fill={c.surface} />
      <path d="M60 14 v10 a6 6 0 0 0 6 6 h10 z" fill={c.surfaceAlt} />
      <rect x="32" y="40" width="28" height="5" rx="2.5" fill={c.surfaceAlt} />
      <rect x="32" y="51" width="36" height="5" rx="2.5" fill={c.surfaceAlt} />
      <rect x="32" y="62" width="22" height="5" rx="2.5" fill={c.surfaceAlt} />
      <path d="M96 64 v-6 a5 5 0 0 1 5 -5 h8 a5 5 0 0 1 5 5 v6" fill="none" stroke={c.accentSoft} strokeWidth="5" strokeLinecap="round" />
      <rect x="82" y="64" width="48" height="36" rx="9" fill={c.accentSoft} />
      <rect x="93" y="64" width="5" height="36" fill={c.surfaceAlt} />
      <rect x="115" y="64" width="5" height="36" fill={c.surfaceAlt} />
      <circle cx="94" cy="104" r="3.5" fill={c.accent} />
      <circle cx="118" cy="104" r="3.5" fill={c.accent} />
      <path d="M50 88 C 50 106, 68 98, 82 90" fill="none" stroke={c.accent} strokeWidth="2.5" strokeDasharray="0.1 6" strokeLinecap="round" />
      <circle cx="50" cy="88" r="3" fill={c.accent} />
      <circle cx="82" cy="90" r="3" fill={c.accent} />
    </Art>
  );
}

/** One row of the selection drawing: a selection circle and a name, the row tinted when it is selected. */
function SelectRow({ y, selected, bar }: { y: number; selected: boolean; bar: number }) {
  return (
    <>
      {selected && <rect x="50" y={y - 8} width="60" height="16" rx="5" fill={c.surfaceAlt} />}
      {selected ? (
        <>
          <circle cx="60" cy={y} r="5" fill={c.accent} />
          <path d={`M57.5 ${y} l2 2.4 l3.5 -4.4`} fill="none" stroke={c.surface} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <circle cx="60" cy={y} r="4.5" fill="none" stroke={c.accentSoft} strokeWidth="2" />
      )}
      <rect x="70" y={y - 3} width={bar} height="6" rx="3" fill={selected ? c.surface : c.surfaceAlt} />
    </>
  );
}

/** Pack faster: a list with several rows selected at once, the last row left alone. */
function SelectedRows() {
  return (
    <Art>
      <rect x="44" y="14" width="72" height="96" rx="9" fill={c.surface} />
      <rect x="52" y="21" width="34" height="6" rx="3" fill={c.accentSoft} />
      <SelectRow y={44} selected bar={30} />
      <SelectRow y={62} selected bar={24} />
      <SelectRow y={80} selected bar={34} />
      <SelectRow y={98} selected={false} bar={26} />
    </Art>
  );
}

/** A suitcase standing upright: handle, body, two straps and a clasp, on two wheels. */
function UprightCase({ x, y, body, straps, clasp }: { x: number; y: number; body: string; straps: string; clasp: string }) {
  return (
    <>
      <path d={`M${x + 24} ${y} v-8 a6 6 0 0 1 6 -6 h14 a6 6 0 0 1 6 6 v8`} fill="none" stroke={body} strokeWidth="5" strokeLinecap="round" />
      <rect x={x} y={y} width="70" height="54" rx="11" fill={body} />
      <rect x={x + 16} y={y} width="6" height="54" fill={straps} />
      <rect x={x + 48} y={y} width="6" height="54" fill={straps} />
      <circle cx={x + 35} cy={y + 27} r="8" fill={clasp} />
      <circle cx={x + 35} cy={y + 27} r="3.5" fill={c.accent} />
      <circle cx={x + 18} cy={y + 58} r="4" fill={c.accent} />
      <circle cx={x + 52} cy={y + 58} r="4" fill={c.accent} />
    </>
  );
}

/** Reuse a trip: two suitcases, one behind the other and leaning, as a copy of the first. */
function TwoSuitcases() {
  return (
    <Art>
      <g transform="rotate(-12 50 62)">
        <UprightCase x={18} y={36} body={c.surface} straps={c.surfaceAlt} clasp={c.surfaceAlt} />
      </g>
      <UprightCase x={56} y={44} body={c.accentSoft} straps={c.surfaceAlt} clasp={c.surface} />
    </Art>
  );
}

/** One cardboard box with a label on its front, drawn as shapes: a lid, a dab of olive tape and two lines of writing. */
function LabelledBox({ x, y, body }: { x: number; y: number; body: string }) {
  return (
    <>
      <rect x={x} y={y} width="46" height="36" rx="5" fill={body} />
      <rect x={x} y={y} width="46" height="9" rx="4" fill={c.border} />
      <rect x={x + 19} y={y} width="8" height="9" fill={c.accent} />
      <rect x={x + 13} y={y + 15} width="20" height="14" rx="3" fill={c.surface} />
      <rect x={x + 17} y={y + 19} width="12" height="3" rx="1.5" fill={body} />
      <rect x={x + 17} y={y + 24} width="8" height="3" rx="1.5" fill={body} />
    </>
  );
}

/** Your categories: three labelled boxes, two with one on top. */
function LabelledBoxes() {
  return (
    <Art>
      <LabelledBox x={32} y={70} body={c.surfaceAlt} />
      <LabelledBox x={82} y={70} body={c.accentSoft} />
      <LabelledBox x={57} y={34} body={c.accentSoft} />
    </Art>
  );
}

export const ILLUSTRATIONS: Record<IllustrationName, () => ReactNode> = {
  checklist: Checklist,
  tags: Tags,
  bagWarning: BagWarning,
  calendar: Calendar,
  savedFile: SavedFile,
  suitcase: Suitcase,
  documentSuitcase: DocumentSuitcase,
  selectedRows: SelectedRows,
  twoSuitcases: TwoSuitcases,
  labelledBoxes: LabelledBoxes,
};

export function Illustration({ name }: { name: IllustrationName }) {
  const Drawing = ILLUSTRATIONS[name];
  return <Drawing />;
}
