// The font pairings on offer. Each sets three voices: a sans to read and press, a serif for poems, a mono for values.
// Files come from @fontsource (imported in fonts.css), and a browser only downloads a family once something uses it.

export interface Pairing {
  id: string;
  name: string;
  /** one line on its character */
  note: string;
  ui: string;
  serif: string;
  mono: string;
  /** CSS stacks, quoted family first */
  uiStack: string;
  serifStack: string;
  monoStack: string;
  /** which voice sets the large headings */
  display: "ui" | "serif";
  displayWeight: number;
  /** the landing statement, a step larger and lighter */
  heroWeight: number;
  displayTracking: string;
  /** evens out faces that draw small on the same size */
  displayScale: number;
  poemSize: number;
  /** OpenType alternates for the sans; they mean something different in every family */
  features: string;
  /** the imports the app needs to use it */
  packages: string[];
}

const sans = (f: string) => `"${f}", "Helvetica Neue", Arial, sans-serif`;
const serif = (f: string) => `"${f}", Georgia, serif`;
const mono = (f: string) => `"${f}", ui-monospace, monospace`;

const NEWSREADER = { serif: "Newsreader", serifStack: serif("Newsreader Variable") };
const GEIST_MONO = { mono: "Geist Mono", monoStack: mono("Geist Mono Variable") };
const SANS_DISPLAY = { display: "ui", displayWeight: 500, heroWeight: 400, displayTracking: "-0.022em", displayScale: 1, poemSize: 15, features: "normal" } as const;
const V = "@fontsource-variable/";

export const PAIRINGS: Pairing[] = [
  {
    ...SANS_DISPLAY, ...NEWSREADER, ...GEIST_MONO, id: "inter", name: "Inter", note: "The baseline. Even and quiet.",
    ui: "Inter", uiStack: sans("Inter Variable"), features: '"cv11", "ss03"',
    packages: [`${V}inter`, `${V}newsreader`, `${V}geist-mono`],
  },
  {
    ...SANS_DISPLAY, ...NEWSREADER, id: "plex", name: "IBM Plex", note: "Archival, warm, a little technical.",
    ui: "IBM Plex Sans", uiStack: sans("IBM Plex Sans Variable"), mono: "IBM Plex Mono", monoStack: mono("IBM Plex Mono"),
    packages: [`${V}ibm-plex-sans`, `${V}newsreader`, "@fontsource/ibm-plex-mono/400.css", "@fontsource/ibm-plex-mono/500.css"],
  },
  {
    ...SANS_DISPLAY, ...GEIST_MONO, id: "instrument", name: "Instrument", note: "Sharp editorial contrast. The serif takes the headings.",
    ui: "Instrument Sans", uiStack: sans("Instrument Sans Variable"), serif: "Instrument Serif", serifStack: serif("Instrument Serif"),
    display: "serif", displayWeight: 400, displayTracking: "-0.012em", displayScale: 1.2, poemSize: 18,
    packages: [`${V}instrument-sans`, "@fontsource/instrument-serif", `${V}geist-mono`],
  },
  {
    ...SANS_DISPLAY, ...NEWSREADER, id: "space", name: "Space Grotesk", note: "Architectural, slightly quirky.",
    ui: "Space Grotesk", uiStack: sans("Space Grotesk Variable"), mono: "JetBrains Mono", monoStack: mono("JetBrains Mono Variable"),
    displayTracking: "-0.03em",
    packages: [`${V}space-grotesk`, `${V}newsreader`, `${V}jetbrains-mono`],
  },
  {
    ...SANS_DISPLAY, ...GEIST_MONO, id: "work", name: "Work + Fraunces", note: "A modernist grotesque beside an expressive serif.",
    ui: "Work Sans", uiStack: sans("Work Sans Variable"), serif: "Fraunces", serifStack: serif("Fraunces Variable"),
    displayTracking: "-0.028em",
    packages: [`${V}work-sans`, `${V}fraunces/opsz.css`, `${V}geist-mono`],
  },
  {
    ...SANS_DISPLAY, ...NEWSREADER, ...GEIST_MONO, id: "archivo", name: "Archivo", note: "Swiss gallery neutrality.",
    ui: "Archivo", uiStack: sans("Archivo Variable"), displayTracking: "-0.018em",
    packages: [`${V}archivo`, `${V}newsreader`, `${V}geist-mono`],
  },
];

export const pairingById = (id: string | null) => PAIRINGS.find((p) => p.id === id) ?? PAIRINGS[0];
