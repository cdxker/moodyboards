// The MoodyBoards design system: one look, drawn live with real boards and pictures. Dark by default, light as
// the second mode (T). Every value comes from tokens.ts; "Copy CSS" hands back the block for src/index.css.
// Served at /design.html (and #design in the app).
import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Heart, Layers, Moon, MoreHorizontal, Plus, Search, Sun, X } from "lucide-react";
import { FORM, PALETTE, exportCss, stylesheet, type Mode, type Palette } from "./tokens";
import { useLibrary, hasPicture, type Library } from "./data";
import { AppPreview } from "./AppPreview";
import { thumbUrl } from "@/lib/api";
import { ago } from "@/lib/format";
import type { Board, Item } from "@/lib/types";
import "./workbench.css";

const KEY_MODE = "moody:ds-mode";
const CSS = stylesheet();

const RULES = [
  "The art is the only colour. Chrome is monochrome: greys, hairlines and white.",
  "Selection and the current place are white in dark, ink in light. The heart is the one coloured mark.",
  "Surfaces separate by a step of grey, never a box. Hairlines sit at 7–13% white.",
  "12px gallery gaps and 10px tile corners: every picture gets its own frame of dark.",
  "One row of header per page. Rare actions live in the ⋯ menu, not in buttons.",
  "Inter for everything you read and press. Newsreader only for poems on paper.",
];

