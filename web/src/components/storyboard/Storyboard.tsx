// A storyboard: a board whose items are panels in order. Three pieces, all drawn from the panel list the agent saved,
// so nobody has to draw a contact sheet.
//   StackTile       on its project, the whole storyboard is one tile; moving across it flips through the panels
//   StoryboardSheet opened, it lies over the page as a sheet of every panel, from 8 across down to 1
//   PanelBar        a panel opened large gets the cuts on a timeline, and plays at each panel's rough seconds
// Panels are ordinary tiles, so selecting, liking, commenting and Copy link work as they do in any gallery.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, MessageSquare, Minus, Pause, Play, Plus, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fileUrl, thumbUrl } from "@/lib/api";
import { playbackClock, plural } from "@/lib/format";
import { CAP_H, type Box } from "@/lib/layout";
import { hint } from "@/lib/shortcuts";
import type { Board, Item } from "@/lib/types";
import {
  SB_STEPS, closeStoryboard, isStoryboard, keyOf, openDetail, playStoryboard, stepDetail, toggleSel, useMoody, visibleItems, zoomStoryboard,
} from "@/lib/store";
import { useComments } from "../Comments";
import { Tile, paper } from "../gallery/Tile";

const nn = (n: number) => String(n).padStart(2, "0");
const secs = (s: number) => `${Math.round(s * 10) / 10}s`;
const titleOf = (p: Item) => p.panel || p.title || "Untitled";
const fresh = "text-[11px] font-semibold tracking-[.05em] text-[var(--new)]";
const NONE: Item[] = [];

/** The storyboard as one tile: its first frame with two more behind it. */
export function StackTile({ board, panels, box }: { board: Board; panels: Item[]; box: Box }) {
  const [at, setAt] = useState(-1); // the panel under the pointer; -1 at rest
  const warm = useRef(false);
  const p = panels[Math.max(0, at)];
  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    const r = e.currentTarget.getBoundingClientRect();
    if (!warm.current) { warm.current = true; panels.forEach((x) => { new Image().src = thumbUrl(x.id); }); }
    setAt(Math.max(0, Math.min(panels.length - 1, Math.floor(((e.clientX - r.left) / r.width) * panels.length))));
  };
  return (
    <a href={`#board/${board.id}`} data-entry={"stack:" + board.id} aria-label={`${board.name}, a storyboard of ${plural(panels.length, "panel")}`}
      style={{ width: box.w, height: box.h, transform: `translate(${box.x}px,${box.y}px)` }}
      className="group/tile absolute top-0 left-0 block cursor-pointer">
      <div onPointerMove={onMove} onPointerLeave={() => setAt(-1)} style={{ height: box.h - CAP_H }}
        className="relative bg-surface [box-shadow:7px_-7px_0_-1px_var(--bg),7px_-7px_0_0_var(--line-strong),14px_-14px_0_-1px_var(--bg),14px_-14px_0_0_var(--line-strong)]">
        <img src={thumbUrl(p.id)} alt="" className="absolute inset-0 block size-full object-cover" />
        <span className={cn(paper, "pointer-events-none absolute bottom-2 left-2 h-6 px-2 text-xs tabular-nums transition-opacity", at >= 0 && "opacity-0")}>
          {plural(panels.length, "panel")}
        </span>
        <span className={cn("pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-background", at < 0 && "opacity-0")}>
          <span className="block size-full origin-left bg-foreground" style={{ transform: `scaleX(${(at + 1) / panels.length})` }} />
        </span>
      </div>
      <div className="flex h-7 items-end gap-2 text-xs text-muted-foreground transition-colors group-hover/tile:text-ink">
        <span className="min-w-0 flex-1 truncate">
          {at < 0 ? board.name : `${nn(at + 1)}. ${titleOf(p)}${p.caption ? ". " + p.caption : ""}`}
        </span>
        {!/storyboard/i.test(board.name) && <span className="flex-none text-faint">Storyboard</span>}
      </div>
    </a>
  );
}

