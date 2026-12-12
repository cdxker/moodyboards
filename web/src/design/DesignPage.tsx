// The MoodyBoards design system: an archive's manners, drawn live with real boards and pictures.
// Black, white and neutral grays only. Light by default, dark (true black) on T. Every value comes from tokens.ts; "Copy CSS" hands back
// the block for src/index.css. Served at /design.html (and #design in the app).
import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Moon, MoreHorizontal, Plus, Search, Sun } from "lucide-react";
import { FORM, PALETTE, exportCss, stylesheet, type Mode, type Palette } from "./tokens";
import { pairingById, type Pairing } from "./fonts";
import { FontMenu } from "./FontMenu";
import { useLibrary, hasPicture, type Library } from "./data";
import { AppPreview, Block } from "./AppPreview";
import { Landing } from "./Landing";
import { thumbUrl } from "@/lib/api";
import { ago } from "@/lib/format";
import type { Item } from "@/lib/types";
import "./workbench.css";

// A new key, so everyone starts on the light default once; after that T is remembered.
const KEY_MODE = "moody:ds-theme";
const KEY_FONT = "moody:ds-font";

const RULES: [string, string][] = [
  ["The work is the only thing with presence.", "A board opens straight into its pictures. No top bar; the sidebar does the navigating."],
  ["One-pixel rules, square corners.", "Frames are drawn, not filled. Corners are 0, controls 2px at most."],
  ["Controls are words.", "Text that darkens on hover and underlines when chosen. A box only for the one primary action."],
  ["Wide gutters.", "20px between blocks, captions underneath, so every picture sits on its own paper."],
  ["No colour of its own.", "Black, white and neutral grays, with no coloured labels. The artwork supplies all the colour."],
];

