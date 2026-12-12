// The MoodyBoards design system: an archive, not an app. Black, white and neutral grays, 1px rules, square corners
// and wide gutters. The interface has no colour of its own: the artwork supplies all of it.
// Light (white paper, black ink) is the default; dark (true black, white ink) is the second mode, on T.
//
// One source: the design page injects these as CSS variables on <html>, lists them in the token tables, and
// "Copy CSS" hands back the block to paste into src/index.css when the app is restyled.

import type { Pairing } from "./fonts";

export type Mode = "light" | "dark";

/** Colours that change with the mode. */
export interface Palette {
  ground: string;      // the page: paper
  ground2: string;     // a recessed well: code
  wash1: string;       // the quietest fill: hover rows, empty blocks, poems
  wash2: string;       // pressed, chosen rows
  line: string;        // hairline rules
  lineStrong: string;  // hovered frames, field edges
  ink: string;         // titles, the chosen thing
  text: string;        // body
  text2: string;       // metadata
  text3: string;       // counts, hints
  shadowMenu: string;
}

/** Shape, type sizes and motion: the same in both modes. The families come from the chosen pairing in fonts.ts. */
export const FORM = {
  /** px */
  scale: { display: 44, title: 20, heading: 15, body: 14, small: 13, meta: 12 },
  radius: 0,          // frames, blocks, tiles, the app frame
  radiusControl: 2,   // fields, boxed buttons, menus
  galleryGap: 20,
  coverGap: 2,
  sidebarW: 232,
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
    shadowMenu: "0 6px 24px rgba(0,0,0,0.08)",
  },
  dark: {
    ground: "#000000", ground2: "#0a0a0a",
    wash1: "#0f0f0f", wash2: "#181818",
    line: "#222222", lineStrong: "#3a3a3a",
    ink: "#ffffff", text: "#f0f0f0", text2: "#8f8f8f", text3: "#5a5a5a",
    shadowMenu: "0 8px 28px rgba(0,0,0,0.6)",
  },
};

/** The CSS variables for one mode and one font pairing: --ds-* for the design page, plus the app's own names from src/index.css,
 *  so shadcn components (menus, dialogs) read the same values. */
export function vars(mode: Mode, font: Pairing): Record<string, string> {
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
    "--ds-shadow-menu": p.shadowMenu,
    "--ds-font-ui": font.uiStack,
    "--ds-font-poem": font.serifStack,
    "--ds-font-mono": font.monoStack,
    "--ds-font-display": font.display === "serif" ? font.serifStack : font.uiStack,
    "--ds-font-features": font.features,
    "--ds-display-weight": String(font.displayWeight),
    "--ds-hero-weight": String(font.heroWeight),
    "--ds-display-tracking": font.displayTracking,
    "--ds-display-scale": String(font.displayScale),
    "--ds-size-display": px(f.scale.display),
    "--ds-size-title": px(f.scale.title),
    "--ds-size-heading": px(f.scale.heading),
    "--ds-size-body": px(f.scale.body),
    "--ds-size-small": px(f.scale.small),
    "--ds-size-meta": px(f.scale.meta),
    "--ds-size-poem": px(font.poemSize),
    "--ds-radius": px(f.radius),
    "--ds-radius-control": px(f.radiusControl),
    "--ds-gallery-gap": px(f.galleryGap),
    "--ds-cover-gap": px(f.coverGap),
    "--ds-sidebar-w": px(f.sidebarW),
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
    "--danger": p.ink,
    "--paper": p.wash1,
    "--ink": p.text,
    "--shadow-lift": `${p.shadowMenu}, 0 0 0 1px ${p.lineStrong}`,
    "--popover": p.ground,
    "--accent": p.wash1,
    "--sidebar": p.ground,
    "--sidebar-accent": p.wash1,
    "--radius": px(f.radiusControl),
  };
}

const block = (sel: string, mode: Mode, font: Pairing) =>
  `${sel} {\n${Object.entries(vars(mode, font)).map(([k, x]) => `  ${k}: ${x};`).join("\n")}\n  color-scheme: ${mode};\n}`;

/** Both modes, keyed on <html data-theme>. html[…] outranks index.css's own [data-theme] palette. */
export const stylesheet = (font: Pairing) => [block('html[data-theme="light"]', "light", font), block('html[data-theme="dark"]', "dark", font)].join("\n");

/** The block to paste into src/index.css when the app adopts the system: light is the default. */
export const exportCss = (font: Pairing) =>
  [
    `/* MoodyBoards design system. Fonts: ${font.ui}, ${font.serif}, ${font.mono}.\n   Add these at the top of the file, with the other imports:\n${font.packages.map((p) => `   @import "${p}";`).join("\n")} */`,
    block(':root,\n[data-theme="light"]', "light", font),
    block('[data-theme="dark"]', "dark", font),
    "@theme inline {\n  --font-sans: var(--ds-font-ui);\n  --font-serif: var(--ds-font-poem);\n  --font-mono: var(--ds-font-mono);\n}",
  ].join("\n");
