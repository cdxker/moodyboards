// The one gallery: Organize (the whole library), every board and shared selections all use it.
// Same tiles, same selection bar. It opens straight into the work: its controls are in the top strip (TopBar).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, FolderPlus, Heart, Link, MessageSquare, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { layout, type Entry } from "@/lib/layout";
import { hint } from "@/lib/shortcuts";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  currentBoard, boardById, toggleSection, clearSel, copySelection, hasSections, keyOf, loadMore, openPicker, patch, removeFromBoard,
  reorder, selIds, selectAll, useMoody, natural,
} from "@/lib/store";
import { Comments } from "../Comments";
import { Tile } from "./Tile";
import { StackTile } from "../storyboard/Storyboard";
import { flushSync } from "react-dom";

/** What to do with the selection: a bar floating over the bottom of the page, so picking never moves the gallery.
    Actions an icon says plainly are icons; the rest stay words. */
export function SelectionBar() {
  const n = useMoody((s) => selIds(s).length);
  const onBoard = useMoody((s) => s.route.name === "board");
  const history = useMoody(s=>s.historyItems !== null);
  const board = useMoody(currentBoard);
  const [commenting, setCommenting] = useState(false);
  useEffect(()=>setCommenting(false),[board,history,n===0]);
  if (!n) return null;
  const at = (e: React.MouseEvent) => (e.currentTarget as HTMLElement).getBoundingClientRect();
  const word = { variant: "word", size: "word", className: "px-2" } as const;
  const icon = { variant: "ghost", size: "icon" } as const;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center px-3">
      <div role="toolbar" aria-label="Selection" className="pointer-events-auto relative flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xs border border-line-strong bg-surface-2 p-2 shadow-lg transition-[opacity,translate] duration-200 ease-moody starting:translate-y-2 starting:opacity-0">
        <span className="px-2 text-sm font-medium text-ink tabular-nums">{n} selected</span>
        <Button {...word} {...hint("Select everything here", "selectAll")} onClick={selectAll}>Select all</Button>
        <Button {...icon} {...hint("Like", "like")} aria-label="Like" onClick={() => patch(selIds(), { flag: 1 })}><Heart /></Button>
        <Button {...icon} {...hint("Copy one link to these for an agent", "copyLink")} aria-label="Copy link" onClick={() => copySelection(selIds())}><Link /></Button>
        <Button {...icon} id="selection-comment" {...hint("Comment", "comment")} aria-label="Comment" aria-expanded={commenting} className="aria-expanded:text-ink" onClick={()=>setCommenting(!commenting)}><MessageSquare /></Button>
        {commenting && <div className="absolute inset-x-0 bottom-full mb-2 shadow-lg">
          <Comments key={selIds().join(",")} ids={selIds()} autoFocus about={n === 1 ? "1 item" : n + " items"}
            onDismiss={()=>setCommenting(false)} onPosted={()=>{setCommenting(false);clearSel()}}/>
        </div>}
        {onBoard && !history && (
          <>
            <Button {...word} {...hint("Move to another board or section", "moveTo")} onClick={(e) => openPicker(at(e), selIds(), "move")}>Move to…</Button>
            <Button {...icon} {...hint("Remove from board")} aria-label="Remove from board" onClick={removeFromBoard}><Trash2 /></Button>
          </>
        )}
        <span aria-hidden className="mx-1 h-5 w-px bg-line-strong max-sm:hidden" />
        <Button variant="default" {...hint("Choose a board", "pick")} onClick={(e) => openPicker(at(e), selIds())}><FolderPlus /><span>Save<span className="max-sm:hidden"> to board</span></span></Button>
        <Button {...icon} {...hint("Done", "done")} aria-label="Done" onClick={clearSel}><X /></Button>
      </div>
    </div>
  );
}

function emptyText(s: ReturnType<typeof useMoody.getState>) {
  if (s.f.query || s.f.kind || s.f.project || s.f.tag || s.likedOnly) return "Nothing matches. Turn off Liked or clear a filter in the search strip.";
  if (s.historyItems) return "New images from this thread will appear here.";
  if (s.route.name === "board") return s.boardData?.children.length
    ? "Nothing in these sections yet. In Organize, tap the square on anything, then Save to board and pick a section."
    : "Nothing saved here yet. In Organize, tap the square on anything, then Save to board. Agents can fill it too.";
  return "Nothing here yet.";
}

