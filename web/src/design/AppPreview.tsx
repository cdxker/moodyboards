// A project page in the MoodyBoards design system: the sidebar, then straight into the artwork. No top bar: the
// sidebar already says where you are and takes you everywhere else. Real boards and pictures; nothing is saved.
import { useMemo, useState } from "react";
import { Check, ChevronDown, FolderPlus, Heart, Keyboard, Link, Plus, RefreshCw, Search, X } from "lucide-react";
import { thumbUrl } from "@/lib/api";
import type { Board, Item } from "@/lib/types";
import { hasPicture, type Library } from "./data";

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
          <button type="button" className="ds-mark ds-mark--like like-button" aria-pressed={liked} aria-label="Like" onClick={onLike}><Heart /></button>
        </div>
      )}
      <div className="ds-block-cap">
        <span>{it.title || "Untitled"}</span>
        {it.kind !== "image" && <span className="ds-faint">{it.kind}</span>}
      </div>
    </div>
  );
}

/** The selection bar: it floats over the bottom of the gallery. Plain actions are icons, the rest are words. */
export function SelBar({ count, onAll, onDone }: { count: number; onAll?: () => void; onDone?: () => void }) {
  return (
    <div className="ds-selbar" role="toolbar" aria-label="Selection">
      <span className="ds-small ds-ink ds-num">{count} selected</span>
      <button type="button" className="ds-link" onClick={onAll}>Select all</button>
      <button type="button" className="ds-btn ds-btn--icon" aria-label="Like" title="Like"><Heart /></button>
      <button type="button" className="ds-btn ds-btn--icon" aria-label="Copy link" title="Copy link"><Link /></button>
      <span className="ds-selbar-rule" aria-hidden />
      <button type="button" className="ds-btn ds-btn--primary"><FolderPlus />Save to board</button>
      <button type="button" className="ds-btn ds-btn--icon" aria-label="Done" title="Done" onClick={onDone}><X /></button>
    </div>
  );
}

export function Gallery({ items, emptyNote }: { items: Item[]; emptyNote?: string }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [likes, setLikes] = useState<Set<string>>(() => new Set(items.filter((i) => i.flag === 1).map((i) => i.id)));
  const flip = (set: Set<string>, id: string) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); return n; };
  return (
    <>
      <div className="ds-gallery">
        {items.map((it) => (
          <Block key={it.key || it.id} it={it} selected={sel.has(it.id)} liked={likes.has(it.id)}
            onSelect={() => setSel((s) => flip(s, it.id))} onLike={() => setLikes((s) => flip(s, it.id))} />
        ))}
        {items.length === 0 && <p className="ds-muted">{emptyNote || "Nothing on this board yet."}</p>}
      </div>
      {sel.size > 0 && <SelBar count={sel.size} onAll={() => setSel(new Set(items.map((i) => i.id)))} onDone={() => setSel(new Set())} />}
    </>
  );
}

/* ---------- the whole page ---------- */

export function AppPreview({ lib }: { lib: Library }) {
  const project = lib.project;
  const [picked, setCurrent] = useState<string | null>(null);
  const pid = project?.id || "all";
  const current = picked ?? pid; // the whole project until a section is chosen

  const items = useMemo(() => {
    const within = current === pid ? null : lib.subtree.get(current);
    const seen = new Set<string>();
    return (project?.items || []).filter((it) => {
      if (within && !within.has(it.section || "")) return false;
      if (seen.has(it.id)) return false;
      seen.add(it.id);
      return it.kind === "poem" || hasPicture(it);
    }).slice(0, SHOW);
  }, [project, current, pid, lib.subtree]);

  const inProject = (b: Board) => !!project && (lib.subtree.get(pid)?.has(b.id) ?? false);

  return (
    <div className="ds-app">
      <SidebarPreview key={pid} lib={lib} active={current} onPick={(b) => { if (inProject(b)) setCurrent(b.id); }} />
      <div className="ds-main">
        {/* Keyed by board, so each one opens at its top. */}
        <div key={current} className="ds-main-scroll">
          <Gallery items={items} emptyNote={lib.ready ? undefined : "Loading pictures from MoodyBoards…"} />
        </div>
      </div>
    </div>
  );
}

/* Shown only when the API is not reachable (a static publish). */
const DEMO_BOARDS: Board[] = ["Out of This Skin", "Window Face", "First Step", "Eight Rooms"].map((name, i) => ({
  id: "demo" + i, name, description: "", parent_id: null, position: i, depth: 0, path: [], children: [], count: 0, total: [1170, 5, 80, 4][i], cover_id: null, updated_at: 0,
}));
