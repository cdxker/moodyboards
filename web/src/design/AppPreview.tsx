// A project page in the MoodyBoards design system: the calm sidebar, the one-row header and the gallery, with real
// boards and pictures. Everything responds (sections, filters, sort, select, like) but nothing is saved.
import { useMemo, useState } from "react";
import {
  ArrowDownUp, Check, ChevronDown, Download, FolderInput, Heart, Keyboard, Layers, LayoutGrid, ListFilter, MoreHorizontal,
  PanelLeft, Pencil, Plus, RefreshCw, Search, Tablet, Trash2, X,
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { thumbUrl } from "@/lib/api";
import type { Board, Item, Kind } from "@/lib/types";
import { hasPicture, type Library } from "./data";

type SortKey = "board" | "new" | "old" | "random";
const SORTS: [SortKey, string][] = [["board", "Board order"], ["new", "Newest"], ["old", "Oldest"], ["random", "Shuffle"]];
const KINDS: [Kind, string][] = [["image", "Images"], ["video", "Videos"], ["song", "Songs"], ["poem", "Poems"]];
const SIZES = [["S", 160], ["M", 220], ["L", 320]] as const;
const SHOW = 60;

/* ---------- sidebar ---------- */

function Tree({ boards, open, toggle, active, onPick }: {
  boards: Board[]; open: Set<string>; toggle: (id: string) => void; active: string | null; onPick: (b: Board) => void;
}) {
  const kids = (id: string | null) => boards.filter((b) => b.parent_id === id);
  const row = (b: Board): React.ReactNode => {
    const has = b.children.length > 0;
    const isOpen = open.has(b.id);
    return (
      <div key={b.id}>
        <button type="button" className="ds-nav" data-active={active === b.id} onClick={() => onPick(b)} title={b.name}>
          {has ? (
            <span className="ds-caret" data-open={isOpen} role="button" aria-label={isOpen ? "Collapse" : "Expand"}
              onClick={(e) => { e.stopPropagation(); toggle(b.id); }}>
              <ChevronDown />
            </span>
          ) : <span className="ds-dot" />}
          <span className="min-w-0 flex-1 truncate">{b.name}</span>
          <span className="ds-count">{b.total}</span>
        </button>
        {has && isOpen && <div className="ds-tree-kids">{kids(b.id).map(row)}</div>}
      </div>
    );
  };
  return <>{kids(null).map(row)}</>;
}

export function SidebarPreview({ lib, active, onPick }: { lib: Library; active: string | null; onPick: (b: Board) => void }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(lib.project ? [lib.project.id] : []));
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const boards = lib.boards.length ? lib.boards : DEMO_BOARDS;
  return (
    <aside className="ds-side" aria-label="Sidebar preview">
      <div className="ds-side-top">
        <span className="ds-wordmark">MoodyBoards</span>
        <button type="button" className="ds-btn ds-btn--ghost ds-btn--icon ml-auto" aria-label="Hide sidebar"><PanelLeft /></button>
      </div>
      <div className="px-2 pb-2">
        <label className="ds-field"><Search /><input placeholder="Search" aria-label="Search" /><kbd>/</kbd></label>
      </div>
      <div className="ds-side-scroll">
        <button type="button" className="ds-nav"><LayoutGrid />Organize</button>
        <button type="button" className="ds-nav" data-active={active === null}><Layers />Moodboards</button>
        <div className="ds-label ds-nav-label">Boards</div>
        <Tree boards={boards} open={open} toggle={toggle} active={active} onPick={(b) => { if (b.children.length && !open.has(b.id)) toggle(b.id); onPick(b); }} />
      </div>
      <div className="ds-side-foot">
        <button type="button" className="ds-btn ds-btn--ghost ds-btn--icon" aria-label="Rescan" title="Rescan"><RefreshCw /></button>
        <button type="button" className="ds-btn ds-btn--ghost ds-btn--icon" aria-label="Shortcuts" title="Shortcuts"><Keyboard /></button>
        <button type="button" className="ds-btn ds-btn--ghost ml-auto"><Plus />New board</button>
      </div>
    </aside>
  );
}

/* ---------- header ---------- */