/** A section header on a project, spanning every column: its path below the project, and its count. */
function SectionHead({ section, count, style }: { section: string; count: number; style: React.CSSProperties }) {
  const bd = useMoody((s) => s.boardData);
  const board = useMoody(currentBoard);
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
    <h2 data-entry={"head:" + section} style={style} className="absolute top-0 left-0 flex items-end pb-2 text-xl text-ink">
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

/** The part of the canvas (its own y coordinates) worth drawing: a screen above the view and two below, in half-screen
    steps so a scroll redraws only when it crosses one. Null until it is known, or without a scrolling root: draw all.
    An ordinary scroll stays inside what is drawn and moves the band on the next frame. A long jump (the scrollbar, End,
    a section link) that lands outside it draws the new tiles before that frame paints, so the view is never empty. */
function useBand(canvas: React.RefObject<HTMLDivElement | null>, root: HTMLElement | null) {
  const [band, setBand] = useState<readonly [number, number] | null>(null);
  const drawn = useRef(band); // the band on the page now, not one still waiting to be drawn
  useLayoutEffect(() => { drawn.current = band; }, [band]);
  useEffect(() => {
    const el = canvas.current;
    if (!el || !root) return;
    let raf = 0;
    const measure = () => {
      const top = root.getBoundingClientRect().top - el.getBoundingClientRect().top, h = Math.max(1, root.clientHeight);
      const step = Math.max(100, Math.round(h / 2));
      return { top, h, from: Math.floor((top - h) / step) * step, to: Math.ceil((top + 3 * h) / step) * step };
    };
    const update = () => {
      const { from, to } = measure();
      setBand((b) => (b && b[0] === from && b[1] === to ? b : [from, to]));
    };
    // Only the frame it schedules clears the handle, so cleanup can always cancel a pending one.
    const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); };
    const scrolled = () => {
      const { top, h, from, to } = measure(), d = drawn.current;
      if (d && (top < d[0] || top + h > d[1])) flushSync(() => setBand([from, to]));
      else later();
    };
    update();
    root.addEventListener("scroll", scrolled, { passive: true });
    const ro = new ResizeObserver(later);
    ro.observe(root);
    ro.observe(el);
    return () => { root.removeEventListener("scroll", scrolled); ro.disconnect(); cancelAnimationFrame(raf); };
  }, [canvas, root]);
  return band;
}