function PanelCell({ it, n, cw, isNew, small, large, full, selected, focused, selecting, eager }: {
  it: Item; n: number; cw: number; isNew: boolean; small: boolean; large: boolean; full: boolean; selected: boolean; focused: boolean; selecting: boolean; eager: boolean;
}) {
  const count = useComments((s) => s.counts[it.id] || 0);
  const h = Math.round(cw * (it.w && it.h && it.w > 0 ? it.h / it.w : 9 / 16));
  return (
    <div className="min-w-0">
      <div className="flex h-[26px] items-baseline gap-2 text-xs text-faint tabular-nums">
        <span>{nn(n)}</span>
        {it.act && !small && <span className="truncate text-[11px] font-semibold tracking-[.05em] text-ink uppercase">{it.act}</span>}
        <span className="ml-auto flex gap-2 whitespace-nowrap">
          {!!it.seconds && <span>{secs(it.seconds)}</span>}
          {isNew && <span className={fresh}>NEW</span>}
        </span>
      </div>
      <div className="relative" style={{ height: h }}>
        <Tile item={it} tileKey={keyOf(it)} box={{ x: 0, y: 0, w: cw, h }} bare full={full} selected={selected} focused={focused} selecting={selecting}
          captionBoard={null} eager={eager} draggable={false} dragOver={false} />
      </div>
      <div className={cn("flex items-baseline gap-2 font-medium text-ink", small ? "mt-2 text-xs" : large ? "mt-3 text-xl" : "mt-3 text-[15px] leading-[1.3]")}>
        <span className="min-w-0 truncate">{titleOf(it)}</span>
        {count > 0 && <span className="ml-auto flex flex-none items-center gap-1 text-xs font-normal text-muted-foreground" aria-label={count + " comments"}><MessageSquare className="size-3" />{count}</span>}
      </div>
      {!small && it.caption && <p className={cn("mt-0.5 text-muted-foreground", large ? "text-[15px]" : "text-[13px] leading-[1.4]")}>{it.caption}</p>}
    </div>
  );
}

/** The open storyboard, over whatever page it was opened from. Its children float over its foot (the selection bar). */
export function StoryboardSheet({ children }: { children?: React.ReactNode }) {
  const on = useMoody(isStoryboard);
  return on ? <Sheet>{children}</Sheet> : null;
}

