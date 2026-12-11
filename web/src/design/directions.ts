// The three candidate looks for MoodyBoards, as complete token sets. One source: the workbench injects these as
// CSS variables (scoped by data-direction + data-theme), shows them in the token tables, and "Copy CSS" hands
// back the block to paste into src/index.css once a direction is picked.
//
// Every direction is dark-first. Light exists as a secondary mode with the same structure.

export type DirectionId = "obsidian" | "darkroom" | "studio";
export type Mode = "dark" | "light";

/** Colours that change with the mode. */
export interface Palette {
  ground: string;      // the page
  ground2: string;     // the sidebar, one step off the page
  surface1: string;    // resting controls, pills, inputs
  surface2: string;    // hovered controls, placeholders
  surface3: string;    // pressed, selected rows
  line: string;        // hairlines
  lineStrong: string;  // focus-adjacent, menu edges
  text: string;
  text2: string;
  text3: string;
  accent: string;      // the one colour: selection, current place, a liked heart
  accentSoft: string;
  accentText: string;
  onAccent: string;
  danger: string;
  chip: string;        // controls sitting on a picture
  chipHover: string;
  scrim: string;       // bottom gradient on a tile
  shadowLift: string;
  backdrop: string;
}

/** Shape, type and motion, the same in both modes. */
export interface Form {
  fontDisplay: string;
  fontUi: string;
  fontMono: string;
  displayWeight: number;
  displayTracking: string;
  labelTransform: "none" | "uppercase";
  labelTracking: string;
  labelFont: "ui" | "mono";
  /** px: display, title, heading, body, small, label */
  scale: { display: number; title: number; heading: number; body: number; small: number; label: number };
  rXs: number;
  rSm: number;
  rMd: number;
  rLg: number;
  rPill: number;       // section pills; 999 = round
  galleryGap: number;
  tileRadius: number;
  coverRadius: number;
  coverGap: number;
  sidebarW: number;
  headerH: number;
  ease: string;
  dur: number;         // ms, hover and colour changes
}

export interface Direction {
  id: DirectionId;
  name: string;
  short: string;
  ethos: string;
  principles: string[];
  form: Form;
  dark: Palette;
  light: Palette;
}

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

