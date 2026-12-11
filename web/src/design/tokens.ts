// The MoodyBoards design system: an archive, not an app. Paper and ink, stepped grays, 1px rules, square corners
// and wide gutters, so the work is the only thing with presence. Colour appears only as quiet, muted cues:
// sage for active or connected, slate and ochre for metadata, crimson for a like.
// Light (white paper, black ink) is the default; dark (true black, white ink) is the second mode, on T.
//
// One source: the design page injects these as CSS variables on <html>, lists them in the token tables, and
// "Copy CSS" hands back the block to paste into src/index.css when the app is restyled.

export type Mode = "light" | "dark";

/** Colours that change with the mode. */
export interface Palette {
  ground: string;      // the page: paper
  ground2: string;     // a recessed well: poem frames, code
  wash1: string;       // the quietest fill: hover rows, empty blocks
  wash2: string;       // pressed, chosen rows
  line: string;        // hairline rules
  lineStrong: string;  // hovered frames, field edges
  ink: string;         // titles, the chosen thing
  text: string;        // body
  text2: string;       // metadata
  text3: string;       // counts, hints
  sage: string;        // active, connected, current
  sageTint: string;
  slate: string;       // sections, places
  slateTint: string;
  ochre: string;       // kinds and other metadata badges
  ochreTint: string;
  crimson: string;     // liked; also danger
  crimsonTint: string;
  paper: string;       // poems
  paperInk: string;
  shadowMenu: string;
}

/** Shape, type and motion: the same in both modes. */
export const FORM = {
  fontUi: '"Inter Variable", "Helvetica Neue", Arial, sans-serif',
  fontPoem: '"Newsreader Variable", Georgia, serif',
  fontMono: '"Geist Mono Variable", ui-monospace, monospace',
  displayWeight: 500,
  displayTracking: "-0.022em",
  /** px */
  scale: { display: 44, title: 20, heading: 15, body: 14, small: 13, meta: 12, poem: 15 },
  radius: 0,          // frames, blocks, tiles, the app frame
  radiusControl: 2,   // fields, boxed buttons, menus
  galleryGap: 20,
  coverGap: 2,
  sidebarW: 232,
  headerH: 52,
  rule: 1,
  ease: "cubic-bezier(0.23, 1, 0.32, 1)",
  dur: 140,
} as const;

export const PALETTE: Record<Mode, Palette> = {
  light: {
    ground: "#ffffff", ground2: "#fafafa",
    wash1: "#f5f5f5", wash2: "#ebebeb",
    line: "#e5e5e5", lineStrong: "#c8c8c8",
    ink: "#000000", text: "#111111", text2: "#6b6b6b", text3: "#a3a3a3",
    sage: "#4d7a5c", sageTint: "#eef3ef",
    slate: "#56657a", slateTint: "#eff1f4",
    ochre: "#8a6d2f", ochreTint: "#f6f1e5",
    crimson: "#a8333f", crimsonTint: "#f8ecee",
    paper: "#f7f3ea", paperInk: "#24211d",
    shadowMenu: "0 6px 24px rgba(0,0,0,0.08)",
  },
  dark: {
    ground: "#000000", ground2: "#0a0a0a",
    wash1: "#0f0f0f", wash2: "#181818",
    line: "#222222", lineStrong: "#3a3a3a",
    ink: "#ffffff", text: "#f0f0f0", text2: "#8f8f8f", text3: "#5a5a5a",
    sage: "#8fb79a", sageTint: "#121a14",
    slate: "#9eacbf", slateTint: "#12151a",
    ochre: "#c8ab6b", ochreTint: "#1a160d",
    crimson: "#e07784", crimsonTint: "#1e0f11",
    paper: "#ece6da", paperInk: "#24211d",
    shadowMenu: "0 8px 28px rgba(0,0,0,0.6)",
  },
};

/** The CSS variables for one mode: --ds-* for the design page, plus the app's own names from src/index.css,
 *  so shadcn components (menus, dialogs) read the same values. */
export function vars(mode: Mode): Record<string, string> {
  const p = PALETTE[mode];
  const f = FORM;
  const px = (n: number) => `${n}px`;
  return {
    "--ds-ground": p.ground,
    "--ds-ground-2": p.ground2,
    "--ds-wash-1": p.wash1,
    "--ds-wash-2": p.wash2,
    "--ds-line": p.line,
    "--ds-line-strong": p.lineStrong,
    "--ds-ink": p.ink,
    "--ds-text": p.text,
    "--ds-text-2": p.text2,
    "--ds-text-3": p.text3,
    "--ds-sage": p.sage,
    "--ds-sage-tint": p.sageTint,
    "--ds-slate": p.slate,
    "--ds-slate-tint": p.slateTint,
    "--ds-ochre": p.ochre,
    "--ds-ochre-tint": p.ochreTint,
    "--ds-crimson": p.crimson,
    "--ds-crimson-tint": p.crimsonTint,
    "--ds-paper": p.paper,
    "--ds-paper-ink": p.paperInk,
    "--ds-shadow-menu": p.shadowMenu,
    "--ds-font-ui": f.fontUi,
    "--ds-font-poem": f.fontPoem,
    "--ds-font-mono": f.fontMono,
    "--ds-display-weight": String(f.displayWeight),
    "--ds-display-tracking": f.displayTracking,
    "--ds-size-display": px(f.scale.display),
    "--ds-size-title": px(f.scale.title),
    "--ds-size-heading": px(f.scale.heading),
    "--ds-size-body": px(f.scale.body),
    "--ds-size-small": px(f.scale.small),
    "--ds-size-meta": px(f.scale.meta),
    "--ds-size-poem": px(f.scale.poem),
    "--ds-radius": px(f.radius),
    "--ds-radius-control": px(f.radiusControl),
    "--ds-gallery-gap": px(f.galleryGap),
    "--ds-cover-gap": px(f.coverGap),
    "--ds-sidebar-w": px(f.sidebarW),
    "--ds-header-h": px(f.headerH),
    "--ds-ease": f.ease,
    "--ds-dur": `${f.dur}ms`,
    // The app's names (src/index.css), so shared components follow too.
    "--bg": p.ground,
    "--surface-1": p.wash1,
    "--surface-2": p.wash2,
    "--line": p.line,
    "--text": p.text,
    "--text-2": p.text2,
    "--text-3": p.text3,
    "--brand": p.ink,
    "--brand-hover": p.ink,
    "--brand-soft": p.wash1,
    "--brand-text": p.ink,
    "--on-brand": p.ground,
    "--danger": p.crimson,
    "--paper": p.paper,
    "--ink": p.paperInk,
    "--shadow-lift": `${p.shadowMenu}, 0 0 0 1px ${p.lineStrong}`,
    "--popover": p.ground,
    "--accent": p.wash1,
    "--sidebar": p.ground,
    "--sidebar-accent": p.wash1,
    "--radius": px(f.radiusControl),
  };
}

const block = (sel: string, mode: Mode) =>
  `${sel} {\n${Object.entries(vars(mode)).map(([k, x]) => `  ${k}: ${x};`).join("\n")}\n  color-scheme: ${mode};\n}`;

/** Both modes, keyed on <html data-theme>. html[…] outranks index.css's own [data-theme] palette. */
export const stylesheet = () => [block('html[data-theme="light"]', "light"), block('html[data-theme="dark"]', "dark")].join("\n");

/** The block to paste into src/index.css when the app adopts the system: light is the default. */
export const exportCss = () =>
  ["/* MoodyBoards design system */", block(':root,\n[data-theme="light"]', "light"), block('[data-theme="dark"]', "dark")].join("\n");