function Sheet({ children }: { children?: React.ReactNode }) {
  const id = useMoody((s) => s.route.arg!);
  const name = useMoody((s) => s.boards.find((b) => b.id === id)?.name ?? "Storyboard");
  const bd = useMoody((s) => (s.boardData?.id === id ? s.boardData : null));
  const items = useMoody((s) => s.items);
  const cols = useMoody((s) => s.sbCols);
  const sel = useMoody((s) => s.sel);
  const focus = useMoody((s) => s.focus);
  const panels = bd ? items : NONE; // until its own panels arrive, the gallery still holds the page before
  const info = bd?.storyboard;
  const isNew = new Set(info?.fresh);
  const scroller = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(0);

  useEffect(() => {
    const el = grid.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Zooming keeps one panel where it is: the one under the pointer, or else the first one in view.
  const held = useRef<{ key: string; top: number } | null>(null);
  useEffect(() => useMoody.subscribe((s, prev) => {
    const sc = scroller.current;
    if (s.sbCols === prev.sbCols || !sc) return;
    const top = sc.getBoundingClientRect().top;
    const cell = sc.querySelector<HTMLElement>("[data-key]:hover") ?? [...sc.querySelectorAll<HTMLElement>("[data-key]")].find((c) => c.getBoundingClientRect().bottom > top + 40);
    held.current = cell ? { key: cell.dataset.key!, top: cell.getBoundingClientRect().top } : null;
  }), []);
  useLayoutEffect(() => {
    const h = held.current, sc = scroller.current;
    held.current = null;
    const cell = h && sc?.querySelector<HTMLElement>(`[data-key="${CSS.escape(h.key)}"]`);
    if (cell && sc) sc.scrollTop += cell.getBoundingClientRect().top - h!.top;
  }, [cols]);

  // Pinch, or the wheel with Ctrl or Cmd held, zooms. The page itself must not zoom, so this cannot be passive.
  useEffect(() => {
    const sc = scroller.current;
    if (!sc) return;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      acc += e.deltaY;
      if (Math.abs(acc) >= 30) { zoomStoryboard(Math.sign(acc)); acc = 0; }
    };
    sc.addEventListener("wheel", onWheel, { passive: false });
    return () => sc.removeEventListener("wheel", onWheel);
  }, []);

  const k = SB_STEPS.indexOf(cols), small = cols >= 6, large = cols <= 2, gap = small ? 14 : 20;
  const cw = W > 0 ? (W - gap * (cols - 1)) / cols : 0;
  const full = cw * (window.devicePixelRatio || 1) > 640; // wider than its 640px thumbnail on this screen
  return (
    <section aria-label={name} className="fixed inset-0 z-30 flex flex-col bg-background">
      <header className="flex h-14 flex-none items-center gap-3.5 border-b pr-4 pl-6 max-sm:gap-2 max-sm:pl-4">
        <h2 className="text-xl font-medium tracking-tight whitespace-nowrap text-ink">{name}</h2>
        {info && (
          <span className="min-w-0 truncate text-[13px] text-muted-foreground max-sm:hidden">
            {plural(panels.length, "panel")}{info.seconds > 0 && ` · about ${Math.round(info.seconds)} seconds`}
            {info.prev && info.fresh.length > 0 && <> · <b className="font-medium text-[var(--new)]">{info.fresh.length} new</b> since {info.prev.name}</>}
          </span>
        )}
        <div className="ml-auto flex h-8 flex-none items-center rounded-xs border">
          <Button variant="ghost" size="icon" disabled={k === SB_STEPS.length - 1} aria-label="Smaller panels" {...hint("Smaller panels", "zoomOut")} onClick={() => zoomStoryboard(1)}><Minus /></Button>
          <span className="min-w-[76px] text-center text-xs text-muted-foreground tabular-nums">{cols} across</span>
          <Button variant="ghost" size="icon" disabled={k === 0} aria-label="Larger panels" {...hint("Larger panels", "zoomIn")} onClick={() => zoomStoryboard(-1)}><Plus /></Button>
        </div>
        <Button size="icon" aria-label="Close" {...hint("Close", "close")} onClick={closeStoryboard}><X /></Button>
      </header>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-6 pt-6 pb-24 [scrollbar-gutter:stable] max-sm:px-4">
        <div ref={grid} className="grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: `${small ? 20 : 30}px ${gap}px` }}>
          {cw > 0 && panels.map((it, i) => (
            <PanelCell key={keyOf(it)} it={it} n={i + 1} cw={cw} isNew={isNew.has(it.id)} small={small} large={large} full={full}
              selected={sel.has(keyOf(it))} focused={focus === keyOf(it)} selecting={sel.size > 0} eager={i < 16} />
          ))}
        </div>
        {bd && !panels.length && <p className="max-w-[60ch] text-muted-foreground">No panels yet. An agent fills a storyboard with save_storyboard, or save frames to this board and drag them into order.</p>}
      </div>
      {children}
    </section>
  );
}

/** Under a panel opened large: the storyboard's cuts as a timeline, then what the panel is. Play steps on at each
 *  panel's rough seconds. A storyboard with no seconds gives every panel the same share and a short beat. */
export function PanelBar() {
  const panels = useMoody(useShallow(visibleItems));
  const key = useMoody((s) => s.detail?.key);
  const playing = useMoody((s) => s.sbPlaying);
  const board = useMoody((s) => s.boardData);
  const picked = useMoody((s) => !!key && s.sel.has(key));
  const count = useMoody((s) => s.sel.size);
  const i = panels.findIndex((p) => keyOf(p) === key);
  const timed = panels.some((p) => p.seconds);
  const len = panels.map((p) => (timed ? p.seconds || 1 : 1));
  const sum = len.reduce((a, b) => a + b, 0) || 1;
  const at: number[] = [];
  len.reduce((a, b, q) => { at[q] = a; return a + b; }, 0);
  const beat = i < 0 ? 0 : timed ? len[i] : 1.8;

  useEffect(() => {
    if (!playing || i < 0) return;
    const next = panels[i + 1];
    if (next?.kind === "image") new Image().src = fileUrl(next.id); // ready before the cut
    const t = window.setTimeout(() => (next ? stepDetail(1) : playStoryboard(false)), beat * 1000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, key, beat]);

  if (i < 0) return null;
  const p = panels[i], isNew = !!board?.storyboard?.fresh.includes(p.id);
  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), f = ((e.clientX - r.left) / r.width) * sum;
    let q = panels.length - 1;
    while (q > 0 && at[q] > f) q--;
    openDetail(panels[q].id, keyOf(panels[q]));
  };
  return (
    <div className="mb-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" aria-label={playing ? "Pause" : "Play"} {...hint(playing ? "Pause" : "Play the storyboard", "play")} onClick={() => playStoryboard()}>
          {playing ? <Pause className="fill-current" /> : <Play className="fill-current" />}
        </Button>
        <span className="text-xs text-muted-foreground tabular-nums">{timed ? playbackClock(at[i]) : `${i + 1}`}</span>
        <div role="slider" aria-label="Panels" aria-valuemin={1} aria-valuemax={panels.length} aria-valuenow={i + 1} aria-valuetext={`Panel ${i + 1} of ${panels.length}`}
          onClick={seek} className="relative h-6 flex-1 cursor-pointer">
          <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-line-strong" />
          {/* While playing, the line runs to the end of this panel in the time the panel has. */}
          <span className="absolute left-0 top-1/2 h-0.5 -translate-y-1/2 bg-ink ease-linear"
            style={{ width: `${(((playing ? at[i] + len[i] : at[i])) / sum) * 100}%`, transitionProperty: "width", transitionDuration: playing ? `${beat}s` : "0s" }} />
          {at.slice(1).map((a, q) => <i key={q} className="pointer-events-none absolute top-1/2 h-[9px] w-px -translate-y-1/2 bg-background" style={{ left: `${(a / sum) * 100}%` }} />)}
          <span className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-ink" style={{ left: `${(at[i] / sum) * 100}%` }} />
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">{timed ? playbackClock(sum) : panels.length}</span>
      </div>
      <div className="mt-3 flex items-baseline gap-2 text-xl font-medium tracking-tight text-ink">
        <span className="font-normal text-faint tabular-nums">{nn(i + 1)}</span>
        <span className="min-w-0 [overflow-wrap:anywhere]">{titleOf(p)}</span>
        <span className="ml-auto flex flex-none gap-2 text-xs font-normal tracking-normal text-faint">
          {!!p.seconds && <span>{secs(p.seconds)}</span>}
          {isNew && <span className={fresh}>NEW</span>}
        </span>
      </div>
      {p.caption && <p className="mt-0.5 text-muted-foreground">{p.caption}</p>}
      <p className="mt-1 flex items-center gap-3 text-xs text-faint">
        <span>Panel {i + 1} of {panels.length} in {board?.name}{p.act ? ` · ${p.act}` : ""}</span>
        {count > 0 && <span className="ml-auto tabular-nums">{count} selected</span>}
        <button type="button" aria-pressed={picked} {...hint(picked ? "Unselect this panel" : "Select this panel", "select")} onClick={() => toggleSel(keyOf(p))}
          className={cn(!count && "ml-auto", "flex h-6 flex-none items-center gap-1.5 border px-2", picked ? "border-ink bg-ink text-background" : "border-line-strong text-muted-foreground hover:border-ink hover:text-ink")}>
          {picked && <Check className="size-3" />}{picked ? "Selected" : "Select"}
        </button>
      </p>
    </div>
  );
}