export const DIRECTIONS: Direction[] = [
  {
    id: "obsidian",
    name: "Obsidian Gallery",
    short: "Obsidian",
    ethos: "Near-black glass. The chrome goes quiet and monochrome so the art is the only colour on screen.",
    principles: [
      "No colour in the chrome. Selection and the current place are white, not orange.",
      "Hairlines at 6–8% white. Surfaces separate by a step of grey, never a box.",
      "12px gallery gutters, 10px tile corners: every picture gets its own frame of dark.",
    ],
    form: {
      fontDisplay: '"Inter Variable", ui-sans-serif, system-ui, sans-serif',
      fontUi: '"Inter Variable", ui-sans-serif, system-ui, sans-serif',
      fontMono: '"Geist Mono Variable", ui-monospace, monospace',
      displayWeight: 560,
      displayTracking: "-0.025em",
      labelTransform: "none",
      labelTracking: "0",
      labelFont: "ui",
      scale: { display: 30, title: 22, heading: 15, body: 14, small: 13, label: 12 },
      rXs: 6, rSm: 8, rMd: 12, rLg: 16, rPill: 999,
      galleryGap: 12, tileRadius: 10, coverRadius: 14, coverGap: 3,
      sidebarW: 248, headerH: 56,
      ease: EASE_OUT, dur: 160,
    },
    dark: {
      ground: "#09090b", ground2: "#0c0c0e",
      surface1: "#141416", surface2: "#1c1c1f", surface3: "#26262a",
      line: "rgba(255,255,255,0.07)", lineStrong: "rgba(255,255,255,0.13)",
      text: "#f4f4f5", text2: "#a1a1aa", text3: "#5d5d66",
      accent: "#fafafa", accentSoft: "rgba(255,255,255,0.08)", accentText: "#fafafa", onAccent: "#09090b",
      danger: "#f87171",
      chip: "rgba(9,9,11,0.48)", chipHover: "rgba(9,9,11,0.7)", scrim: "rgba(0,0,0,0.62)",
      shadowLift: "0 16px 48px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.08)",
      backdrop: "rgba(0,0,0,0.6)",
    },
    light: {
      ground: "#fafafa", ground2: "#f4f4f5",
      surface1: "#efeff1", surface2: "#e6e6e9", surface3: "#dcdce0",
      line: "rgba(9,9,11,0.08)", lineStrong: "rgba(9,9,11,0.14)",
      text: "#09090b", text2: "#52525b", text3: "#a1a1aa",
      accent: "#18181b", accentSoft: "rgba(9,9,11,0.06)", accentText: "#09090b", onAccent: "#fafafa",
      danger: "#dc2626",
      chip: "rgba(9,9,11,0.42)", chipHover: "rgba(9,9,11,0.62)", scrim: "rgba(0,0,0,0.55)",
      shadowLift: "0 16px 40px rgba(9,9,11,0.14), 0 0 0 1px rgba(9,9,11,0.08)",
      backdrop: "rgba(9,9,11,0.32)",
    },
  },
  {
    id: "darkroom",
    name: "Warm Darkroom",
    short: "Darkroom",
    ethos: "Espresso dark and warm paper-white type, like prints drying under a safelight. Editorial headings, quiet tools.",
    principles: [
      "Newsreader for names and titles, DM Sans for every control.",
      "Surfaces are warm charcoal steps; the one accent is a low ember, used only for where you are and what you chose.",
      "Soft 12px corners and 10px gutters, so a board reads like a contact print laid on a table.",
    ],
    form: {
      fontDisplay: '"Newsreader Variable", Georgia, serif',
      fontUi: '"DM Sans Variable", ui-sans-serif, system-ui, sans-serif',
      fontMono: '"Geist Mono Variable", ui-monospace, monospace',
      displayWeight: 420,
      displayTracking: "-0.015em",
      labelTransform: "none",
      labelTracking: "0.01em",
      labelFont: "ui",
      scale: { display: 34, title: 24, heading: 16, body: 14, small: 13, label: 12 },
      rXs: 6, rSm: 9, rMd: 12, rLg: 18, rPill: 999,
      galleryGap: 10, tileRadius: 12, coverRadius: 16, coverGap: 4,
      sidebarW: 256, headerH: 60,
      ease: "cubic-bezier(0.25, 1, 0.5, 1)", dur: 200,
    },
    dark: {
      ground: "#11100f", ground2: "#0d0c0b",
      surface1: "#1a1816", surface2: "#23201d", surface3: "#2d2925",
      line: "rgba(237,226,210,0.08)", lineStrong: "rgba(237,226,210,0.14)",
      text: "#ede6dc", text2: "#a89f93", text3: "#6b645b",
      accent: "#d08a5c", accentSoft: "rgba(208,138,92,0.14)", accentText: "#e7ad84", onAccent: "#1a120c",
      danger: "#e07a6a",
      chip: "rgba(17,16,15,0.5)", chipHover: "rgba(17,16,15,0.72)", scrim: "rgba(12,10,8,0.66)",
      shadowLift: "0 18px 50px rgba(0,0,0,0.55), 0 0 0 1px rgba(237,226,210,0.08)",
      backdrop: "rgba(8,7,6,0.62)",
    },
    light: {
      ground: "#f6f2ec", ground2: "#efe9e1",
      surface1: "#ebe4da", surface2: "#e2d9cd", surface3: "#d8cdbf",
      line: "rgba(40,30,20,0.09)", lineStrong: "rgba(40,30,20,0.16)",
      text: "#221d18", text2: "#6e655a", text3: "#a69c90",
      accent: "#a4582c", accentSoft: "rgba(164,88,44,0.1)", accentText: "#8f4a22", onAccent: "#fff8f2",
      danger: "#b8402f",
      chip: "rgba(34,29,24,0.42)", chipHover: "rgba(34,29,24,0.62)", scrim: "rgba(20,14,10,0.55)",
      shadowLift: "0 16px 40px rgba(60,40,20,0.16), 0 0 0 1px rgba(40,30,20,0.08)",
      backdrop: "rgba(34,29,24,0.3)",
    },
  },
  {
    id: "studio",
    name: "Editorial Studio",
    short: "Studio",
    ethos: "Graphite and architecture. A single crisp header strip, monospaced labels, and tactile hover states.",
    principles: [
      "Geist for text, Geist Mono for small uppercase labels and counts. Hierarchy comes from weight and case, not colour.",
      "Squarer 6px geometry and 8px gutters: a precise grid, like a plan drawing.",
      "One cool signal colour for selection. Hover lifts a surface one step, press sinks it.",
    ],
    form: {
      fontDisplay: '"Geist Variable", ui-sans-serif, system-ui, sans-serif',
      fontUi: '"Geist Variable", ui-sans-serif, system-ui, sans-serif',
      fontMono: '"Geist Mono Variable", ui-monospace, monospace',
      displayWeight: 600,
      displayTracking: "-0.03em",
      labelTransform: "uppercase",
      labelTracking: "0.08em",
      labelFont: "mono",
      scale: { display: 28, title: 20, heading: 14, body: 14, small: 13, label: 11 },
      rXs: 4, rSm: 6, rMd: 8, rLg: 12, rPill: 6,
      galleryGap: 8, tileRadius: 6, coverRadius: 8, coverGap: 2,
      sidebarW: 240, headerH: 52,
      ease: EASE_OUT, dur: 140,
    },
    dark: {
      ground: "#0e0f10", ground2: "#0b0c0d",
      surface1: "#16181a", surface2: "#1e2023", surface3: "#282b2f",
      line: "#212427", lineStrong: "#2f3337",
      text: "#f2f2f0", text2: "#9a9ea3", text3: "#5c6166",
      accent: "#9db2ff", accentSoft: "rgba(157,178,255,0.12)", accentText: "#b7c6ff", onAccent: "#0b0e1a",
      danger: "#ff7a6b",
      chip: "rgba(14,15,16,0.5)", chipHover: "rgba(14,15,16,0.74)", scrim: "rgba(0,0,0,0.6)",
      shadowLift: "0 12px 36px rgba(0,0,0,0.55), 0 0 0 1px #2f3337",
      backdrop: "rgba(0,0,0,0.58)",
    },
    light: {
      ground: "#f4f4f2", ground2: "#ececea",
      surface1: "#e8e8e5", surface2: "#deded9", surface3: "#d2d2cc",
      line: "#dcdcd7", lineStrong: "#c9c9c3",
      text: "#111213", text2: "#5a5e63", text3: "#9a9da1",
      accent: "#3451d1", accentSoft: "rgba(52,81,209,0.1)", accentText: "#2a43b3", onAccent: "#ffffff",
      danger: "#c8372a",
      chip: "rgba(17,18,19,0.44)", chipHover: "rgba(17,18,19,0.64)", scrim: "rgba(0,0,0,0.55)",
      shadowLift: "0 12px 32px rgba(17,18,19,0.14), 0 0 0 1px #c9c9c3",
      backdrop: "rgba(17,18,19,0.3)",
    },
  },
];

