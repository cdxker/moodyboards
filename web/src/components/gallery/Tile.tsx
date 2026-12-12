// The one tile, used by every gallery: a select circle, a comment button, a heart, and the title on hover (a caption field on boards).
// Its box comes from lib/layout.ts, so it is placed at its final size before its picture loads. The picture
// fades in over a blurred 16px preview; a picture seen once shows at once on any redraw.
import { memo, useRef, useState } from "react";
import { useComments } from "../Comments";
import { Check, Heart, MessageSquare, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { fileUrl, thumbUrl } from "@/lib/api";
import { kindName } from "@/lib/format";
import type { Box } from "@/lib/layout";
import type { Item } from "@/lib/types";
import { learnRatio, openDetail, seenPics, setCaption, toggleLike, toggleSel, useMoody, useRating } from "@/lib/store";
import { SoundArt } from "@/components/media";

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
}

/** A small round chip on top of a picture. Every control on a picture is this one size. */
const chip = "absolute top-2.5 grid size-8 place-items-center rounded-full bg-media-chip text-on-media backdrop-blur-sm transition-[opacity,background-color] hover:bg-media-chip-hover";

function TileImpl(p: TileProps) {
  const { item: it, tileKey, box } = p;
  const { flag, failed } = useRating(it);
  const board = useMoody(s=>s.route.name==="board"?s.board:null);
  const count = useComments(s=>board===s.board?s.notes.filter(n=>n.ids.includes(it.id)).length:0);
  const [loaded, setLoaded] = useState(() => seenPics.has(it.id));
  const [settled, setSettled] = useState(() => seenPics.has(it.id)); // blur layer gone
  const [broken, setBroken] = useState(false);
  const [cap, setCap] = useState(it.caption || "");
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
    if (p.selecting) return toggleSel(tileKey, e.shiftKey);
    useMoody.setState({ focus: tileKey });
    videoRef.current?.pause();
    openDetail(it.id, tileKey);
  };

  const hasPreview = !!it.lqip && !settled;
  let media: React.ReactNode;
  if (it.kind === "video") {
    media = <>
      <video ref={videoRef} src={fileUrl(it.id)} poster={thumbUrl(it.id)} muted loop playsInline preload="none"
        className="relative block size-full object-cover"
        onTimeUpdate={({ currentTarget: v }) => {
          if (previewBar.current && v.duration) previewBar.current.style.transform = `scaleX(${v.currentTime / v.duration})`;
        }} />
      <span className="pointer-events-none absolute bottom-2 left-2 grid size-8 place-items-center rounded-full bg-media-chip text-on-media group-hover/tile:opacity-0">
        <Play className="size-3 fill-current" />
      </span>
      <span className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-0.5 bg-background opacity-0 group-hover/tile:opacity-100">
        <span ref={previewBar} className="block size-full origin-left [transform:scaleX(0)] bg-foreground" />
      </span>
    </>;
  } else if (it.kind === "poem") {
    media = (
      <div className="relative h-full overflow-hidden bg-paper px-6 pt-[60px] pb-6 font-serif text-lg leading-[1.55] whitespace-pre-wrap text-ink after:absolute after:inset-x-0 after:bottom-0 after:h-18 after:bg-linear-to-b after:from-transparent after:to-paper">
        {it.title && <b className="mb-3 block font-sans text-sm font-semibold text-ink/60">{it.title.slice(0, 60)}</b>}
        {(it.body || "").slice(0, 700)}
      </div>
    );
  } else if (it.kind === "email") {
    media = (
      <div className="relative h-full overflow-hidden bg-surface px-5 pt-[60px] pb-5 text-sm leading-normal whitespace-pre-line [overflow-wrap:anywhere] after:absolute after:inset-x-0 after:bottom-0 after:h-14 after:bg-linear-to-b after:from-transparent after:to-surface">
        <b className="mb-2 block text-md font-semibold">{(it.title || "Email").slice(0, 90)}</b>
        {(it.body || "").slice(0, 360)}
      </div>
    );
  } else if ((it.kind === "audio" && !it.thumb_url) || broken) {
    media = <SoundArt iconClassName="size-12 max-h-12 max-w-12" />;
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
  }

  const commitCaption = () => {
    if (p.captionBoard && cap !== (it.caption || "")) setCaption(it.id, p.captionBoard, cap);
  };

  return (
    <div
      data-key={tileKey}
      data-id={it.id}
      draggable={p.draggable || undefined}
      onClick={onClick}
      onMouseEnter={() => videoRef.current?.play().catch(() => {})}
      onMouseLeave={() => videoRef.current?.pause()}
      onDragStart={p.draggable ? () => p.onDragStart?.(it.id) : undefined}
      onDragOver={p.onDragOverTile ? (e) => { e.preventDefault(); p.onDragOverTile!(tileKey); } : undefined}
      onDrop={p.onDropTile ? (e) => { e.preventDefault(); p.onDropTile!(it.id); } : undefined}
      onDragEnd={p.onDragEnd}
      style={{
        width: box.w,
        height: box.h,
        transform: `translate(${box.x}px,${box.y}px)`,
        backgroundImage: hasPreview ? `url(${it.lqip})` : undefined,
      }}
      className={cn(
        "group/tile absolute top-0 left-0 overflow-hidden bg-surface bg-cover bg-center bg-no-repeat",
        p.selecting ? "cursor-pointer" : p.draggable ? "cursor-grab" : "cursor-zoom-in",
        hasPreview && "blur-preview",
        p.focused && "outline-2 -outline-offset-2 outline-foreground",
        p.selected && "outline-3 -outline-offset-3 outline-brand",
        p.dragOver && "outline-2 -outline-offset-2 outline-dashed outline-brand",
      )}
    >
      {media}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); toggleSel(tileKey, e.shiftKey); }}
        title="Select (X)"
        aria-label="Select"
        aria-pressed={p.selected}
        className={cn(chip, "left-2.5", p.selected ? "bg-brand opacity-100 hover:bg-brand" : "opacity-0 group-hover/tile:opacity-100", p.selecting && "opacity-100", p.focused && "opacity-100")}
      >
        {p.selected ? <Check className="size-[18px] [stroke-width:2.25]" /> : <span className="size-[18px] rounded-full border-2 border-on-media" />}
      </button>
      {board && it.kind === "image" && (
        <button
          type="button"
          title="Add a comment"
          aria-label="Add a comment"
          aria-haspopup="dialog"
          className={cn(chip, "right-12.5 z-10 opacity-0 group-hover/tile:opacity-100 focus-visible:opacity-100", p.focused && "opacity-100")}
          onClick={(e) => {
            e.stopPropagation();
            void openDetail(it.id, tileKey, undefined, true);
          }}
        >
          <MessageSquare className="size-[18px]" />
        </button>
      )}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); toggleLike(it.id); }}
        title={failed ? "Couldn’t save. Click to try again" : flag === 1 ? "Unlike" : "Like (L)"}
        aria-label="Like"
        aria-description={failed ? "Couldn’t save. Try again." : undefined}
        aria-pressed={flag === 1}
        className={cn(chip, "like-button right-2.5 z-10 opacity-0 group-hover/tile:opacity-100 focus-visible:opacity-100", (p.focused || flag === 1 || failed) && "opacity-100")}
      >
        <Heart className="size-[18px]" />
        {failed && <span className="like-error" aria-hidden>!</span>}
      </button>
      <div className={cn(
        "absolute inset-x-0 bottom-0 flex items-baseline gap-2 bg-linear-to-t from-black/60 to-transparent px-3 pt-8 pb-3 text-sm font-medium text-on-media opacity-0 transition-opacity group-hover/tile:opacity-100",
        p.focused && "opacity-100",
      )}>
        {p.captionBoard ? (
          <input
            value={cap}
            onChange={(e) => setCap(e.target.value)}
            onBlur={commitCaption}
            onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
            placeholder={it.title || "Untitled"}
            className="min-w-0 flex-1 border-0 bg-transparent text-sm font-medium text-on-media outline-none placeholder:text-on-media/70"
          />
        ) : (
          <span className="min-w-0 flex-1 truncate">{it.title || "Untitled"}</span>
        )}
        {count>0 && <span className="flex items-center gap-1 text-xs" aria-label={count+" comments"}><MessageSquare className="size-3"/>{count}</span>}
        {it.kind !== "image" && <em className="flex-none text-xs not-italic opacity-75">{kindName(it.kind)}</em>}
      </div>
    </div>
  );
}

const same = (a: TileProps, b: TileProps) =>
  a.item === b.item && a.tileKey === b.tileKey && a.selected === b.selected && a.focused === b.focused && a.selecting === b.selecting
  && a.captionBoard === b.captionBoard && a.eager === b.eager && a.draggable === b.draggable && a.dragOver === b.dragOver
  && a.box.x === b.box.x && a.box.y === b.box.y && a.box.w === b.box.w && a.box.h === b.box.h;

/** Re-renders only when its own item, place or marks change: never reloads its picture. */
export const Tile = memo(TileImpl, same);
