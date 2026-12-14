// The MoodyBoards design system: an archive's manners, drawn live with real boards and pictures.
// Black, white and neutral grays only. Light by default, dark (true black) on T. Every value comes from tokens.ts,
// and the app itself uses the same ones (src/index.css). Served at /design.html (and #design in the app).
import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Moon, MoreHorizontal, Plus, Search, Send, Sun } from "lucide-react";
import { FORM, PALETTE, exportCss, stylesheet, type Mode, type Palette } from "./tokens";
import { useLibrary, hasPicture, type Library } from "./data";
import { AppPreview, Block, SelBar } from "./AppPreview";
import { Landing } from "./Landing";
import { thumbUrl } from "@/lib/api";
import { ago } from "@/lib/format";
import { toggleTheme, useMoody } from "@/lib/store";
import type { Item } from "@/lib/types";
import "./workbench.css";

const CSS = stylesheet();

const RULES: [string, string][] = [
  ["The work is the only thing with presence.", "A board opens straight into its pictures. No top bar; the sidebar does the navigating."],
  ["One-pixel rules, square corners.", "Frames are drawn, not filled. Corners are 0, controls 2px at most."],
  ["Controls are words.", "Text that darkens on hover and underlines when chosen. A box only for the one primary action."],
  ["Wide gutters.", "20px between blocks, captions underneath, so every picture sits on its own paper."],
  ["No colour of its own.", "Black, white and neutral grays, with no coloured labels. The artwork supplies all the colour."],
  [`${FORM.ui} to read and press, ${FORM.serif} for poems.`, `${FORM.mono} for values. Counts are tabular and gray; titles are ink.`],
];

/** The app's own light or dark, on <html>. Inside the app its shortcuts already answer T; on its own page this does. */
function useMode(standalone: boolean) {
  const mode: Mode = useMoody((s) => s.theme);
  const setMode = (m: Mode) => { if (m !== mode) toggleTheme(); };
  useEffect(() => {
    if (!standalone) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof Element && e.target.closest("input,textarea,[contenteditable],[role=menu]"))) return;
      if (e.key === "t" || e.key === "T") toggleTheme();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [standalone]);
  return { mode, setMode };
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

