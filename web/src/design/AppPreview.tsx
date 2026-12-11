// A project page in the MoodyBoards design system: the sidebar, one header row (breadcrumb, sections, View, Filter,
// Sort, ⋯) and the blocks, with real boards and pictures. Everything responds; nothing is saved.
import { useMemo, useState } from "react";
import { Check, ChevronDown, Download, FolderInput, Heart, Keyboard, MoreHorizontal, Pencil, Plus, RefreshCw, Search, Tablet, Trash2, X } from "lucide-react";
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
const VIEWS: [string, number][] = [["Small", 160], ["Medium", 220], ["Large", 320]];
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
        <div className="flex items-center gap-1">
          {has ? (
            <button type="button" className="ds-caret" data-open={isOpen} aria-label={isOpen ? `Collapse ${b.name}` : `Expand ${b.name}`} onClick={() => toggle(b.id)}>
              <ChevronDown />
            </button>
          ) : <span className="ds-leaf" />}
          <button type="button" className="ds-nav min-w-0" data-active={active === b.id} onClick={() => onPick(b)} title={b.name}>
            <span className="min-w-0 flex-1 truncate">{b.name}</span>
            <span className="ds-count">{b.total}</span>
          </button>
        </div>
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
      </div>
      <div className="ds-side-scroll">
        <label className="ds-field mb-4"><Search /><input placeholder="Search" aria-label="Search" /><kbd>/</kbd></label>
        <button type="button" className="ds-nav">Organize</button>
        <button type="button" className="ds-nav">Moodboards</button>
        <div className="ds-nav-label">Boards</div>
        <Tree boards={boards} open={open} toggle={toggle} active={active} onPick={(b) => { if (b.children.length && !open.has(b.id)) toggle(b.id); onPick(b); }} />
      </div>
      <div className="ds-side-foot">
        <button type="button" className="ds-link"><Plus />New board</button>
        <button type="button" className="ds-link ml-auto" aria-label="Rescan" title="Rescan"><RefreshCw /></button>
        <button type="button" className="ds-link" aria-label="Shortcuts" title="Shortcuts"><Keyboard /></button>
      </div>
    </aside>
  );
}

/* ---------- header: one row ---------- */

