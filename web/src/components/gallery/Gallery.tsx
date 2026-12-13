// The one gallery: Organize (the whole library), every board and shared selections all use it.
// Same toolbar, same selection bar, same tiles.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, X, ExternalLink, Heart, Layers, Link2, Shuffle, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { copyText, plural } from "@/lib/format";
import { layout, type Entry } from "@/lib/layout";
import type { Sort } from "@/lib/types";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  boardById, toggleSection, clearSel, copySelection, hasSections, isBoardLike, keyOf, loadMore, openPicker, patch, removeFromBoard,
  reorder, reshuffle, selIds, selectAll, setSort, toggleLiked, useMoody, natural,
} from "@/lib/store";
import { toast } from "sonner";
import { Comments } from "../Comments";
import { Tile } from "./Tile";

const SORTS: Record<"organize" | "board", [Sort, string][]> = {
  organize: [["new", "Newest"], ["old", "Oldest"], ["added", "Recently added"], ["random", "Shuffle"]],
  board: [["board", "Board order"], ["new", "Newest"], ["old", "Oldest"], ["random", "Shuffle"]],
};

function GalleryBar() {
  const route = useMoody((s) => s.route);
  const total = useMoody((s) => s.total);
  const likedOnly = useMoody((s) => s.likedOnly);
  const filtersOpen = useMoody((s) => s.filtersOpen);
  const filtered = useMoody((s) => !!(s.f.query || s.f.kind || s.f.project || s.f.tag));
  const boardLike = isBoardLike(route);
  const sort = useMoody((s) => (boardLike ? s.bsort : s.sort));
  return (
    <div className="flex flex-wrap items-center gap-2 py-3">
      <span className="mr-auto pl-1 text-muted-foreground">
        {route.name === "selection" && "Shared selection · "}
        {plural(total, "item")}
      </span>
      {route.name === "selection" && (
        <Button onClick={() => copyText(location.origin + location.pathname).then(() => toast("Link copied"))}>
          <ExternalLink />Copy link
        </Button>
      )}
      <Button aria-pressed={likedOnly} onClick={toggleLiked}><Heart />Liked</Button>
      <Button aria-pressed={filtersOpen || filtered} onClick={() => useMoody.setState({ filtersOpen: !filtersOpen })}>
        <SlidersHorizontal />Filter
      </Button>
      <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
        <SelectTrigger className="h-10 gap-1 rounded-full border-0 bg-secondary pr-3 pl-4 font-semibold shadow-none hover:bg-surface-2" aria-label="Sort">
          <span className="font-medium text-muted-foreground">Sort</span>
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end">
          {SORTS[boardLike ? "board" : "organize"].map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
        </SelectContent>
      </Select>
      {sort === "random" && <Button onClick={reshuffle}><Shuffle />Shuffle again</Button>}
    </div>
  );
}

function SelectionBar() {
  const n = useMoody((s) => selIds(s).length);
  const onBoard = useMoody((s) => s.route.name === "board");
  const history = useMoody(s=>s.historyItems !== null);
  const board = useMoody(s=>s.board);
  const [commenting, setCommenting] = useState(false);
  useEffect(()=>setCommenting(false),[board,history,n===0]);
  if (!n) return null;

  const at = (e: React.MouseEvent) => (e.currentTarget as HTMLElement).getBoundingClientRect();
  return (
    <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-md border bg-background py-2 pr-2 pl-4 shadow-rest">
      <b className="mr-auto font-semibold">{n} selected</b>
      <Button size="sm" onClick={() => patch(selIds(), { flag: 1 })}><Heart />Like</Button>
      <Button size="sm" onClick={(e) => openPicker(at(e), selIds())}><Layers />Save to board</Button>
      <Button size="sm" title="Copy one link to these items for an agent" onClick={() => copySelection(selIds())}><Link2 />Copy link</Button>
      {onBoard && board && <>
        <Button size="sm" aria-expanded={commenting} onClick={()=>setCommenting(!commenting)}>Comment</Button>
        {commenting && <div className="absolute top-full left-4 w-[min(400px,90%)] border bg-background px-4 pt-3 shadow-lg">
          <div className="flex items-center justify-between">Comment on {n} selected{n===1?" item":" items"}<Button size="icon-sm" variant="ghost" aria-label="Cancel comment" onClick={()=>setCommenting(false)}><X/></Button></div>
          <Comments key={selIds().join(",")} board={board} ids={selIds()} onPosted={()=>{setCommenting(false);clearSel()}}/>
        </div>}
      </>}
      {onBoard && !history && (
        <>
          <Button size="sm" title="Take these off this board and put them on another, or into a section" onClick={(e) => openPicker(at(e), selIds(), "move")}><Layers />Move to…</Button>
          <Button size="sm" variant="destructive" onClick={removeFromBoard}>Remove from board</Button>
        </>
      )}
      <Button size="sm" variant="ghost" onClick={selectAll}>Select all</Button>
      <Button size="sm" aria-pressed onClick={clearSel}>Done</Button>
    </div>
  );
}

function emptyText(s: ReturnType<typeof useMoody.getState>) {
  if (s.f.query || s.f.kind || s.f.project || s.f.tag || s.likedOnly) return "Nothing matches. Turn off Liked or clear a filter chip in the search bar.";
  if (s.historyItems) return "New images from this thread will appear here.";
  if (s.route.name === "board") return s.boardData?.children.length
    ? "Nothing in these sections yet. In Organize, tap the circle on anything, then Save to board and pick a section."
    : "Nothing saved here yet. In Organize, tap the circle on anything, then Save to board. Agents can fill it too.";
  return "Nothing here yet.";
}

/** A section header on a project, spanning every column: its path below the project, and its count. */
function SectionHead({ section, count, style }: { section: string; count: number; style: React.CSSProperties }) {
  const bd = useMoody((s) => s.boardData);
  const board = useMoody((s) => s.board);
  const b = boardById(section);
  const rel = b && bd ? b.path.slice(bd.path.length + 1).concat(section === board ? [] : [b.name]) : [];
  const name = rel.at(-1) ?? `On ${bd?.name}`;
  const path = rel.join(" / ") || name;
  const anchor = `board/${board}/section/${section}`;
  const heading = useRef<HTMLAnchorElement>(null);
  const jump = useMoody((s) => s.pendingSection === section);
  useLayoutEffect(() => {
    if (!jump || !heading.current) return;
    heading.current.focus({ preventScroll: true });
    heading.current.scrollIntoView({ block: "start" });
    useMoody.setState({ pendingSection: null });
  }, [jump]);
  const folded = useMoody((s) => s.folded.has(section));
  return (
    <h2 style={style} className="absolute top-0 left-0 flex items-end pb-2 text-xl text-ink">
      {/* Native link copying and new tabs, with disclosure behavior for ordinary activation. */}
      <a ref={heading} id={anchor} href={`#${anchor}`} role="button" aria-expanded={!folded} title={path}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          toggleSection(section);
        }}
        onKeyDown={(e) => {
          if (e.key === " ") {
            e.preventDefault();
            if (!e.repeat) toggleSection(section);
          }
        }}
        className="group/fold flex h-8 scroll-mt-3 min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left max-sm:gap-1">
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground group-hover/fold:text-ink group-aria-expanded/fold:rotate-90 motion-safe:transition-transform" />
        {rel.length > 1 && <>
          <span className="shrink-[999] truncate text-muted-foreground">{rel.slice(0, -1).join(" / ")}</span>
          <span className="text-faint">/</span>
        </>}
        <span className="truncate font-medium tracking-tight">{name}</span>
        <span className="shrink-0 text-md text-muted-foreground tabular-nums">{count.toLocaleString()}</span>
      </a>
    </h2>
  );
}