/** The mode lives on <html>, so Radix menus (portalled to <body>) pick it up too. T flips it. */
function useMode() {
  const [mode, setMode] = useState<Mode>(() => {
    try { return localStorage.getItem(KEY_MODE) === "dark" ? "dark" : "light"; } catch { return "light"; }
  });
  useEffect(() => {
    const h = document.documentElement;
    const prev = h.dataset.theme;
    h.dataset.theme = mode;
    try { localStorage.setItem(KEY_MODE, mode); } catch { /* private mode */ }
    return () => { if (prev) h.dataset.theme = prev; };
  }, [mode]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof Element && e.target.closest("input,textarea,[contenteditable],[role=menu]"))) return;
      if (e.key === "t" || e.key === "T") setMode((m) => (m === "dark" ? "light" : "dark"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return { mode, setMode };
}

/** The font pairing. Its families are tokens too, so one change reaches every preview, both tabs and Copy CSS. */
function useFont() {
  const [font, setFont] = useState<Pairing>(() => {
    try { return pairingById(localStorage.getItem(KEY_FONT)); } catch { return pairingById(null); }
  });
  const choose = (id: string) => {
    setFont(pairingById(id));
    try { localStorage.setItem(KEY_FONT, id); } catch { /* private mode */ }
  };
  return { font, choose };
}

type Tab = "system" | "landing";

/** System or Landing. On its own page the tab lives in the URL (#landing), so it can be linked and Back works;
 *  inside the app the hash belongs to the app's router, so it is plain state. */
function useTab(standalone: boolean) {
  const read = (): Tab => (standalone && location.hash === "#landing" ? "landing" : "system");
  const [tab, setTab] = useState<Tab>(read);
  useEffect(() => {
    if (!standalone) return;
    const sync = () => setTab(read());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [standalone]);
  const go = (t: Tab) => {
    if (t === tab) return;
    if (standalone) history.pushState(null, "", t === "landing" ? "#landing" : location.pathname + location.search);
    setTab(t);
    window.scrollTo(0, 0);
  };
  return { tab, go };
}

/* ---------- pieces ---------- */

function Section({ id, n, title, note, children }: { id: string; n: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="ds-section">
      <div className="ds-section-head">
        <div className="ds-index">{n}</div>
        <div className="min-w-0">
          <h2 className="ds-title m-0">{title}</h2>
          {note && <p>{note}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function pictures(items: Item[], n: number) {
  const seen = new Set<string>();
  return items.filter((it) => hasPicture(it) && !seen.has(it.id) && seen.add(it.id)).slice(0, n);
}

/** A board cover's preview: up to four of its pictures, plainly tiled. No pictures: a poem on paper, or nothing. */
export function Collage({ items }: { items: Item[] }) {
  const pics = pictures(items, 4);
  if (!pics.length) {
    const poem = items.find((i) => i.kind === "poem");
    return (
      <div className="ds-collage" data-n="1">
        {poem ? <div className="ds-poem !max-h-none !p-4 !text-[12px]">{(poem.body || poem.title || "").slice(0, 260)}</div>
          : <div className="ds-collage-empty">Empty</div>}
      </div>
    );
  }
  return (
    <div className="ds-collage" data-n={pics.length}>
      {pics.map((it) => <div key={it.id}><img src={thumbUrl(it.id)} alt="" loading="lazy" decoding="async" /></div>)}
    </div>
  );
}

function Covers({ lib }: { lib: Library }) {
  return (
    <div className="ds-covers">
      {lib.covers.map(({ board: b, items }) => (
        <div key={b.id} className="ds-cover" role="link" tabIndex={0}>
          <Collage items={items} />
          <div className="ds-cover-body">
            <div className="ds-cover-name">{b.name}</div>
            <div className="ds-meta">
              {b.total.toLocaleString()} blocks{b.children.length ? ` · ${b.children.length} sections` : ""}{b.updated_at ? ` · ${ago(b.updated_at)}` : ""}
            </div>
          </div>
        </div>
      ))}
      <button type="button" className="ds-cover">
        <div className="ds-collage" data-n="1"><div className="ds-collage-empty !bg-transparent"><Plus className="size-5" /></div></div>
        <div className="ds-cover-body"><div className="ds-cover-name">New board</div><div className="ds-meta">Gather work around one feeling</div></div>
      </button>
      {!lib.ready && <p className="ds-muted">Loading boards…</p>}
    </div>
  );
}

/* ---------- tokens ---------- */

const GROUPS: [string, [keyof Palette, string, string][]][] = [
  ["Paper and ink", [
    ["ground", "Paper", "--ds-ground"],
    ["ground2", "Well", "--ds-ground-2"],
    ["ink", "Ink", "--ds-ink · titles, chosen"],
    ["text", "Text", "--ds-text · body"],
  ]],
  ["Grays", [
    ["wash1", "Wash 1", "--ds-wash-1 · hover"],
    ["wash2", "Wash 2", "--ds-wash-2 · pressed"],
    ["line", "Rule", "--ds-line · 1px"],
    ["lineStrong", "Rule strong", "--ds-line-strong"],
    ["text2", "Text 2", "--ds-text-2 · metadata"],
    ["text3", "Text 3", "--ds-text-3 · counts"],
  ]],
];

/** The pairing's three voices, each in its own face. */
function Specimen({ font }: { font: Pairing }) {
  const voices: [string, string, string, string, string][] = [
    ["Sans", font.display === "serif" ? "Titles, body, controls" : "Headings, body, controls", font.ui, font.uiStack, "A desk-kit drummer, the Siren, and a lot of rain."],
    ["Serif", font.display === "serif" ? "Large headings, poems" : "Poems", font.serif, font.serifStack, "I keep the window open so the rain can find me"],
    ["Mono", "Values, indexes, code", font.mono, font.monoStack, "1,170 blocks / 20px / #111111"],
  ];
  return (
    <div className="ds-panel col-span-12">
      <div className="ds-panel-head"><div className="ds-heading">Fonts: {font.name}</div><span className="ds-meta">{font.note}</span></div>
      <div className="ds-specimen">
        {voices.map(([role, use, name, stack, line]) => (
          <div key={role}>
            <div className="ds-small ds-ink">{name}</div>
            <div className="ds-meta">{role}. {use}</div>
            <div style={{ fontFamily: stack }}>
              <div className="ds-specimen-aa" aria-hidden="true">Aa</div>
              <p className="ds-specimen-set">ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 &amp;?!</p>
              <p className="ds-specimen-line">{line}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Tokens({ mode, font }: { mode: Mode; font: Pairing }) {
  const p = PALETTE[mode];
  const f = FORM;
  const [copied, setCopied] = useState(false);
  const css = useMemo(() => exportCss(font), [font]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(css); setCopied(true); setTimeout(() => setCopied(false), 1400); } catch { /* no clipboard */ }
  };
  const TYPE: [string, string, string, string][] = [
    ["ds-display", "Display", `${Math.round(f.scale.display * font.displayScale)} / ${font.displayWeight}`, "Out of This Skin"],
    ["ds-title", "Title", `${f.scale.title} / 500`, "Mood B: Wet Lens"],
    ["ds-heading", "Heading", `${f.scale.heading} / 500`, "Characters"],
    ["", "Body", `${f.scale.body} / 400`, "Y2K rain rock, a desk-kit drummer and the Siren."],
    ["ds-meta", "Meta", `${f.scale.meta} / 400 · tabular`, "1,170 blocks · 4 sections · 15h"],
  ];
  return (
    <div className="ds-grid">
      {GROUPS.map(([g, rows]) => (
        <div key={g} className="ds-panel col-span-12">
          <div className="ds-panel-head"><div className="ds-heading">{g}</div><span className="ds-meta">{mode}</span></div>
          <div className="ds-swatches">
            {rows.map(([k, name, v]) => (
              <div key={k} className="ds-swatch">
                <i style={{ background: p[k] }} />
                <div className="min-w-0"><b>{name}</b><code>{p[k]}</code><code>{v}</code></div>
              </div>
            ))}
          </div>
        </div>
      ))}

      <Specimen font={font} />

      <div className="ds-panel col-span-12 lg:col-span-7">
        <div className="ds-panel-head"><div className="ds-heading">Type</div><span className="ds-meta">{font.ui}, {font.serif} for {font.display === "serif" ? "large headings and poems" : "poems"}</span></div>
        {TYPE.map(([cls, name, spec, sample]) => (
          <div key={name} className="ds-type-row">
            <div><div className="ds-small ds-ink">{name}</div><code className="ds-mono ds-faint text-[11px]">{spec}</code></div>
            <p className={cls}>{sample}</p>
          </div>
        ))}
        <div className="ds-type-row">
          <div><div className="ds-small ds-ink">Poem</div><code className="ds-mono ds-faint text-[11px]">{font.poemSize} / {font.serif}</code></div>
          <p className="ds-poem !max-h-none !py-3">I keep the window open so the rain can find me</p>
        </div>
      </div>

      <div className="ds-panel col-span-12 lg:col-span-5">
        <div className="ds-panel-head"><div className="ds-heading">Shape, space, motion</div></div>
        <dl className="ds-kv m-0">
          <dt>Frames, blocks, tiles</dt><dd>{f.radius}px corners</dd>
          <dt>Fields, buttons, menus</dt><dd>{f.radiusControl}px corners</dd>
          <dt>Rules</dt><dd>{f.rule}px</dd>
          <dt>Gallery gutter</dt><dd>{f.galleryGap}px</dd>
          <dt>Caption gap</dt><dd>7px under the block</dd>
          <dt>Cover tiles</dt><dd>{f.coverGap}px apart</dd>
          <dt>Sidebar</dt><dd>{f.sidebarW}px</dd>
          <dt>Hover / colour</dt><dd>{f.dur}ms</dd>
          <dt>Press</dt><dd>opacity 0.7</dd>
          <dt>Easing</dt><dd className="truncate">{f.ease}</dd>
        </dl>
      </div>

      <div className="ds-panel col-span-12">
        <div className="ds-panel-head">
          <div className="ds-heading">CSS</div>
          <span className="ds-meta">Light and dark, with the app's own variable names mapped. Paste into src/index.css to restyle the app.</span>
          <button type="button" className="ds-btn ml-auto" onClick={copy}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy CSS"}</button>
        </div>
        <pre className="ds-code">{css}</pre>
      </div>
    </div>
  );
}

/* ---------- parts ---------- */

function Parts({ pics }: { pics: Item[] }) {
  const [on, setOn] = useState("Save to board");
  const states: [string, boolean, boolean, boolean][] = [["Rest", false, false, false], ["Hover", false, false, true], ["Selected", true, false, true], ["Liked", false, true, false]];
  return (
    <div className="ds-grid">
      <div className="ds-panel col-span-12 lg:col-span-6">
        <div className="ds-panel-head"><div className="ds-heading">Text controls</div></div>
        <div className="mb-3 flex flex-wrap items-baseline gap-5">
          {["Like", "Save to board", "Export"].map((n) => (
            <button key={n} type="button" className="ds-link" aria-pressed={on === n} onClick={() => setOn(n)}>{n}</button>
          ))}
        </div>
        <p className="ds-meta m-0">Gray at rest, ink on hover with a faint rule, ink with a 1px underline when chosen. The selection strip and every quiet action work this way.</p>

        <div className="ds-panel-head mt-8"><div className="ds-heading">Buttons</div></div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" className="ds-btn ds-btn--primary">Create board</button>
          <button type="button" className="ds-btn">Save to board</button>
          <button type="button" className="ds-btn" aria-pressed="true">Chosen</button>
          <button type="button" className="ds-btn ds-btn--icon" aria-label="More"><MoreHorizontal /></button>
        </div>
        <p className="ds-meta m-0">A 1px frame, 2px corners. Ink fill only for the one primary action on a screen.</p>

        <div className="ds-panel-head mt-8"><div className="ds-heading">Field</div></div>
        <label className="ds-field"><Search /><input placeholder="What are you looking for?" aria-label="Search" /><kbd>/</kbd></label>
      </div>

      <div className="ds-panel col-span-12 lg:col-span-6">
        <div className="ds-panel-head"><div className="ds-heading">Blocks</div></div>
        <div className="grid grid-cols-4 gap-[var(--ds-gallery-gap)]">
          {states.map(([label, sel, liked, force], i) => (
            <figure key={label} className="m-0">
              {pics[i] ? <Block it={{ ...pics[i], w: 4, h: 5 }} selected={sel} liked={liked} force={force} /> : <div className="ds-block-media aspect-[4/5]" />}
              <figcaption className="ds-meta mt-1 !text-[var(--ds-text-3)]">{label}</figcaption>
            </figure>
          ))}
        </div>
        <p className="ds-meta mt-4 mb-0">No overlays on the art. Select and like are two 22px paper squares that appear on hover; selection draws a 1px ink frame 4px outside the picture. The title sits underneath.</p>

        <div className="ds-panel-head mt-8"><div className="ds-heading">Selection strip</div></div>
        <div className="relative h-[52px] border border-[var(--ds-line)]">
          <div className="ds-selbar">
            <span className="ds-small ds-ink">3 selected</span>
            <button type="button" className="ds-link">Like</button>
            <button type="button" className="ds-link">Save to board</button>
            <button type="button" className="ds-link">Export</button>
            <button type="button" className="ds-btn ds-btn--primary ml-auto">Done</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- page ---------- */

const TOC: [string, string][] = [["page", "Project page"], ["covers", "Moodboards"], ["tokens", "Tokens"], ["parts", "Parts"]];

export function DesignPage({ standalone = false }: { standalone?: boolean }) {
  const { mode, setMode } = useMode();
  const { font, choose } = useFont();
  const css = useMemo(() => stylesheet(font), [font]);
  const { tab, go } = useTab(standalone);
  const lib = useLibrary();
  const appUrl = standalone ? import.meta.env.VITE_APP_URL || "/" : "#organize";
  const pics = useMemo(() => pictures(lib.project?.items || [], 8), [lib.project]);

  return (
    <div className="ds-root">
      <style>{css}</style>
      <header className="ds-topbar">
        <span className="ds-wordmark">MoodyBoards <span className="max-sm:hidden font-normal text-[var(--ds-text-3)]">/ Design system</span></span>
        <nav className="flex gap-5" aria-label="Pages">
          <button type="button" className="ds-link" aria-current={tab === "system"} onClick={() => go("system")}>System</button>
          <button type="button" className="ds-link" aria-current={tab === "landing"} onClick={() => go("landing")}>Landing</button>
        </nav>
        {tab === "system" && <span className="ds-topbar-sep hidden min-[1001px]:block" />}
        {tab === "system" && <nav className="ds-toc" aria-label="Sections">
          {TOC.map(([id, l]) => <a key={id} href={`#${id}`} className="ds-link">{l}</a>)}
        </nav>}
        <div className="ds-topbar-end ml-auto flex items-center gap-5">
          <a href={appUrl} className="ds-link max-md:!hidden">Open app</a>
          <FontMenu font={font} onChange={choose} />
          <div className="ds-toggle" role="group" aria-label="Light or dark (T)">
            <button type="button" aria-pressed={mode === "light"} onClick={() => setMode("light")}><Sun /><span className="max-sm:sr-only">Light</span></button>
            <button type="button" aria-pressed={mode === "dark"} onClick={() => setMode("dark")}><Moon /><span className="max-sm:sr-only">Dark</span><kbd className="max-sm:!hidden">T</kbd></button>
          </div>
        </div>
      </header>

      {tab === "landing" ? <Landing lib={lib} appUrl={appUrl} /> : <main className="ds-wrap">
        <section className="pt-20 pb-4">
          <div className="ds-index mb-5">MoodyBoards design system · {mode === "light" ? "Light, the default" : "Dark"}</div>
          <h1 className="ds-display ds-display--hero m-0 max-w-[18ch]">An archive for what moves you.</h1>
          <p className="ds-muted mt-6 mb-14 max-w-[56ch] text-[17px] leading-relaxed">
            Paper, ink and a few grays. Thin rules, square corners, wide gutters, and controls that are words. The work is the only thing on the page with presence.
          </p>
          <ol className="ds-rules m-0 list-none p-0">
            {[...RULES, [`${font.ui} to read and press, ${font.serif} for ${font.display === "serif" ? "headings and poems" : "poems"}.`, "Counts are tabular and gray; titles are ink."]].map(([b, t], i) => (
              <li key={b}><span>0{i + 1}</span><span><b>{b}</b>{t}</span></li>
            ))}
          </ol>
        </section>

        <Section id="page" n="01" title="Project page" note="The sidebar, then straight into the artwork. Pick a section from the tree and the gallery follows. Nothing is saved.">
          <AppPreview lib={lib} />
        </Section>

        <Section id="covers" n="02" title="Moodboards" note="Every top-level board in a 1px frame: up to four of its own pictures, its name, and one gray line.">
          <Covers lib={lib} />
        </Section>

        <Section id="tokens" n="03" title="Tokens" note={`Every value the system uses, shown in ${mode}. Each preview on this page reads only these.`}>
          <Tokens mode={mode} font={font} />
        </Section>

        <Section id="parts" n="04" title="Parts" note="The small pieces the pages are built from, in their states.">
          <Parts pics={pics} />
        </Section>

        <footer className="ds-meta mt-20 flex flex-wrap gap-x-8 gap-y-1 border-t border-[var(--ds-line)] py-8">
          <span>Tokens: web/src/design/tokens.ts</span>
          <span>Styles: web/src/design/workbench.css</span>
          <span>The app adopts it by pasting Copy CSS into web/src/index.css.</span>
        </footer>
      </main>}
    </div>
  );
}