/** The mode lives on <html>, so Radix menus (portalled to <body>) pick it up too. T flips it. */
function useMode() {
  const [mode, setMode] = useState<Mode>(() => {
    try { const v = localStorage.getItem(KEY_MODE); return v === "light" ? "light" : "dark"; } catch { return "dark"; }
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

/* ---------- pieces ---------- */

function Section({ id, n, title, note, children }: { id: string; n: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="ds-section">
      <div className="ds-section-head">
        <div className="min-w-0 flex-1">
          <div className="ds-index">{n}</div>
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

/** A board cover: up to four of its pictures as one collage. No pictures: a poem on paper, or the board's initial. */
export function Collage({ board, items }: { board: Pick<Board, "name">; items: Item[] }) {
  const pics = pictures(items, 4);
  if (!pics.length) {
    const poem = items.find((i) => i.kind === "poem");
    return (
      <div className="ds-collage" data-n="1">
        {poem ? <div className="ds-tile--paper !max-h-none overflow-hidden !text-[12px]">{(poem.body || poem.title || "").slice(0, 260)}</div>
          : <div className="ds-collage-empty">{board.name.trim().charAt(0).toUpperCase()}</div>}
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
  const name = (id: string) => lib.boards.find((b) => b.id === id)?.name || "";
  return (
    <div className="ds-covers">
      {lib.covers.map(({ board: b, items }) => (
        <div key={b.id} className="ds-cover" role="link" tabIndex={0}>
          <Collage board={b} items={items} />
          <div className="min-w-0 px-0.5">
            <div className="ds-cover-name">{b.name}</div>
            <div className="ds-cover-meta">
              {b.total.toLocaleString()} saved{b.children.length ? ` · ${b.children.length} sections` : ""}{b.updated_at ? ` · ${ago(b.updated_at)}` : ""}
            </div>
            {b.children.length > 0 && (
              <div className="ds-cover-tags">{b.children.slice(0, 4).map((id) => <span key={id} className="ds-tag">{name(id)}</span>)}</div>
            )}
          </div>
        </div>
      ))}
      <button type="button" className="ds-cover">
        <div className="ds-collage" data-n="1">
          <div className="grid place-items-center" style={{ boxShadow: "inset 0 0 0 1px var(--ds-line-strong)", borderRadius: "inherit", background: "transparent" }}>
            <Plus className="size-6 text-[var(--ds-text-3)]" />
          </div>
        </div>
        <div className="px-0.5"><div className="ds-cover-name ds-muted">New board</div><div className="ds-cover-meta">Gather work around one feeling</div></div>
      </button>
      {!lib.ready && <p className="ds-muted">Loading boards…</p>}
    </div>
  );
}

/* ---------- tokens ---------- */

const COLORS: [keyof Palette, string, string][] = [
  ["ground", "Ground", "--ds-ground · page"],
  ["ground2", "Ground 2", "--ds-ground-2 · sidebar"],
  ["surface1", "Surface 1", "--ds-surface-1 · controls"],
  ["surface2", "Surface 2", "--ds-surface-2 · hover, here"],
  ["surface3", "Surface 3", "--ds-surface-3 · pressed"],
  ["line", "Line", "--ds-line"],
  ["lineStrong", "Line strong", "--ds-line-strong"],
  ["text", "Text", "--ds-text"],
  ["text2", "Text 2", "--ds-text-2"],
  ["text3", "Text 3", "--ds-text-3"],
  ["accent", "Selection", "--ds-accent"],
  ["accentSoft", "Selection soft", "--ds-accent-soft"],
  ["liked", "Liked", "--ds-liked"],
  ["danger", "Danger", "--ds-danger"],
  ["paper", "Paper", "--ds-paper · poems"],
  ["ink", "Ink", "--ds-ink · poems"],
];

function Tokens({ mode }: { mode: Mode }) {
  const p = PALETTE[mode];
  const f = FORM;
  const [copied, setCopied] = useState(false);
  const css = useMemo(() => exportCss(), []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(css); setCopied(true); setTimeout(() => setCopied(false), 1400); } catch { /* no clipboard */ }
  };
  const TYPE: [string, string, string, string][] = [
    ["ds-display", "Display", `${f.scale.display} / ${f.displayWeight}`, "Moodboards"],
    ["ds-title", "Title", `${f.scale.title} / ${f.displayWeight}`, "Out of This Skin"],
    ["ds-heading", "Heading", `${f.scale.heading} / 550`, "Mood B: Wet Lens"],
    ["", "Body", `${f.scale.body} / 400`, "Y2K rain rock, a desk-kit drummer and the Siren."],
    ["ds-small ds-muted", "Small", `${f.scale.small} / 400`, "1,170 saved · 4 sections · 2 days ago"],
    ["ds-label", "Label", `${f.scale.label} / 500`, "Boards · Sections · 145"],
  ];
  return (
    <div className="ds-tokens">
      <div className="ds-panel col-span-12">
        <div className="mb-4 flex items-center gap-3">
          <div className="ds-heading">Colour</div>
          <span className="ds-label">{mode}</span>
        </div>
        <div className="ds-swatches">
          {COLORS.map(([k, name, v]) => (
            <div key={k} className="ds-swatch">
              <i style={{ background: p[k] }} />
              <div className="min-w-0"><b>{name}</b><code>{p[k]}</code><code>{v}</code></div>
            </div>
          ))}
        </div>
      </div>

      <div className="ds-panel col-span-12 lg:col-span-7">
        <div className="ds-heading mb-4">Type</div>
        <div>
          {TYPE.map(([cls, name, spec, sample]) => (
            <div key={name} className="ds-type-row">
              <div><div className="ds-small font-medium">{name}</div><code className="ds-mono ds-faint text-[11px]">{spec}</code></div>
              <p className={cls}>{sample}</p>
            </div>
          ))}
          <div className="ds-type-row">
            <div><div className="ds-small font-medium">Poem</div><code className="ds-mono ds-faint text-[11px]">{f.scale.poem} / Newsreader</code></div>
            <p className="ds-tile--paper !max-h-none rounded-[var(--ds-r-sm)] !py-3">I keep the window open so the rain can find me</p>
          </div>
        </div>
        <dl className="ds-kv mt-4 border-t pt-4">
          <dt>Interface</dt><dd>Inter Variable</dd>
          <dt>Poems</dt><dd>Newsreader Variable</dd>
          <dt>Values and code</dt><dd>Geist Mono Variable</dd>
          <dt>Display tracking</dt><dd>{f.displayTracking}</dd>
        </dl>
      </div>

      <div className="ds-panel col-span-12 lg:col-span-5">
        <div className="ds-heading mb-4">Shape, space, motion</div>
        <div className="mb-5 flex flex-wrap items-end gap-4">
          {([["xs", f.rXs], ["sm", f.rSm], ["tile", f.tileRadius], ["md", f.rMd], ["cover", f.coverRadius], ["lg", f.rLg]] as const).map(([n, r]) => (
            <div key={n} className="ds-shape"><div style={{ borderRadius: r }} />{n} {r}</div>
          ))}
        </div>
        <dl className="ds-kv">
          <dt>Gallery gap</dt><dd>{f.galleryGap}px</dd>
          <dt>Tile radius</dt><dd>{f.tileRadius}px</dd>
          <dt>Cover gap · radius</dt><dd>{f.coverGap}px · {f.coverRadius}px</dd>
          <dt>Pills</dt><dd>round, 28px</dd>
          <dt>Controls</dt><dd>32px</dd>
          <dt>Sidebar · header</dt><dd>{f.sidebarW}px · {f.headerH}px</dd>
          <dt>Hover / colour</dt><dd>{f.dur}ms</dd>
          <dt>Press</dt><dd>scale(0.97) · 120ms</dd>
          <dt>Easing</dt><dd className="truncate">{f.ease}</dd>
        </dl>
      </div>

      <div className="ds-panel col-span-12">
        <div className="mb-3 flex items-center gap-3">
          <div className="ds-heading">CSS</div>
          <span className="ds-small ds-muted">Dark and light, with the app's own variable names mapped. Paste into src/index.css to restyle the app.</span>
          <button type="button" className="ds-btn ml-auto" onClick={copy}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy CSS"}</button>
        </div>
        <pre className="ds-code">{css}</pre>
      </div>
    </div>
  );
}

/* ---------- parts ---------- */

function Parts({ pics }: { pics: Item[] }) {
  const [on, setOn] = useState("Theme");
  const tile = (i: number, state: "rest" | "hover" | "selected" | "liked") => (
    <figure className="m-0 grid gap-2">
      <div className="ds-tile" aria-selected={state === "selected"} data-force={state !== "rest"} style={{ aspectRatio: "4 / 5", marginBottom: 0 }}>
        {pics[i] && <img src={thumbUrl(pics[i].id)} alt="" data-loaded="true" />}
        <div className="ds-tile-ui">
          <span className="ds-chip ds-chip--sel" aria-pressed={state === "selected"}>{state === "selected" ? <Check /> : <span className="ds-ring" />}</span>
          <span className="ds-chip ds-chip--like" aria-pressed={state === "liked"}><Heart /></span>
          <div className="ds-tile-cap"><span>{pics[i]?.title || "Untitled"}</span></div>
        </div>
      </div>
      <figcaption className="ds-label">{state}</figcaption>
    </figure>
  );
  return (
    <div className="ds-tokens">
      <div className="ds-panel col-span-12 lg:col-span-6">
        <div className="ds-heading mb-4">Buttons</div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" className="ds-btn ds-btn--primary">Create board</button>
          <button type="button" className="ds-btn">Save to board</button>
          <button type="button" className="ds-btn ds-btn--ghost">Select all</button>
          <button type="button" className="ds-btn" aria-pressed="true">Pressed</button>
          <button type="button" className="ds-btn ds-btn--danger">Delete</button>
          <button type="button" className="ds-btn ds-btn--ghost ds-btn--icon" aria-label="More"><MoreHorizontal /></button>
        </div>
        <p className="ds-small ds-muted m-0">One 32px height. White fills only the single primary action on a screen; everything else is a surface step or ghost.</p>
        <div className="ds-heading mt-6 mb-3">Section pills</div>
        <div className="ds-pills !mask-none flex-wrap">
          {["All", "Favorites", "Theme", "Characters", "Storyboard"].map((n, i) => (
            <button key={n} type="button" className="ds-pill" aria-pressed={on === n} onClick={() => setOn(n)}>{n}<span className="ds-count">{[1170, 145, 504, 600, 66][i]}</span></button>
          ))}
        </div>
        <div className="ds-heading mt-6 mb-3">Search and tags</div>
        <label className="ds-field mb-3"><Search /><input placeholder="What are you looking for?" aria-label="Search" /><kbd>/</kbd></label>
        <div className="flex flex-wrap gap-1.5">
          {["#character-study", "y2k rock", "Wet Lens"].map((t) => <span key={t} className="ds-tag">{t}</span>)}
          <span className="ds-tag inline-flex items-center gap-1 !pr-1.5">Images<X className="size-3" /></span>
        </div>
      </div>
      <div className="ds-panel col-span-12 lg:col-span-6">
        <div className="ds-heading mb-4">Tile states</div>
        <div className="grid grid-cols-4 gap-[var(--ds-gallery-gap)]">
          {tile(0, "rest")}{tile(1, "hover")}{tile(2, "selected")}{tile(3, "liked")}
        </div>
        <p className="ds-small ds-muted mt-4 mb-0">Controls appear on hover as 28px glass chips. Selection draws a white ring 2px outside the picture, in the gutter, so the art is never covered.</p>
        <div className="ds-heading mt-6 mb-3">Selection bar</div>
        <div className="relative h-14">
          <div className="ds-selbar !bottom-1">
            <span className="ds-small mr-2 font-medium">3 selected</span>
            <button type="button" className="ds-btn ds-btn--ghost"><Heart />Like</button>
            <button type="button" className="ds-btn ds-btn--ghost"><Layers />Save to board</button>
            <button type="button" className="ds-btn ds-btn--primary">Done</button>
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
  const lib = useLibrary();
  const appUrl = standalone ? import.meta.env.VITE_APP_URL || "/" : "#organize";
  const pics = useMemo(() => pictures(lib.project?.items || [], 8), [lib.project]);

  return (
    <div className="ds-root">
      <style>{CSS}</style>
      <header className="ds-topbar">
        <span className="ds-wordmark">MoodyBoards</span>
        <span className="ds-label hidden sm:inline">Design system</span>
        <nav className="ds-toc" aria-label="Sections">
          {TOC.map(([id, l]) => <a key={id} href={`#${id}`}>{l}</a>)}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <div className="ds-seg" role="group" aria-label="Mode">
            <button type="button" aria-pressed={mode === "dark"} onClick={() => setMode("dark")} title="Dark (T)"><Moon />Dark</button>
            <button type="button" aria-pressed={mode === "light"} onClick={() => setMode("light")} title="Light (T)"><Sun />Light</button>
          </div>
          <a href={appUrl} className="ds-btn ds-btn--ghost hidden md:inline-flex">Open app</a>
        </div>
      </header>

      <main className="ds-wrap">
        <section className="ds-section !pt-16">
          <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end">
            <div>
              <div className="ds-index">MOODYBOARDS · DESIGN SYSTEM</div>
              <h1 className="ds-display m-0 !text-[clamp(34px,4.6vw,56px)]">A dark room for the art.</h1>
              <p className="ds-muted mt-4 mb-0 max-w-[52ch] text-[16px] leading-relaxed">
                Near-black ground, hairlines and quiet monochrome chrome, so the pictures are the only colour on screen.
                One gallery, one set of parts. Press T for light.
              </p>
            </div>
            <ul className="m-0 grid list-none gap-3 p-0">
              {RULES.map((r) => <li key={r} className="ds-rule"><Check /><span>{r}</span></li>)}
            </ul>
          </div>
        </section>

        <Section id="page" n="01" title="Project page" note="The sidebar, a single-row header and the gallery, with real boards. Pick a section from the pills or the tree; Filter, Sort and the ⋯ menu all open. Nothing is saved.">
          <AppPreview lib={lib} />
        </Section>

        <Section id="covers" n="02" title="Moodboards" note="Every top-level board as a cover: up to four of its own pictures in one collage. No placeholder tiles when a board has pictures; an empty board shows its initial.">
          <Covers lib={lib} />
        </Section>

        <Section id="tokens" n="03" title="Tokens" note={`Every value the system uses, shown in ${mode}. Each preview on this page reads only these.`}>
          <Tokens mode={mode} />
        </Section>

        <Section id="parts" n="04" title="Parts" note="The small pieces the pages are built from, in their states.">
          <Parts pics={pics} />
        </Section>

        <footer className="ds-small ds-faint flex flex-wrap gap-x-6 gap-y-1 py-16">
          <span>Tokens: web/src/design/tokens.ts</span>
          <span>Styles: web/src/design/workbench.css</span>
          <span>The app adopts it by pasting Copy CSS into web/src/index.css.</span>
        </footer>
      </main>
    </div>
  );
}