export function ProjectHeader({ title, crumb, onCrumb, total, sections, current, onSection, kinds, setKinds, liked, setLiked, sort, setSort, size, setSize }: {
  title: string; crumb?: string; onCrumb?: () => void; total: number;
  sections: { id: string; name: string; total: number }[]; current: string; onSection: (id: string) => void;
  kinds: Set<Kind>; setKinds: (k: Set<Kind>) => void; liked: boolean; setLiked: (v: boolean) => void;
  sort: SortKey; setSort: (s: SortKey) => void; size?: number; setSize?: (n: number) => void;
}) {
  const filtered = kinds.size > 0 || liked;
  return (
    <header className="ds-head">
      <div className="ds-head-title">
        {crumb && <span className="ds-crumb"><button type="button" onClick={onCrumb}>{crumb}</button> /</span>}
        <h2 className="ds-title m-0">{title}</h2>
        <span className="ds-label ds-num">{total.toLocaleString()}</span>
      </div>
      <span className="ds-head-sep" />
      <nav className="ds-pills" aria-label="Sections">
        {sections.map((s) => (
          <button key={s.id} type="button" className="ds-pill" aria-pressed={current === s.id} onClick={() => onSection(s.id)}>
            {s.name}<span className="ds-count">{s.total}</span>
          </button>
        ))}
        <button type="button" className="ds-pill" aria-label="Add a section"><Plus className="size-3.5" /></button>
      </nav>
      <div className="ds-head-tools">
        {setSize && (
          <div className="ds-seg mr-1.5" role="group" aria-label="Tile size">
            {SIZES.map(([l, n]) => <button key={l} type="button" aria-pressed={size === n} onClick={() => setSize(n)} className="!h-6 !px-2">{l}</button>)}
          </div>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="ds-btn ds-btn--ghost" aria-pressed={filtered}><ListFilter />Filter{filtered && <span className="ds-label ds-num !text-current">{kinds.size + (liked ? 1 : 0)}</span>}</button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="ds-menu">
            <div className="ds-label ds-menu-label">Kind</div>
            {KINDS.map(([k, l]) => (
              <DropdownMenuCheckboxItem key={k} checked={kinds.has(k)} onSelect={(e) => e.preventDefault()}
                onCheckedChange={(v) => { const n = new Set(kinds); if (v) n.add(k); else n.delete(k); setKinds(n); }}>{l}</DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem checked={liked} onSelect={(e) => e.preventDefault()} onCheckedChange={(v) => setLiked(!!v)}>Liked only</DropdownMenuCheckboxItem>
            {filtered && (<><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => { setKinds(new Set()); setLiked(false); }}><X />Clear filters</DropdownMenuItem></>)}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="ds-btn ds-btn--ghost"><ArrowDownUp />{SORTS.find(([k]) => k === sort)?.[1]}</button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="ds-menu">
            <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as SortKey)}>
              {SORTS.map(([k, l]) => <DropdownMenuRadioItem key={k} value={k}>{l}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="ds-btn ds-btn--ghost ds-btn--icon" aria-label="Board actions"><MoreHorizontal /></button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="ds-menu">
            <DropdownMenuItem><Pencil />Rename and describe</DropdownMenuItem>
            <DropdownMenuItem><Plus />Add a section</DropdownMenuItem>
            <DropdownMenuSeparator />
            <div className="ds-label ds-menu-label">Export</div>
            <DropdownMenuItem><Download />PDF<span className="ds-menu-hint">⇧E</span></DropdownMenuItem>
            <DropdownMenuItem><Tablet />reMarkable</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem><FolderInput />Move to…</DropdownMenuItem>
            <DropdownMenuItem variant="destructive"><Trash2 />Delete board</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

/* ---------- gallery ---------- */

function Tile({ it, selected, liked, onSelect, onLike, force }: {
  it: Item; selected: boolean; liked: boolean; onSelect: () => void; onLike: () => void; force?: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  if (it.kind === "poem") {
    return (
      <div className="ds-tile ds-tile--paper" aria-selected={selected} onClick={onSelect}>
        {it.title && <b className="mb-2 block font-sans text-xs font-semibold opacity-60">{it.title}</b>}
        {(it.body || "").slice(0, 420)}
      </div>
    );
  }
  const ratio = it.w && it.h ? `${it.w} / ${it.h}` : "4 / 5";
  return (
    <div className="ds-tile" aria-selected={selected} data-force={force} style={{ aspectRatio: ratio }}>
      {hasPicture(it) && <img src={thumbUrl(it.id)} alt="" loading="lazy" decoding="async" data-loaded={loaded} onLoad={() => setLoaded(true)} />}
      <div className="ds-tile-ui">
        <button type="button" className="ds-chip ds-chip--sel" aria-pressed={selected} aria-label="Select" onClick={onSelect}>
          {selected ? <Check /> : <span className="ds-ring" />}
        </button>
        <button type="button" className="ds-chip ds-chip--like" aria-pressed={liked} aria-label="Like" onClick={onLike}><Heart /></button>
        <div className="ds-tile-cap"><span>{it.title || "Untitled"}</span>{it.kind !== "image" && <em className="not-italic opacity-70">{it.kind}</em>}</div>
      </div>
    </div>
  );
}

export function Gallery({ items, size, emptyNote }: { items: Item[]; size: number; emptyNote?: string }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [likes, setLikes] = useState<Set<string>>(() => new Set(items.filter((i) => i.flag === 1).map((i) => i.id)));
  const flip = (set: Set<string>, id: string) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); return n; };
  return (
    <>
      <div className="ds-gallery" style={{ "--ds-col-w": `${size}px` } as React.CSSProperties}>
        {items.map((it) => (
          <Tile key={it.key || it.id} it={it} selected={sel.has(it.id)} liked={likes.has(it.id)}
            onSelect={() => setSel((s) => flip(s, it.id))} onLike={() => setLikes((s) => flip(s, it.id))} />
        ))}
        {items.length === 0 && <p className="ds-muted p-6">{emptyNote || "Nothing here with these filters."}</p>}
      </div>
      {sel.size > 0 && (
        <div className="ds-selbar">
          <span className="ds-small mr-2 font-medium ds-num">{sel.size} selected</span>
          <button type="button" className="ds-btn ds-btn--ghost"><Heart />Like</button>
          <button type="button" className="ds-btn ds-btn--ghost"><Layers />Save to board</button>
          <button type="button" className="ds-btn ds-btn--primary" onClick={() => setSel(new Set())}>Done</button>
        </div>
      )}
    </>
  );
}

/* ---------- the whole page ---------- */

function shuffle<T>(a: T[]) {
  const r = [...a];
  let seed = 7;
  for (let i = r.length - 1; i > 0; i--) { seed = (seed * 9301 + 49297) % 233280; const j = Math.floor((seed / 233280) * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

export function AppPreview({ lib }: { lib: Library }) {
  const project = lib.project;
  const [picked, setCurrent] = useState<string | null>(null);
  const [kinds, setKinds] = useState<Set<Kind>>(new Set());
  const [liked, setLiked] = useState(false);
  const [sort, setSort] = useState<SortKey>("board");
  const [size, setSize] = useState(220);
  const byId = useMemo(() => new Map(lib.boards.map((b) => [b.id, b])), [lib.boards]);

  const pid = project?.id || "all";
  const current = picked ?? pid; // the whole project until a section is chosen
  const cur = byId.get(current);
  // The pill row always shows the project's own sections; a deeper board lights up the section it sits in.
  const sectionOf = (id: string) => {
    for (let b = byId.get(id); b; b = b.parent_id ? byId.get(b.parent_id) : undefined) if (b.parent_id === pid) return b.id;
    return pid;
  };
  const sections = project
    ? [{ id: pid, name: "All", total: project.total }, ...project.children.map((id) => byId.get(id)).filter(Boolean).map((b) => ({ id: b!.id, name: b!.name, total: b!.total }))]
    : DEMO_SECTIONS;

  const items = useMemo(() => {
    const all = project?.items || [];
    const within = current === pid ? null : lib.subtree.get(current);
    const seen = new Set<string>();
    let out = all.filter((it) => {
      if (within && !within.has(it.section || "")) return false;
      if (!within) { if (seen.has(it.id)) return false; seen.add(it.id); }
      if (kinds.size && !kinds.has(it.kind)) return false;
      if (liked && it.flag !== 1) return false;
      return it.kind === "poem" || hasPicture(it);
    });
    if (sort === "new") out = [...out].sort((a, b) => b.created_at - a.created_at);
    if (sort === "old") out = [...out].sort((a, b) => a.created_at - b.created_at);
    if (sort === "random") out = shuffle(out);
    return out.slice(0, SHOW);
  }, [project, current, pid, lib.subtree, kinds, liked, sort]);

  const inProject = (b: Board) => !!project && (lib.subtree.get(pid)?.has(b.id) ?? false);
  const parent = cur?.parent_id ? byId.get(cur.parent_id) : undefined;

  return (
    <div className="ds-app">
      <SidebarPreview key={pid} lib={lib} active={current === pid ? pid : current} onPick={(b) => { if (inProject(b)) setCurrent(b.id); }} />
      <div className="ds-main">
        <div className="ds-main-scroll">
          <ProjectHeader
            title={current === pid ? project?.name || "Out of This Skin" : cur?.name || ""}
            crumb={current === pid ? undefined : parent?.name}
            onCrumb={() => parent && setCurrent(parent.id)}
            total={current === pid ? project?.total || 0 : cur?.total || 0}
            sections={sections}
            current={sectionOf(current)}
            onSection={setCurrent}
            kinds={kinds} setKinds={setKinds} liked={liked} setLiked={setLiked} sort={sort} setSort={setSort}
            size={size} setSize={setSize}
          />
          <Gallery key={current + sort} items={items} size={size} emptyNote={lib.ready ? undefined : "Loading pictures from MoodyBoards…"} />
        </div>
      </div>
    </div>
  );
}

/* Shown only when the API is not reachable (a static publish). */
const DEMO_BOARDS: Board[] = ["Out of This Skin", "Window Face", "First Step", "Eight Rooms"].map((name, i) => ({
  id: "demo" + i, name, description: "", parent_id: null, position: i, depth: 0, path: [], children: [], count: 0, total: [1170, 5, 80, 4][i], cover_id: null, updated_at: 0,
}));
const DEMO_SECTIONS = [{ id: "all", name: "All", total: 1170 }, { id: "a", name: "Favorites", total: 145 }, { id: "b", name: "Theme", total: 504 }, { id: "c", name: "Characters", total: 600 }, { id: "d", name: "Storyboard", total: 66 }];