export const byId = (id: DirectionId) => DIRECTIONS.find((d) => d.id === id) || DIRECTIONS[0];

/** The CSS variables for one direction in one mode: --ds-* for the workbench, plus the app's own names, so shadcn
 *  components and the app's index.css read the same values. */
export function vars(d: Direction, mode: Mode): Record<string, string> {
  const p = d[mode];
  const f = d.form;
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
    "--ds-accent-text": p.accentText,
    "--ds-on-accent": p.onAccent,
    "--ds-danger": p.danger,
    "--ds-chip": p.chip,
    "--ds-chip-hover": p.chipHover,
    "--ds-scrim": p.scrim,
    "--ds-shadow-lift": p.shadowLift,
    "--ds-backdrop": p.backdrop,
    "--ds-font-display": f.fontDisplay,
    "--ds-font-ui": f.fontUi,
    "--ds-font-mono": f.fontMono,
    "--ds-font-label": f.labelFont === "mono" ? f.fontMono : f.fontUi,
    "--ds-display-weight": String(f.displayWeight),
    "--ds-display-tracking": f.displayTracking,
    "--ds-label-transform": f.labelTransform,
    "--ds-label-tracking": f.labelTracking,
    "--ds-size-display": px(f.scale.display),
    "--ds-size-title": px(f.scale.title),
    "--ds-size-heading": px(f.scale.heading),
    "--ds-size-body": px(f.scale.body),
    "--ds-size-small": px(f.scale.small),
    "--ds-size-label": px(f.scale.label),
    "--ds-r-xs": px(f.rXs),
    "--ds-r-sm": px(f.rSm),
    "--ds-r-md": px(f.rMd),
    "--ds-r-lg": px(f.rLg),
    "--ds-r-pill": px(f.rPill),
    "--ds-gallery-gap": px(f.galleryGap),
    "--ds-tile-radius": px(f.tileRadius),
    "--ds-cover-radius": px(f.coverRadius),
    "--ds-cover-gap": px(f.coverGap),
    "--ds-sidebar-w": px(f.sidebarW),
    "--ds-header-h": px(f.headerH),
    "--ds-ease": f.ease,
    "--ds-dur": `${f.dur}ms`,
    // The app's names (src/index.css), so shared components follow the direction too.
    "--bg": p.ground,
    "--surface-1": p.surface1,
    "--surface-2": p.surface2,
    "--line": p.line,
    "--text": p.text,
    "--text-2": p.text2,
    "--text-3": p.text3,
    "--brand": p.accent,
    "--brand-hover": p.accentText,
    "--brand-soft": p.accentSoft,
    "--brand-text": p.accentText,
    "--on-brand": p.onAccent,
    "--danger": p.danger,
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

const block = (sel: string, v: Record<string, string>) =>
  `${sel} {\n${Object.entries(v).map(([k, x]) => `  ${k}: ${x};`).join("\n")}\n  color-scheme: ${sel.includes('"light"') ? "light" : "dark"};\n}`;

/** Every direction × mode as scoped CSS: [data-direction="…"][data-theme="…"]. */
export function stylesheet(): string {
  const out: string[] = [];
  for (const d of DIRECTIONS)
    for (const m of ["dark", "light"] as Mode[])
      out.push(block(`[data-direction="${d.id}"][data-theme="${m}"]`, vars(d, m)));
  return out.join("\n");
}

/** The block to paste into src/index.css when this direction ships. */
export function exportCss(d: Direction): string {
  return [`/* MoodyBoards: ${d.name} */`, block(":root,\n[data-theme=\"dark\"]", vars(d, "dark")), block('[data-theme="light"]', vars(d, "light"))].join("\n");
}
