// The MoodyBoards design system: one token set, dark first, light second.
// Near-black ground, hairline borders, monochrome chrome, white selection, 12px gallery gaps and 10px tile corners.
// Inter for everything you read and press; Newsreader only for poems on paper.
//
// One source: the design page injects these as CSS variables on <html>, lists them in the token tables, and
// "Copy CSS" hands back the block to paste into src/index.css when the app is restyled.

export type Mode = "dark" | "light";

/** Colours that change with the mode. */
export interface Palette {
  ground: string;      // the page
  ground2: string;     // the sidebar, one step off the page
  surface1: string;    // resting controls, inputs, menus
  surface2: string;    // hovered controls, the current place
  surface3: string;    // pressed, chosen
  line: string;        // hairlines
  lineStrong: string;  // menu and field edges
  text: string;
  text2: string;
  text3: string;
  accent: string;      // selection, the one primary action: white in dark, ink in light
  accentSoft: string;
  onAccent: string;
  danger: string;
  liked: string;       // the heart, the only colour the chrome ever shows
  paper: string;       // poems
  ink: string;
  chip: string;        // controls sitting on a picture
  chipHover: string;
  scrim: string;       // bottom gradient on a tile
  shadowLift: string;
  backdrop: string;
}

/** Shape, type and motion: the same in both modes. */
export const FORM = {
  fontUi: '"Inter Variable", ui-sans-serif, system-ui, sans-serif',
  fontPoem: '"Newsreader Variable", Georgia, serif',
  fontMono: '"Geist Mono Variable", ui-monospace, monospace',
  displayWeight: 560,
  displayTracking: "-0.025em",
  /** px */
  scale: { display: 30, title: 22, heading: 15, body: 14, small: 13, label: 12, poem: 15 },
  rXs: 6,
  rSm: 8,
  rMd: 12,
  rLg: 16,
  galleryGap: 12,
  tileRadius: 10,
  coverRadius: 14,
  coverGap: 3,
  sidebarW: 248,
  headerH: 56,
  ease: "cubic-bezier(0.23, 1, 0.32, 1)",
  dur: 160,
} as const;

export const PALETTE: Record<Mode, Palette> = {
  dark: {
    ground: "#09090b", ground2: "#0c0c0e",
    surface1: "#141416", surface2: "#1c1c1f", surface3: "#26262a",
    line: "rgba(255,255,255,0.07)", lineStrong: "rgba(255,255,255,0.13)",
    text: "#f4f4f5", text2: "#a1a1aa", text3: "#5d5d66",
    accent: "#fafafa", accentSoft: "rgba(255,255,255,0.08)", onAccent: "#09090b",
    danger: "#f87171", liked: "#e5484d",
    paper: "#efe8da", ink: "#2a2723",
    chip: "rgba(9,9,11,0.48)", chipHover: "rgba(9,9,11,0.7)", scrim: "rgba(0,0,0,0.62)",
    shadowLift: "0 16px 48px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.08)",
    backdrop: "rgba(0,0,0,0.6)",
  },
  light: {
    ground: "#fafafa", ground2: "#f4f4f5",
    surface1: "#efeff1", surface2: "#e6e6e9", surface3: "#dcdce0",
    line: "rgba(9,9,11,0.08)", lineStrong: "rgba(9,9,11,0.14)",
    text: "#09090b", text2: "#52525b", text3: "#a1a1aa",
    accent: "#18181b", accentSoft: "rgba(9,9,11,0.06)", onAccent: "#fafafa",
    danger: "#dc2626", liked: "#e5484d",
    paper: "#f6f1e7", ink: "#2a2723",
    chip: "rgba(9,9,11,0.42)", chipHover: "rgba(9,9,11,0.62)", scrim: "rgba(0,0,0,0.55)",
    shadowLift: "0 16px 40px rgba(9,9,11,0.14), 0 0 0 1px rgba(9,9,11,0.08)",
    backdrop: "rgba(9,9,11,0.32)",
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
    "--ds-surface-1": p.surface1,
    "--ds-surface-2": p.surface2,
    "--ds-surface-3": p.surface3,
    "--ds-line": p.line,
    "--ds-line-strong": p.lineStrong,
    "--ds-text": p.text,
    "--ds-text-2": p.text2,
    "--ds-text-3": p.text3,
    "--ds-accent": p.accent,
    "--ds-accent-soft": p.accentSoft,
    "--ds-on-accent": p.onAccent,
    "--ds-danger": p.danger,
    "--ds-liked": p.liked,
    "--ds-paper": p.paper,
    "--ds-ink": p.ink,
    "--ds-chip": p.chip,
    "--ds-chip-hover": p.chipHover,
    "--ds-scrim": p.scrim,
    "--ds-shadow-lift": p.shadowLift,
    "--ds-backdrop": p.backdrop,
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
    "--ds-size-label": px(f.scale.label),
    "--ds-size-poem": px(f.scale.poem),
    "--ds-r-xs": px(f.rXs),
    "--ds-r-sm": px(f.rSm),
    "--ds-r-md": px(f.rMd),
    "--ds-r-lg": px(f.rLg),
    "--ds-gallery-gap": px(f.galleryGap),
    "--ds-tile-radius": px(f.tileRadius),
    "--ds-cover-radius": px(f.coverRadius),
    "--ds-cover-gap": px(f.coverGap),
    "--ds-sidebar-w": px(f.sidebarW),
    "--ds-header-h": px(f.headerH),
    "--ds-ease": f.ease,
    "--ds-dur": `${f.dur}ms`,
    // The app's names (src/index.css), so shared components follow too.
    "--bg": p.ground,
    "--surface-1": p.surface1,
    "--surface-2": p.surface2,
    "--line": p.line,
    "--text": p.text,
    "--text-2": p.text2,
    "--text-3": p.text3,
    "--brand": p.accent,
    "--brand-hover": p.accent,
    "--brand-soft": p.accentSoft,
    "--brand-text": p.text,
    "--on-brand": p.onAccent,
    "--danger": p.danger,
    "--paper": p.paper,
    "--ink": p.ink,
    "--media-chip": p.chip,
    "--media-chip-hover": p.chipHover,
    "--shadow-lift": p.shadowLift,
    "--backdrop": p.backdrop,
    "--popover": p.surface1,
    "--accent": p.surface2,
    "--sidebar": p.ground2,
    "--sidebar-accent": p.surface2,
  };
}

const block = (sel: string, mode: Mode) =>
  `${sel} {\n${Object.entries(vars(mode)).map(([k, x]) => `  ${k}: ${x};`).join("\n")}\n  color-scheme: ${mode};\n}`;

/** Both modes, keyed on <html data-theme>. html[…] outranks index.css's own [data-theme] palette. */
export const stylesheet = () => [block('html[data-theme="dark"]', "dark"), block('html[data-theme="light"]', "light")].join("\n");

/** The block to paste into src/index.css when the app adopts the system: dark is the default. */
export const exportCss = () =>
  ["/* MoodyBoards design system */", block(':root,\n[data-theme="dark"]', "dark"), block('[data-theme="light"]', "light")].join("\n");