/** The three voices, each in its own face. */
function Specimen() {
  const f = FORM;
  const voices: [string, string, string, string, string][] = [
    ["Sans", "Headings, body, controls", f.ui, f.fontUi, "A desk-kit drummer, the Siren, and a lot of rain."],
    ["Serif", "Poems", f.serif, f.fontPoem, "I keep the window open so the rain can find me"],
    ["Mono", "Values, indexes, code", f.mono, f.fontMono, "1,170 blocks / 20px / #111111"],
  ];
  return (
    <div className="ds-panel col-span-12">
      <div className="ds-panel-head"><div className="ds-heading">Fonts</div></div>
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

function Tokens({ mode }: { mode: Mode }) {
  const p = PALETTE[mode];
  const f = FORM;
  const [copied, setCopied] = useState(false);
  const css = useMemo(() => exportCss(), []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(css); setCopied(true); setTimeout(() => setCopied(false), 1400); } catch { /* no clipboard */ }
  };
  const TYPE: [string, string, string, string][] = [
    ["ds-display", "Display", `${f.scale.display} / ${f.displayWeight}`, "Out of This Skin"],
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

      <Specimen />

      <div className="ds-panel col-span-12 lg:col-span-7">
        <div className="ds-panel-head"><div className="ds-heading">Type</div><span className="ds-meta">{f.ui}, {f.serif} for poems</span></div>
        {TYPE.map(([cls, name, spec, sample]) => (
          <div key={name} className="ds-type-row">
            <div><div className="ds-small ds-ink">{name}</div><code className="ds-mono ds-faint text-[11px]">{spec}</code></div>
            <p className={cls}>{sample}</p>
          </div>
        ))}
        <div className="ds-type-row">
          <div><div className="ds-small ds-ink">Poem</div><code className="ds-mono ds-faint text-[11px]">{f.scale.poem} / {f.serif}</code></div>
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
          <dt>Hint</dt><dd>450ms wait, 130ms in, 80ms out</dd>
          <dt>Easing</dt><dd className="truncate">{f.ease}</dd>
        </dl>
      </div>

      <div className="ds-panel col-span-12">
        <div className="ds-panel-head">
          <div className="ds-heading">CSS</div>
          <span className="ds-meta">Light and dark, to use the system anywhere else. The app has the same values in src/index.css.</span>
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
        <p className="ds-meta m-0">Gray at rest, ink on hover with a faint rule, ink with a 1px underline when chosen. The words in the selection bar and every quiet action work this way.</p>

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

        <div className="ds-panel-head mt-8"><div className="ds-heading">Comment line</div></div>
        <label className="ds-field mb-3"><input placeholder="Comment at 0:14" aria-label="Add a comment" /><kbd>C</kbd><Send /></label>
        <p className="ds-meta m-0">One line, right under the work. On a video or a sound it names the moment it will be pinned to. Enter posts. What was said is listed below it, and each moment is a mark under the timeline.</p>

        <div className="ds-panel-head mt-8"><div className="ds-heading">Comment card</div></div>
        <div className="ds-card mb-3">
          <textarea rows={3} placeholder="Add a comment…" aria-label="Add a comment" />
          <div><button type="button" className="ds-btn">Cancel</button><button type="button" className="ds-btn ds-btn--primary">Post</button></div>
        </div>
        <p className="ds-meta m-0">Opens at once from the speech bubble on any tile, just above it, so a remark does not need the work opened large. The comment lands on the asset, wherever it is shown. Enter posts. Esc closes it and keeps the words. Cancel throws them away.</p>

        <div className="ds-panel-head mt-8"><div className="ds-heading">Shortcut hint</div></div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="ds-hint">Filter<kbd>F</kbd></span>
          <span className="ds-hint">Show only liked<kbd>Shift</kbd><kbd>L</kbd></span>
          <span className="ds-hint">Go to Organize<kbd>G</kbd><i>then</i><kbd>O</kbd></span>
        </div>
        <p className="ds-meta m-0">Rest on a control and its hint says what it is and which keys do the same. The first one waits, then fades in and grows out of its control. While one is showing, the next is there at once. A click or a key puts it away.</p>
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
        <p className="ds-meta mt-4 mb-0">Select and like appear on hover. A liked heart fills red and stays visible. A selected picture steps back inside its frame, which shows around it as a gray mat.</p>

        <div className="ds-panel-head mt-8"><div className="ds-heading">Selection bar</div></div>
        <div className="relative h-[84px] border border-[var(--ds-line)]">
          <SelBar count={3} />
        </div>
        <p className="ds-meta mt-4 mb-0">It floats over the bottom of the gallery while anything is selected. Actions an icon says plainly are icons, the rest stay words, and saving is the one ink button.</p>
      </div>
    </div>
  );
}

/* ---------- page ---------- */

const TOC: [string, string][] = [["page", "Project page"], ["covers", "Moodboards"], ["tokens", "Tokens"], ["parts", "Parts"]];

export function DesignPage({ standalone = false }: { standalone?: boolean }) {
  const { mode, setMode } = useMode(standalone);
  const { tab, go } = useTab(standalone);
  const lib = useLibrary();
  const appUrl = standalone ? import.meta.env.VITE_APP_URL || "/" : "#organize";
  const pics = useMemo(() => pictures(lib.project?.items || [], 8), [lib.project]);

  return (
    <div className="ds-root">
      <style>{CSS}</style>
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
            {RULES.map(([b, t], i) => (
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
          <Tokens mode={mode} />
        </Section>

        <Section id="parts" n="04" title="Parts" note="The small pieces the pages are built from, in their states.">
          <Parts pics={pics} />
        </Section>

        <footer className="ds-meta mt-20 flex flex-wrap gap-x-8 gap-y-1 border-t border-[var(--ds-line)] py-8">
          <span>Tokens: web/src/design/tokens.ts</span>
          <span>Styles: web/src/design/workbench.css</span>
          <span>The app: web/src/index.css</span>
        </footer>
      </main>}
    </div>
  );
}