function Canvas({ root }: { root: HTMLElement | null }) {
  const items = useMoody((s) => s.items);
  const sel = useMoody((s) => s.sel);
  const focus = useMoody((s) => s.focus);
  const view = useMoody((s) => s.view);
  const size = useMoody((s) => s.size);
  const naturalVersion = useMoody((s) => s.naturalVersion);
  const routeName = useMoody((s) => s.route.name);
  const board = useMoody(currentBoard);
  const bsort = useMoody((s) => s.bsort);
  const folded = useMoody((s) => s.folded);
  const grouped = useMoody((s) => hasSections(s) && s.bsort === "board");
  const sections = useMoody((s) => hasSections(s));
  const stacks = useMoody((s) => s.stacks);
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
    // A project's storyboards come first, one tile each, ahead of its sections.
    const out: Entry[] = stacks.map((st) => ({ type: "stack", key: "stack:" + st.board.id, item: st.panels[0], board: st.board, panels: st.panels }));
    if (!grouped) return out.concat(items.map((item) => ({ type: "item", key: keyOf(item), item })));
    const counts = new Map<string, number>();
    for (const it of items) counts.set(it.section!, (counts.get(it.section!) || 0) + 1);
    let last: string | undefined;
    for (const item of items) {
      if (item.section !== last) { last = item.section; out.push({ type: "head", key: "head:" + last, section: last!, count: counts.get(last!)! }); }
      if (!folded.has(item.section!)) out.push({ type: "item", key: keyOf(item), item });
    }
    return out;
  }, [items, grouped, folded, stacks]);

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
  const [dragging, setDragging] = useState<string | null>(null); // kept on the page, so its dragend still arrives
  const onDragStart = useCallback((id: string) => { dragId.current = id; setDragging(id); }, []);
  const onDragOverTile = useCallback((key: string) => { if (dragId.current) setOver(key); }, []);
  const onDropTile = useCallback((id: string) => { const d = dragId.current; dragId.current = null; setOver(null); setDragging(null); if (d) reorder(d, id); }, []);
  const onDragEnd = useCallback(() => { dragId.current = null; setOver(null); setDragging(null); }, []);
  // Tiles holding something that would be lost if they left the page (Tile's onHold).
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const onHold = useCallback((key: string, on: boolean) => setHeld((h) => {
    if (h.has(key) === on) return h;
    const next = new Set(h);
    if (on) next.add(key); else next.delete(key);
    return next;
  }), []);

  // Only tiles near the view are drawn. Every tile has its box from the layout, so the page keeps its height and every
  // tile its place; a tile far off screen is simply not there. Without this a long session keeps every picture it has
  // passed decoded (about 2 MB a tile) along with every tile's controls. Headers, storyboards and the tile the arrows
  // are on, one being dragged, and one with a caption being written or its comment card open are always drawn.
  const band = useBand(ref, root);
  const near = (box: { y: number; h: number }) => !band || (box.y + box.h >= band[0] && box.y <= band[1]);
  // The keyboard: the tile with the page's focus in it stays drawn wherever the view goes, and so do the entries
  // either side of it, so Tab and Shift+Tab go on to the next and previous tile as they did with every tile drawn.
  // Read once focus has settled: a Tab is a blur and a focus, and only where it ends counts. Nothing is read after the
  // gallery has gone.
  const [focusedEntry, setFocusedEntry] = useState<string | null>(null);
  const focusTimer = useRef(0);
  useEffect(() => () => clearTimeout(focusTimer.current), []);
  const followFocus = () => {
    clearTimeout(focusTimer.current);
    focusTimer.current = window.setTimeout(() => {
      const at = ref.current?.contains(document.activeElement) ? document.activeElement!.closest("[data-key],[data-entry]") : null;
      setFocusedEntry(at?.getAttribute("data-key") ?? at?.getAttribute("data-entry") ?? null);
    });
  };
  const focusedAt = focusedEntry ? entries.findIndex((e) => e.key === focusedEntry) : -1;
  const besideFocus = new Set(focusedAt < 0 ? [] : [entries[focusedAt - 1]?.key, focusedEntry, entries[focusedAt + 1]?.key]);

  const selecting = sel.size > 0;
  return (
    <div ref={ref} className="relative" style={{ height }} onFocus={followFocus} onBlur={followFocus}>
      {width > 0 && entries.map((e) => {
        const box = boxes.get(e.key);
        if (!box) return null;
        if (e.type === "head") return <SectionHead key={e.key} section={e.section} count={e.count} style={{ width: box.w, height: box.h, transform: `translate(0,${box.y}px)` }} />;
        if (e.type === "stack") return <StackTile key={e.key} board={e.board} panels={e.panels} box={box} />;
        if (!near(box) && e.key !== focus && !held.has(e.key) && e.item.id !== dragging && !besideFocus.has(e.key)) return null;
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
            onHold={onHold}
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
    <div ref={ref} className="pt-5 pb-24 text-center">
      {route === "organize" && hasMore && <Button onClick={loadMore}>Show more</Button>}
    </div>
  );
}

export function Gallery({ scrollRoot }: { scrollRoot: HTMLElement | null }) {
  const count = useMoody((s) => s.items.length + s.stacks.length);
  const empty = useMoody((s) => emptyText(s));
  return (
    <section>
      <Canvas root={scrollRoot} />
      {count === 0 && <p className="my-2 max-w-[60ch] text-muted-foreground">{empty}</p>}
      <More root={scrollRoot} />
    </section>
  );
}