export function ProjectHeader({ path, onPath, total, sections, current, onSection, kinds, setKinds, liked, setLiked, sort, setSort, size, setSize }: {
  path: { id: string; name: string }[]; onPath: (id: string) => void; total: number;
  sections: { id: string; name: string; total: number }[]; current: string; onSection: (id: string) => void;
  kinds: Set<Kind>; setKinds: (k: Set<Kind>) => void; liked: boolean; setLiked: (v: boolean) => void;
  sort: SortKey; setSort: (s: SortKey) => void; size: number; setSize: (n: number) => void;
}) {
  const filters = kinds.size + (liked ? 1 : 0);
  const last = path[path.length - 1];
  return (
    <header className="ds-head">
      <nav className="ds-crumbs" aria-label="Breadcrumb">
        <button type="button">MoodyBoards</button>
        {path.slice(0, -1).map((p) => (
          <span key={p.id} className="contents"><span className="ds-sep">/</span><button type="button" onClick={() => onPath(p.id)}>{p.name}</button></span>
        ))}
        <span className="ds-sep">/</span>
        <strong>{last?.name}</strong>
        <span className="ds-count">{total.toLocaleString()}</span>
      </nav>
      <nav className="ds-sections" aria-label="Sections">
        {sections.map((s) => (
          <button key={s.id} type="button" className="ds-link" aria-pressed={current === s.id} onClick={() => onSection(s.id)}>
            {s.name}<span className="ds-count">{s.total}</span>
          </button>
        ))}
        <button type="button" className="ds-link" aria-label="Add a section" title="Add a section"><Plus /></button>
      </nav>
      <div className="ds-head-tools">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="ds-link">View</button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="ds-menu">
            <div className="ds-menu-label">Block size</div>
            <DropdownMenuRadioGroup value={String(size)} onValueChange={(v) => setSize(Number(v))}>
              {VIEWS.map(([l, n]) => <DropdownMenuRadioItem key={l} value={String(n)}>{l}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="ds-link" aria-pressed={filters > 0}>Filter{filters > 0 && <span className="ds-count">{filters}</span>}</button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="ds-menu">
            <div className="ds-menu-label">Kind</div>
            {KINDS.map(([k, l]) => (
              <DropdownMenuCheckboxItem key={k} checked={kinds.has(k)} onSelect={(e) => e.preventDefault()}
                onCheckedChange={(v) => { const n = new Set(kinds); if (v) n.add(k); else n.delete(k); setKinds(n); }}>{l}</DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem checked={liked} onSelect={(e) => e.preventDefault()} onCheckedChange={(v) => setLiked(!!v)}>Liked only</DropdownMenuCheckboxItem>
            {filters > 0 && (<><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => { setKinds(new Set()); setLiked(false); }}><X />Clear filters</DropdownMenuItem></>)}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="ds-link">{SORTS.find(([k]) => k === sort)?.[1]}</button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="ds-menu">
            <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as SortKey)}>
              {SORTS.map(([k, l]) => <DropdownMenuRadioItem key={k} value={k}>{l}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="ds-btn ds-btn--icon" aria-label="Board actions"><MoreHorizontal /></button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="ds-menu">
            <DropdownMenuItem><Pencil />Rename and describe</DropdownMenuItem>
            <DropdownMenuItem><Plus />Add a section</DropdownMenuItem>
            <DropdownMenuSeparator />
            <div className="ds-menu-label">Export</div>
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

/* ---------- blocks ---------- */

export function Block({ it, selected, liked, onSelect, onLike, force }: {
  it: Item; selected: boolean; liked: boolean; onSelect?: () => void; onLike?: () => void; force?: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  const ratio = it.w && it.h ? `${it.w} / ${it.h}` : "4 / 5";
  return (
    <div className="ds-block" aria-selected={selected} data-force={force}>
      {it.kind === "poem" ? (
        <div className="ds-block-media ds-poem" onClick={onSelect}>{(it.body || "").slice(0, 420)}</div>
      ) : (
        <div className="ds-block-media" style={{ aspectRatio: ratio }}>
          {hasPicture(it) && <img src={thumbUrl(it.id)} alt="" loading="lazy" decoding="async" data-loaded={loaded} onLoad={() => setLoaded(true)} />}
          <button type="button" className="ds-mark ds-mark--sel" aria-pressed={selected} aria-label="Select" onClick={onSelect}>{selected && <Check />}</button>
          <button type="button" className="ds-mark ds-mark--like" aria-pressed={liked} aria-label="Like" onClick={onLike}><Heart /></button>
        </div>
      )}
      <div className="ds-block-cap">
        <span>{it.title || "Untitled"}</span>
        {liked && <Heart className="ds-heart" />}
        {it.kind !== "image" && <span className="ds-faint">{it.kind}</span>}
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
          <Block key={it.key || it.id} it={it} selected={sel.has(it.id)} liked={likes.has(it.id)}
            onSelect={() => setSel((s) => flip(s, it.id))} onLike={() => setLikes((s) => flip(s, it.id))} />
        ))}
        {items.length === 0 && <p className="ds-muted">{emptyNote || "Nothing here with these filters."}</p>}
      </div>
      {sel.size > 0 && (
        <div className="ds-selbar">
          <span className="ds-small ds-ink ds-num">{sel.size} selected</span>
          <button type="button" className="ds-link">Like</button>
          <button type="button" className="ds-link">Save to board</button>
          <button type="button" className="ds-link">Export</button>
          <button type="button" className="ds-btn ds-btn--primary ml-auto" onClick={() => setSel(new Set())}>Done</button>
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
  // Section links always show the project's own sections; a deeper board underlines the section it sits in.
  const sectionOf = (id: string) => {
    for (let b = byId.get(id); b; b = b.parent_id ? byId.get(b.parent_id) : undefined) if (b.parent_id === pid) return b.id;
    return pid;
  };
  const sections = project
    ? [{ id: pid, name: "All", total: project.total }, ...project.children.map((id) => byId.get(id)).filter(Boolean).map((b) => ({ id: b!.id, name: b!.name, total: b!.total }))]
    : DEMO_SECTIONS;
  const path: { id: string; name: string }[] = [];
  for (let b = cur; b; b = b.parent_id ? byId.get(b.parent_id) : undefined) path.unshift({ id: b.id, name: b.name });
  if (!path.length) path.push({ id: pid, name: project?.name || "Out of This Skin" });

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

  return (
    <div className="ds-app">
      <SidebarPreview key={pid} lib={lib} active={current} onPick={(b) => { if (inProject(b)) setCurrent(b.id); }} />
      <div className="ds-main">
        <div className="ds-main-scroll">
          <ProjectHeader
            path={path} onPath={setCurrent}
            total={(current === pid ? project?.total : cur?.total) || 0}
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
