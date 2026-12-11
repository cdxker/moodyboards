// The MoodyBoards design system workbench: three dark-first directions for the app, switchable live, each drawn
// with real boards and pictures. Pick one, copy its tokens into src/index.css, restyle the app from there.
// Served at /design.html (and #design in the app).
import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Heart, Layers, Moon, MoreHorizontal, Plus, Search, Sun, X } from "lucide-react";
import { DIRECTIONS, byId, exportCss, stylesheet, vars, type Direction, type DirectionId, type Mode } from "./directions";
import { useLibrary, hasPicture, type Library } from "./data";
import { AppPreview } from "./AppPreview";
import { thumbUrl } from "@/lib/api";
import { ago } from "@/lib/format";
import type { Board, Item } from "@/lib/types";
import "./workbench.css";

const KEY_DIR = "moody:ds-direction";
const KEY_MODE = "moody:ds-mode";
const CSS = stylesheet();

function stored<T extends string>(key: string, ok: readonly T[], fallback: T): T {
  try { const v = localStorage.getItem(key) as T | null; return v && ok.includes(v) ? v : fallback; } catch { return fallback; }
}

/** The direction and mode live on <html>, so Radix menus (portalled to <body>) pick them up too. */
function useLook() {
  const [dir, setDir] = useState<DirectionId>(() => stored(KEY_DIR, ["obsidian", "darkroom", "studio"] as const, "obsidian"));
  const [mode, setMode] = useState<Mode>(() => stored(KEY_MODE, ["dark", "light"] as const, "dark"));
  useEffect(() => {
    const h = document.documentElement;
    const prev = { dir: h.dataset.direction, theme: h.dataset.theme };
    h.dataset.direction = dir;
    h.dataset.theme = mode;
    try { localStorage.setItem(KEY_DIR, dir); localStorage.setItem(KEY_MODE, mode); } catch { /* private mode */ }
    return () => { if (prev.dir) h.dataset.direction = prev.dir; else delete h.dataset.direction; if (prev.theme) h.dataset.theme = prev.theme; };
  }, [dir, mode]);
  // 1 2 3 switch direction, T flips the mode. Instant, no animation: you press it to compare.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof Element && e.target.closest("input,textarea,[contenteditable],[role=menu]"))) return;
      const i = ["1", "2", "3"].indexOf(e.key);
      if (i >= 0) setDir(DIRECTIONS[i].id);
      if (e.key === "t" || e.key === "T") setMode((m) => (m === "dark" ? "light" : "dark"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return { dir, setDir, mode, setMode };
}

/* ---------- pieces ---------- */

function Section({ id, n, title, note, aside, children }: { id: string; n: string; title: string; note?: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="ds-section">
      <div className="ds-section-head">
        <div className="min-w-0 flex-1">
          <div className="ds-index">{n}</div>
          <h2 className="ds-title m-0">{title}</h2>
          {note && <p>{note}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function pictures(items: Item[], n: number) {
  const seen = new Set<string>();
  return items.filter((it) => hasPicture(it) && !seen.has(it.id) && seen.add(it.id)).slice(0, n);
}

/** A board cover: up to four pictures as one clean collage. A board with no pictures shows its initial on a quiet surface. */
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
  const covers = lib.covers.length ? lib.covers : [];
  return (
    <div className="ds-covers">
      {covers.map(({ board: b, items }) => (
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
        <div className="ds-collage" data-n="1"><div className="ds-collage-empty !bg-none !bg-transparent !text-[0px]" style={{ boxShadow: "inset 0 0 0 1px var(--ds-line-strong)", borderRadius: "inherit" }}><Plus className="size-6 text-[var(--ds-text-3)]" /></div></div>
        <div className="px-0.5"><div className="ds-cover-name ds-muted">New board</div><div className="ds-cover-meta">Gather work around one feeling</div></div>
      </button>
      {!lib.ready && <p className="ds-muted">Loading boards…</p>}
    </div>
  );
}

/** One direction, drawn in its own tokens: the overview's swatch card. */
function CompareCard({ d, mode, active, onPick, pics }: { d: Direction; mode: Mode; active: boolean; onPick: () => void; pics: Item[] }) {
  const p = d[mode];
  return (
    <button type="button" data-direction={d.id} data-theme={mode} className="ds-compare-card" aria-pressed={active} onClick={onPick}
      style={{ ...(vars(d, mode) as React.CSSProperties) }}>
      <div className="ds-compare-strip">
        <span className="ds-title !text-[15px]">Out of This Skin</span>
        <span className="ds-label ds-num">1,170</span>
        <span className="ds-pill !h-6 !px-2 !text-[11px]" aria-pressed="true">All</span>
        <span className="ds-pill !h-6 !px-2 !text-[11px]">Theme</span>
        <MoreHorizontal className="ml-auto size-4 text-[var(--ds-text-3)]" />
      </div>
      <div className="ds-compare-grid">
        {Array.from({ length: 8 }, (_, i) => <div key={i}>{pics[i] && <img src={thumbUrl(pics[i].id)} alt="" loading="lazy" />}</div>)}
      </div>
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <div className="ds-label mb-1">0{DIRECTIONS.indexOf(d) + 1}{active ? " · Showing" : ""}</div>
          <div className="ds-heading" style={{ fontFamily: "var(--ds-font-display)", fontSize: 18, fontWeight: "var(--ds-display-weight)" as unknown as number, letterSpacing: "var(--ds-display-tracking)" }}>{d.name}</div>
        </div>
        <div className="ds-compare-dots" aria-hidden>
          {[p.ground, p.surface2, p.text, p.accent].map((c, i) => <i key={i} style={{ background: c }} />)}
        </div>
      </div>
    </button>
  );
}

/* ---------- tokens ---------- */

const COLORS: [keyof Direction["dark"], string, string][] = [
  ["ground", "Ground", "--ds-ground"],
  ["ground2", "Ground 2", "--ds-ground-2 · sidebar"],
  ["surface1", "Surface 1", "--ds-surface-1 · controls"],
  ["surface2", "Surface 2", "--ds-surface-2 · hover"],
  ["surface3", "Surface 3", "--ds-surface-3 · pressed"],
  ["line", "Line", "--ds-line"],
  ["lineStrong", "Line strong", "--ds-line-strong"],
  ["text", "Text", "--ds-text"],
  ["text2", "Text 2", "--ds-text-2"],
  ["text3", "Text 3", "--ds-text-3"],
  ["accent", "Accent", "--ds-accent · selection"],
  ["accentSoft", "Accent soft", "--ds-accent-soft"],
  ["accentText", "Accent text", "--ds-accent-text"],
  ["danger", "Danger", "--ds-danger"],
];

function Tokens({ d, mode }: { d: Direction; mode: Mode }) {
  const p = d[mode];
  const f = d.form;
  const [copied, setCopied] = useState(false);
  const css = useMemo(() => exportCss(d), [d]);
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
          <span className="ds-label">{d.short} · {mode}</span>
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
        </div>
        <dl className="ds-kv mt-4 border-t pt-4">
          <dt>Display face</dt><dd>{f.fontDisplay.split(",")[0].replace(/"/g, "")}</dd>
          <dt>UI face</dt><dd>{f.fontUi.split(",")[0].replace(/"/g, "")}</dd>
          <dt>Labels</dt><dd>{f.labelFont === "mono" ? "mono" : "UI"}, {f.labelTransform}, {f.labelTracking}</dd>
          <dt>Display tracking</dt><dd>{f.displayTracking}</dd>
        </dl>
      </div>

      <div className="ds-panel col-span-12 lg:col-span-5">
        <div className="ds-heading mb-4">Shape, space, motion</div>
        <div className="mb-5 flex flex-wrap items-end gap-4">
          {([["xs", f.rXs], ["sm", f.rSm], ["md", f.rMd], ["lg", f.rLg], ["tile", f.tileRadius], ["cover", f.coverRadius]] as const).map(([n, r]) => (
            <div key={n} className="ds-shape"><div style={{ borderRadius: r }} />{n} {r}</div>
          ))}
        </div>
        <dl className="ds-kv">
          <dt>Gallery gap</dt><dd>{f.galleryGap}px</dd>
          <dt>Tile radius</dt><dd>{f.tileRadius}px</dd>
          <dt>Cover gap · radius</dt><dd>{f.coverGap}px · {f.coverRadius}px</dd>
          <dt>Pill radius</dt><dd>{f.rPill === 999 ? "round" : `${f.rPill}px`}</dd>
          <dt>Sidebar · header</dt><dd>{f.sidebarW}px · {f.headerH}px</dd>
          <dt>Hover / colour</dt><dd>{f.dur}ms</dd>
          <dt>Press</dt><dd>scale(0.97) · 120ms</dd>
          <dt>Easing</dt><dd className="truncate">{f.ease}</dd>
        </dl>
      </div>

      <div className="ds-panel col-span-12">
        <div className="mb-3 flex items-center gap-3">
          <div className="ds-heading">CSS</div>
          <span className="ds-small ds-muted">Both modes of {d.name}, with the app's own variable names mapped. Paste into src/index.css when it ships.</span>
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
  const pic = (i: number) => pics[i];
  const tile = (i: number, state: "rest" | "hover" | "selected" | "liked") => (
    <figure className="m-0 grid gap-2">
      <div className="ds-tile" aria-selected={state === "selected"} data-force={state !== "rest"} style={{ aspectRatio: "4 / 5", marginBottom: 0 }}>
        {pic(i) && <img src={thumbUrl(pic(i).id)} alt="" data-loaded="true" />}
        <div className="ds-tile-ui">
          <span className="ds-chip ds-chip--sel" aria-pressed={state === "selected"}>{state === "selected" ? <Check /> : <span className="ds-ring" />}</span>
          <span className="ds-chip ds-chip--like" aria-pressed={state === "liked"}><Heart /></span>
          <div className="ds-tile-cap"><span>{pic(i)?.title || "Untitled"}</span></div>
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
        <p className="ds-small ds-muted m-0">One 32px height. The accent fills only the single primary action on a screen; everything else is a surface step or ghost.</p>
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
        <p className="ds-small ds-muted mt-4 mb-0">Controls appear on hover as 28px glass chips. Selection draws the accent ring 2px outside the picture, in the gutter, so the art is never covered.</p>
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

export function DesignPage({ standalone = false }: { standalone?: boolean }) {
  const { dir, setDir, mode, setMode } = useLook();
  const d = byId(dir);
  const lib = useLibrary();
  const pics = useMemo(() => pictures(lib.project?.items || [], 12), [lib.project]);
  const appUrl = standalone ? import.meta.env.VITE_APP_URL || "/" : "#organize";

  return (
    <div className="ds-root">
      <style>{CSS}</style>
      <header className="ds-topbar">
        <span className="ds-wordmark">MoodyBoards</span>
        <span className="ds-label hidden sm:inline">Design system</span>
        <nav className="ds-toc" aria-label="Sections">
          {[["overview", "Directions"], ["page", "Project page"], ["covers", "Moodboards"], ["tokens", "Tokens"], ["parts", "Parts"]].map(([id, l]) => <a key={id} href={`#${id}`}>{l}</a>)}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <div className="ds-seg" role="group" aria-label="Direction">
            {DIRECTIONS.map((x, i) => (
              <button key={x.id} type="button" aria-pressed={dir === x.id} onClick={() => setDir(x.id)} title={`${x.name} (${i + 1})`}>
                {x.short}<kbd>{i + 1}</kbd>
              </button>
            ))}
          </div>
          <div className="ds-seg" role="group" aria-label="Mode">
            <button type="button" aria-pressed={mode === "dark"} onClick={() => setMode("dark")} aria-label="Dark" title="Dark (T)"><Moon /></button>
            <button type="button" aria-pressed={mode === "light"} onClick={() => setMode("light")} aria-label="Light" title="Light (T)"><Sun /></button>
          </div>
          <a href={appUrl} className="ds-btn ds-btn--ghost hidden md:inline-flex">Open app</a>
        </div>
      </header>

      <main className="ds-wrap">
        <section id="overview" className="ds-section !pt-14">
          <div className="mb-10 grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-end">
            <div>
              <div className="ds-index">MOODYBOARDS · DESIGN SYSTEM · {String(DIRECTIONS.indexOf(d) + 1).padStart(2, "0")} OF 03</div>
              <h1 className="ds-display m-0 !text-[clamp(32px,4.4vw,52px)]">{d.name}</h1>
              <p className="ds-muted mt-4 mb-0 max-w-[54ch] text-[16px] leading-relaxed">{d.ethos}</p>
            </div>
            <ul className="m-0 grid list-none gap-3 p-0">
              {d.principles.map((r) => <li key={r} className="ds-rule"><Check /><span>{r}</span></li>)}
            </ul>
          </div>
          <div className="ds-compare">
            {DIRECTIONS.map((x) => <CompareCard key={x.id} d={x} mode={mode} active={x.id === dir} onPick={() => setDir(x.id)} pics={pics} />)}
          </div>
          <p className="ds-small ds-faint mt-4">Press 1, 2 or 3 to switch, T for light or dark. Your choice is remembered.</p>
        </section>

        <Section id="page" n="01" title="Project page" note="The sidebar, a single-row header and the gallery, with real boards. Pick a section from the pills or the tree; Filter, Sort and the ⋯ menu all open. Nothing is saved.">
          <AppPreview lib={lib} />
        </Section>

        <Section id="covers" n="02" title="Moodboards" note="Every top-level board as a cover: up to four of its own pictures in one collage. No placeholder tiles when a board has pictures; an empty board shows its initial.">
          <Covers lib={lib} />
        </Section>

        <Section id="tokens" n="03" title="Tokens" note={`The complete set for ${d.name} in ${mode} mode. Every preview on this page reads only these values.`}>
          <Tokens d={d} mode={mode} />
        </Section>

        <Section id="parts" n="04" title="Parts" note="The small pieces the pages are built from, in their states.">
          <Parts pics={pics} />
        </Section>

        <footer className="ds-small ds-faint flex flex-wrap gap-x-6 gap-y-1 py-16">
          <span>Tokens: web/src/design/directions.ts</span>
          <span>Styles: web/src/design/workbench.css</span>
          <span>Workbench only. The app keeps its current look until a direction is picked.</span>
        </footer>
      </main>
    </div>
  );
}