function Canvas() {
  const items = useMoody((s) => s.items);
  const sel = useMoody((s) => s.sel);
  const focus = useMoody((s) => s.focus);
  const view = useMoody((s) => s.view);
  const size = useMoody((s) => s.size);
  const naturalVersion = useMoody((s) => s.naturalVersion);
  const routeName = useMoody((s) => s.route.name);
  const board = useMoody((s) => s.board);
  const bsort = useMoody((s) => s.bsort);
  const folded = useMoody((s) => s.folded);
  const grouped = useMoody((s) => hasSections(s) && s.bsort === "board");
  const sections = useMoody((s) => hasSections(s));
  const narrow = useIsMobile();
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const entries = useMemo<Entry[]>(() => {
    if (!grouped) return items.map((item) => ({ type: "item", key: keyOf(item), item }));
    const counts = new Map<string, number>();
    for (const it of items) counts.set(it.section!, (counts.get(it.section!) || 0) + 1);
    const out: Entry[] = [];
    let last: string | undefined;
    for (const item of items) {
      if (item.section !== last) { last = item.section; out.push({ type: "head", key: "head:" + last, section: last!, count: counts.get(last!)! }); }
      if (!folded.has(item.section!)) out.push({ type: "item", key: keyOf(item), item });
    }
    return out;
  }, [items, grouped, folded]);

  const { boxes, height } = useMemo(
    () => layout(entries, width, view, size, natural, narrow),
    // naturalVersion: a picture taught the layout a new shape
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entries, width, view, size, narrow, naturalVersion],
  );
  const eager = useMemo(() => {
    const ids = new Set<string>();
    for (const entry of entries) {
      if (entry.type === "item") ids.add(entry.item.id);
      if (ids.size === 16) break;
    }
    return ids;
  }, [entries]);

  // Drag to reorder a board without sections (Board order only).
  const history = useMoody(s=>s.historyItems !== null);
  const canDrag = !history && routeName === "board" && bsort === "board" && !sections;
  const dragId = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const onDragStart = useCallback((id: string) => { dragId.current = id; }, []);
  const onDragOverTile = useCallback((key: string) => { if (dragId.current) setOver(key); }, []);
  const onDropTile = useCallback((id: string) => { const d = dragId.current; dragId.current = null; setOver(null); if (d) reorder(d, id); }, []);
  const onDragEnd = useCallback(() => { dragId.current = null; setOver(null); }, []);

  const selecting = sel.size > 0;
  return (
    <div ref={ref} className="relative overflow-hidden rounded-md" style={{ height }}>
      {width > 0 && entries.map((e) => {
        const box = boxes.get(e.key);
        if (!box) return null;
        if (e.type === "head") return <SectionHead key={e.key} section={e.section} count={e.count} style={{ width: box.w, height: box.h, transform: `translate(0,${box.y}px)` }} />;
        const it = e.item;
        return (
          <Tile
            key={e.key}
            item={it}
            tileKey={e.key}
            box={box}
            selected={sel.has(e.key)}
            focused={focus === e.key}
            selecting={selecting}
            captionBoard={!history && routeName === "board" ? it.section || board : null}
            eager={eager.has(it.id)}
            draggable={canDrag}
            dragOver={over === e.key}
            onDragStart={canDrag ? onDragStart : undefined}
            onDragOverTile={canDrag ? onDragOverTile : undefined}
            onDropTile={canDrag ? onDropTile : undefined}
            onDragEnd={canDrag ? onDragEnd : undefined}
          />
        );
      })}
    </div>
  );
}

/** The next page loads by itself when the bottom of the gallery comes within a screen of view. */
function More({ root }: { root: HTMLElement | null }) {
  const route = useMoody((s) => s.route.name);
  const hasMore = useMoody((s) => s.offset < s.total);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current || route !== "organize") return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) loadMore(); }, { root, rootMargin: "0px 0px 1200px 0px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [root, route, hasMore]);
  return (
    <div ref={ref} className="pt-5 pb-8 text-center">
      {route === "organize" && hasMore && <Button onClick={loadMore}>Show more</Button>}
    </div>
  );
}

export function Gallery({ scrollRoot }: { scrollRoot: HTMLElement | null }) {
  const count = useMoody((s) => s.items.length);
  const empty = useMoody((s) => emptyText(s));
  return (
    <section>
      <GalleryBar />
      <SelectionBar />
      <Canvas />
      {count === 0 && <p className={cn("mx-1 mt-2 mb-5 text-muted-foreground")}>{empty}</p>}
      <More root={scrollRoot} />
    </section>
  );
}
