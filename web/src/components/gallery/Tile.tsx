// The one tile, used by every gallery: a square-cornered picture with its title underneath (a caption you can edit
// on boards), and small controls for selection, commenting (a card on the tile, TileComment) and liking. Its box comes from lib/layout.ts, so it is placed at its final size before its picture loads. The picture
// fades in over a blurred 16px preview; a picture seen once shows at once on any redraw. A selected tile's picture
// steps back inside its own frame, so the frame shows around it as a gray mat.
import { memo, useEffect, useRef, useState } from "react";
import { useComments } from "../Comments";
import { Check, Heart, MessageSquare, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { fileUrl, thumbUrl } from "@/lib/api";
import { kindName, playbackClock } from "@/lib/format";
import { CAP_H, type Box } from "@/lib/layout";
import type { Item } from "@/lib/types";
import { hint } from "@/lib/shortcuts";
import { itemHref } from "@/lib/routes";
import { learnRatio, openDetail, seenPics, setCaption, toggleLike, toggleSel, useMoody, useRating } from "@/lib/store";
import { SoundArt } from "@/components/media";
import { TileComment } from "./TileComment";

export interface TileProps {
  item: Item;
  tileKey: string;
  box: Box;
  selected: boolean;
  focused: boolean;
  selecting: boolean;
  /** the board whose caption this tile edits (boards only) */
  captionBoard: string | null;
  eager: boolean;
  draggable: boolean;
  dragOver: boolean;
  onDragStart?: (id: string) => void;
  onDragOverTile?: (key: string) => void;
  onDropTile?: (id: string) => void;
  onDragEnd?: () => void;
  /** no caption line under the picture: the box is all picture (a storyboard panel writes its own lines) */
  bare?: boolean;
  /** drawn larger than its thumbnail: lay the full picture over it once that has loaded */
  full?: boolean;
  /** told while the tile holds something that would be lost if it left the page: a caption being written, an open comment card */
  onHold?: (key: string, held: boolean) => void;
}

/** A small paper square on top of a picture: select on the left, comment and like on the right. */
export const paper = "grid place-items-center rounded-xs bg-background text-ink";
const mark = paper + " absolute top-2 size-6 opacity-0 transition-opacity group-hover/tile:opacity-100 focus-visible:opacity-100";

function TileImpl(p: TileProps) {
  const { item: it, tileKey, box } = p;
  const href = useMoody((s) => itemHref(s.route, it.id, tileKey));
  const { flag, failed } = useRating(it);
  const count = useComments((s) => s.counts[it.id] || 0); // comments on this asset, from anywhere
  const [loaded, setLoaded] = useState(() => seenPics.has(it.id));
  const [settled, setSettled] = useState(() => seenPics.has(it.id)); // blur layer gone
  const [broken, setBroken] = useState(false);
  const [learned, setLearned] = useState<number>(); // a video's length, from the video itself
  const [cap, setCap] = useState(it.caption || "");
  const [commenting, setCommenting] = useState(false);
  const [writing, setWriting] = useState(false); // in the caption
  const hold = p.onHold;
  useEffect(() => {
    if (!hold || !(commenting || writing)) return;
    hold(tileKey, true);
    return () => hold(tileKey, false);
  }, [hold, tileKey, commenting, writing]);
  const bubble = useRef<HTMLButtonElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const previewBar = useRef<HTMLSpanElement>(null);

  const onLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    seenPics.add(it.id);
    setLoaded(true);
    setTimeout(() => setSettled(true), 300); // after the fade
    // Not measured by the server yet: the picture teaches the layout its shape (a one-time move).
    if (!(it.w && it.w > 0) && img.naturalWidth) learnRatio(it.id, img.naturalHeight / img.naturalWidth);
  };

  const onClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("input,button,video[controls],audio")) return;
    e.preventDefault();
    // Shift, Ctrl or Cmd picks a tile from anywhere. Once anything is picked, a plain click picks too.
    if (p.selecting || e.shiftKey || e.ctrlKey || e.metaKey) return toggleSel(tileKey, e.shiftKey);
    videoRef.current?.pause();
    openDetail(it.id, tileKey);
  };

  const hasPreview = !!it.lqip && !settled;
  // How far a selected picture steps back: a mat of about 8% of its short side, never under 10px or over 24px.
  const capH = p.bare ? 0 : CAP_H;
  const short = Math.min(box.w, box.h - capH);
  const inset = 1 - (2 * Math.min(24, Math.max(10, short * 0.08))) / short;
  let media: React.ReactNode;
  if (it.kind === "video") {
    const secs = learned ?? it.duration;
    const length = secs && Number.isFinite(secs) ? playbackClock(secs) : "";
    media = <>
      {/* Not read by the server yet: the video is asked for its own length. A link has no file to ask (its path is null). */}
      <video ref={videoRef} src={fileUrl(it.id)} poster={thumbUrl(it.id)} muted loop playsInline preload={it.duration == null && it.path !== null ? "metadata" : "none"}
        className="relative block size-full object-cover"
        onLoadedMetadata={(e) => setLearned(e.currentTarget.duration)}
        onTimeUpdate={({ currentTarget: v }) => {
          if (previewBar.current && v.duration) previewBar.current.style.transform = `scaleX(${v.currentTime / v.duration})`;
        }} />
      {/* A narrow tile has no room for both marks. The length alone says it is a video. */}
      {(!length || box.w >= 100) && <span className="pointer-events-none absolute bottom-2 left-2 grid size-6 place-items-center rounded-xs bg-background text-foreground group-hover/tile:opacity-0">
        <Play className="size-3 fill-current" />
      </span>}
      {length && <span className={cn(paper, "pointer-events-none absolute right-2 bottom-2 h-6 px-2 text-xs tabular-nums")}>{length}</span>}
      <span className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-background opacity-0 group-hover/tile:opacity-100">
        <span ref={previewBar} className="block size-full origin-left [transform:scaleX(0)] bg-foreground" />
      </span>
    </>;
  } else if (it.kind === "poem") {
    media = (
      <div className="relative h-full overflow-hidden bg-surface px-5 py-5 font-serif text-[15px] leading-[1.55] whitespace-pre-wrap text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-14 after:bg-linear-to-b after:from-transparent after:to-surface">
        {(it.body || it.title || "").slice(0, 700)}
      </div>
    );
  } else if (it.kind === "email") {
    media = (
      <div className="relative h-full overflow-hidden border bg-background p-4 text-xs leading-normal whitespace-pre-line text-muted-foreground [overflow-wrap:anywhere] after:absolute after:inset-x-0 after:bottom-0 after:h-12 after:bg-linear-to-b after:from-transparent after:to-background">
        <b className="mb-2 block text-sm font-medium text-ink">{(it.title || "Email").slice(0, 90)}</b>
        {(it.body || "").slice(0, 360)}
      </div>
    );
  } else if ((it.kind === "audio" && !it.thumb_url) || broken) {
    media = <SoundArt />;
  } else {
    media = (
      <img
        src={thumbUrl(it.id)}
        alt=""
        decoding="async"
        loading={p.eager ? "eager" : "lazy"}
        fetchPriority={p.eager ? "high" : "auto"}
        onLoad={onLoad}
        onError={() => setBroken(true)}
        className={cn("relative block size-full object-cover transition-opacity duration-[260ms] ease-moody", loaded ? "opacity-100" : "opacity-0")}
      />
    );
    // An image that has not loaded paints nothing, so the thumbnail shows through until the full picture is ready.
    if (p.full && it.kind === "image" && it.path) media = <>{media}<img src={fileUrl(it.id)} alt="" decoding="async" loading="lazy" className="absolute inset-0 block size-full object-cover" /></>;
  }

  const commitCaption = () => {
    if (p.captionBoard && cap !== (it.caption || "")) setCaption(it.id, p.captionBoard, cap);
  };

  return (<>
    <div
      data-key={tileKey}
      data-id={it.id}
      draggable={p.draggable || undefined}
      onClick={onClick}
      // Shift-click would also stretch the browser's text selection across the gallery.
      onMouseDown={(e) => { if (e.shiftKey && !(e.target as HTMLElement).closest("input")) e.preventDefault(); }}
      onMouseEnter={() => videoRef.current?.play().catch(() => {})}
      onMouseLeave={() => videoRef.current?.pause()}
      onDragStart={p.draggable ? () => p.onDragStart?.(it.id) : undefined}
      onDragOver={p.onDragOverTile ? (e) => { e.preventDefault(); p.onDragOverTile!(tileKey); } : undefined}
      onDrop={p.onDropTile ? (e) => { e.preventDefault(); p.onDropTile!(it.id); } : undefined}
      onDragEnd={p.onDragEnd}
      style={{ width: box.w, height: box.h, transform: `translate(${box.x}px,${box.y}px)` }}
      className={cn("group/tile absolute top-0 left-0", p.selecting ? "cursor-pointer" : p.draggable ? "cursor-grab" : "cursor-zoom-in")}
    >
      <div
        style={{ height: box.h - capH }}
        className={cn(
          "relative outline-1 outline-offset-4 outline-transparent transition-[outline-color,background-color] group-hover/tile:outline-line-strong",
          commenting && "outline-line-strong",
          p.selected && "bg-surface-2 group-hover/tile:outline-transparent",
          p.focused && "outline-muted-foreground group-hover/tile:outline-muted-foreground",
          p.dragOver && "outline-2 outline-dashed outline-ink",
        )}
      >
        <a href={href} aria-label={it.title || "Open item"} draggable={false}
          style={{ backgroundImage: hasPreview ? `url(${it.lqip})` : undefined, transform: p.selected ? `scale(${inset})` : undefined }}
          className={cn("absolute inset-0 cursor-inherit overflow-hidden bg-surface bg-cover bg-center bg-no-repeat transition-transform duration-200 ease-moody", hasPreview && "blur-preview")}
        >
          {media}
        </a>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); toggleSel(tileKey, e.shiftKey); }}
          {...hint(p.selected ? "Unselect" : "Select", "select")}
          aria-label="Select"
          aria-pressed={p.selected}
          className={cn(mark, "left-2 after:absolute after:-inset-2", (p.selecting || p.focused) && "opacity-100", p.selected && "bg-ink text-background")}
        >
          {p.selected && <Check className="size-3.5 [stroke-width:2.25]" />}
        </button>
        <button
          ref={bubble}
          type="button"
          data-comment-button
          {...hint("Comment", "comment")}
          aria-label="Add a comment"
          aria-haspopup="dialog"
          aria-expanded={commenting}
          className={cn(mark, "right-10 after:absolute after:-inset-1", (p.focused || commenting) && "opacity-100", commenting && "bg-ink text-background")}
          onClick={(e) => {
            e.stopPropagation();
            setCommenting(!commenting);
          }}
        >
          <MessageSquare className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); toggleLike(it.id); }}
          {...(failed ? hint("Couldn’t save. Click to try again") : flag === 1 ? hint("Unlike", "unrate") : hint("Like", "like"))}
          aria-label="Like"
          aria-description={failed ? "Couldn’t save. Try again." : undefined}
          aria-pressed={flag === 1}
          className={cn(mark, "like-button right-2 after:absolute after:-inset-2 after:-left-1", (p.focused || flag === 1 || failed) && "opacity-100")}
        >
          <Heart className="size-3.5" />
          {failed && <span className="like-error" aria-hidden>!</span>}
        </button>
      </div>
      {!p.bare && <div className="flex h-7 items-end gap-2 text-xs text-muted-foreground transition-colors group-hover/tile:text-ink">
        {p.captionBoard ? (
          <input
            value={cap}
            aria-label="Caption"
            onChange={(e) => setCap(e.target.value)}
            onFocus={() => setWriting(true)}
            onBlur={() => { commitCaption(); setWriting(false); }}
            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
            placeholder={it.title || "Untitled"}
            className="min-w-0 flex-1 truncate border-0 bg-transparent p-0 outline-none placeholder:text-inherit focus:text-ink focus:underline focus:decoration-1 focus:underline-offset-4 focus-visible:outline-none"
          />
        ) : (
          <span className="min-w-0 flex-1 truncate" title={it.title || undefined}>{it.title || "Untitled"}</span>
        )}
        {count>0 && <span className="flex items-center gap-1 text-xs" aria-label={count+" comments"}><MessageSquare className="size-3"/>{count}</span>}
        {it.kind !== "image" && <span className="flex-none text-faint">{kindName(it.kind)}</span>}
      </div>}
    </div>
    {/* Beside the tile, not inside it: a click in the card is not a click on the tile. */}
    {commenting && (
      <TileComment id={it.id} title={it.caption || it.title || "this"} anchor={bubble} onClose={() => setCommenting(false)} />
    )}
  </>);
}

const same = (a: TileProps, b: TileProps) =>
  a.item === b.item && a.tileKey === b.tileKey && a.selected === b.selected && a.focused === b.focused && a.selecting === b.selecting
  && a.captionBoard === b.captionBoard && a.eager === b.eager && a.draggable === b.draggable && a.dragOver === b.dragOver && a.bare === b.bare && a.full === b.full
  && a.box.x === b.box.x && a.box.y === b.box.y && a.box.w === b.box.w && a.box.h === b.box.h;

/** Re-renders only when its own item, place or marks change: never reloads its picture. */
export const Tile = memo(TileImpl, same);
