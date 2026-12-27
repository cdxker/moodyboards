// One item, large: the picture, video, poem, email or song on plain paper, with its comments underneath;
// details and saving on the right; a filmstrip of its neighbours to step through. Scrolling, arrows and J/K step; Esc or G go back.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ArrowUpRight, ChevronDown, Download, ExternalLink, Heart, ThumbsDown, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Comments, loadItemNotes, useComments, withPending, type Note } from "./Comments";
import { Badge } from "@/components/ui/badge";
import { VideoPlayer } from "./VideoPlayer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { api, fileUrl, thumbUrl } from "@/lib/api";
import { ago, kindName } from "@/lib/format";
import { itemHref } from "@/lib/routes";
import type { ItemDetail } from "@/lib/types";
import { wheelSteps } from "@/lib/wheel-steps";
import { hint } from "@/lib/shortcuts";
import {
  currentBoard, addTag, boardName, closeDetail, goProject, isStoryboard, keyOf, loadBoards, openDetail, openPicker, positionKey, quickSave, refreshDetail, removeTag, setFlag, stepDetail, useMoody, useRating, visibleItems,
} from "@/lib/store";
import { PanelBar } from "./storyboard/Storyboard";
import { ZoomImage } from "./ZoomImage";
import { MiniThumb, SoundArt } from "@/components/media";

type MediaRef = RefObject<HTMLAudioElement & HTMLVideoElement | null>;
const NO_NOTES: Note[] = [];

/** Whether anything from the pointer up to the viewer can still scroll this way: long poems, comments, an email. */
function scrollsInside(from: Element, viewer: Element, down: boolean) {
  for (let el: Element | null = from; el; el = el === viewer ? null : el.parentElement) {
    const box: Element | null | undefined = el instanceof HTMLIFrameElement ? el.contentDocument?.scrollingElement : el;
    if (!box || (box === el && !/auto|scroll/.test(getComputedStyle(el).overflowY))) continue;
    if (box.scrollHeight - box.clientHeight < 24) continue; // a stray margin is nothing to read
    if (down ? box.scrollTop + box.clientHeight < box.scrollHeight - 1 : box.scrollTop > 0) return true;
  }
  return false;
}

/** Scroll down for the next item and up for the previous one, once whatever is under the pointer has reached its end. */
function useWheelSteps(viewer: RefObject<HTMLDivElement | null>, open: boolean) {
  useEffect(() => {
    const el = viewer.current;
    if (!open || !el) return;
    const step = wheelSteps();
    const onWheel = (e: WheelEvent) => {
      // Ctrl or Cmd zooms (so does a pinch), sideways is not a step, and the filmstrip scrolls by itself.
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || document.fullscreenElement) return;
      const target = e.target as Element;
      if (target.closest("[data-filmstrip]")) return;
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1);
      const d = step({ dy, at: performance.now(), inside: scrollsInside(target, el, dy > 0) });
      if (d) stepDetail(d);
    };
    el.addEventListener("wheel", onWheel, { passive: true });
    return () => el.removeEventListener("wheel", onWheel);
  }, [viewer, open]);
}

function Stage({ it, media, position, marks, draftAt, lower }: {
  it: ItemDetail; media: MediaRef; position?: string; marks?: Note[]; draftAt?: number; /** leave room under it for a storyboard's timeline */ lower?: boolean;
}) {
  // A published draft shares its playhead with the player underneath the viewer.
  useLayoutEffect(() => {
    const el = media.current;
    if (!position || !el) return;
    const at = Number(sessionStorage.getItem(position));
    if (at > 0) el.currentTime = at;
    return () => {
      if (el.readyState || el.seeking) sessionStorage.setItem(position, String(el.currentTime));
    };
  }, [media, position, it.id]);
  const frame = useRef<HTMLIFrameElement>(null);
  // Keys pressed and scrolling inside the email frame still close and step the detail view.
  const onFrameLoad = () => {
    try {
      frame.current?.contentWindow?.addEventListener("keydown", (ev) => {
        if (["Escape", "ArrowLeft", "ArrowRight"].includes(ev.key)) document.dispatchEvent(new KeyboardEvent("keydown", { key: ev.key }));
      });
      frame.current?.contentWindow?.addEventListener("wheel", ({ deltaX, deltaY, deltaMode, ctrlKey, metaKey }) => {
        frame.current?.dispatchEvent(new WheelEvent("wheel", { deltaX, deltaY, deltaMode, ctrlKey, metaKey, bubbles: true }));
      }, { passive: true });
    } catch { /* cross-origin */ }
  };
  // Sizes here are in cqh, the height of this frame, so the work fits whether or not comments sit under it.
  const lifted = "relative max-h-[100cqh] max-w-full";
  let stage: React.ReactNode;
  if (it.kind === "video") stage = <VideoPlayer key={it.id} id={it.id} media={media} detail autoPlay={!position} marks={marks} draftAt={draftAt} />;
  else if (it.kind === "image") stage = <ZoomImage key={it.id} src={fileUrl(it.id)} alt={it.title || "Image"} />;
  else if (it.kind === "poem") stage = <div className={cn(lifted, "w-[min(720px,100%)] overflow-y-auto border bg-background px-14 py-12 font-serif text-[18px] leading-[1.65] whitespace-pre-wrap text-foreground")}>{it.body}</div>;
  else if (it.kind === "email") stage = <iframe ref={frame} onLoad={onFrameLoad} src={`/email/${it.id}`} title={it.title || "Email"} className={cn(lifted, "h-[100cqh] w-[min(760px,100%)] border bg-white")} />;
  else if (it.kind === "song") stage = (
    <div className="relative flex flex-col items-center gap-5">
      <img src={thumbUrl(it.id)} alt="" className="w-[min(440px,60cqh)]" />
      {it.audio ? <audio ref={media} src={`/audio/${it.id}`} controls preload="none" className="w-[min(440px,60cqh)]" />
        : it.url && <Button asChild variant="default"><a href={it.url} target="_blank" rel="noopener">Listen on Suno</a></Button>}
    </div>
  );
  else stage = (
    <div className="flex min-w-0 flex-col items-center gap-5">
      <div className="size-[min(320px,50cqh,60vw)]"><SoundArt /></div>
      <audio ref={media} className="max-w-full" src={fileUrl(it.id)} controls preload={position ? "metadata" : "none"} />
    </div>
  );
  // The frame leaves room for the comment line and the newest comments underneath, and the work sits at the foot
  // of the frame so the line is right under it. The rest scrolls into view.
  return (
    <div className={cn("relative grid min-h-0 min-w-0 grid-cols-1 place-items-center items-end overflow-hidden p-8 pb-3 [container-type:size] max-md:h-[55vh] max-md:flex-none md:flex-none",
      lower ? "md:h-[max(320px,calc(100svh-262px))]" : "md:h-[max(320px,calc(100svh-132px))]")}>
      {stage}
    </div>
  );
}

function SaveBar({ it }: { it: ItemDetail }) {
  const target = useMoody((s) => s.target);
  useMoody((s) => s.boards); // re-render when board names change
  const tb = target && boardName(target) ? target : null;
  const saved = !!tb && it.boards.some((b) => b.id === tb);
  return (
    <div className="flex min-w-0 items-center gap-1">
      <Button variant="ghost" className="max-w-[150px] shrink gap-0.5 px-2" {...hint("Choose a board", "pick")} onClick={(e) => openPicker(e.currentTarget.getBoundingClientRect(), [it.id])}>
        <span className="truncate">{tb ? boardName(tb) : "Board"}</span><ChevronDown />
      </Button>
      <Button variant={saved ? "secondary" : "default"} aria-pressed={saved} {...hint(saved ? `Remove from ${boardName(tb)}` : tb ? `Save to ${boardName(tb)}` : "Save to a board", "save")} onClick={() => quickSave([it.id])}>
        {saved ? "Saved" : "Save"}
      </Button>
    </div>
  );
}

function Panel({ it, title }: { it: ItemDetail; title: string }) {
  const { flag, failed, dislikeFailed } = useRating(it);
  const [tag, setTag] = useState("");
  const style = it.kind === "song" && typeof it.meta?.style === "string" ? it.meta.style.split(/,\s*/).filter(Boolean).slice(0, 10) : [];
  const icon = "text-muted-foreground";
  return (
    <aside className="flex flex-col gap-1 border-l p-5 max-md:border-l-0 md:overflow-y-auto">
      <div className="mb-4 flex items-center gap-2">
        <Button size="icon" aria-pressed={flag === 1} aria-label="Like"
          {...(failed ? hint("Couldn’t save. Click to try again") : flag === 1 ? hint("Unlike", "unrate") : hint("Like", "like"))}
          aria-description={failed ? "Couldn’t save. Try again." : undefined}
          onClick={() => setFlag(it.id, 1)} className="like-button relative">
          <Heart />
          {failed && <span className="like-error" aria-hidden>!</span>}
        </Button>
        <Button size="icon" aria-pressed={flag === -1} aria-label="Dislike" {...(dislikeFailed ? hint("Couldn’t save. Click to try again") : flag === -1 ? hint("Remove dislike", "unrate") : hint("Dislike", "dislike"))} onClick={() => setFlag(it.id, -1)}
          className="relative aria-pressed:text-ink aria-pressed:[&_svg]:fill-current"><ThumbsDown />{dislikeFailed && <span className="like-error" aria-hidden>!</span>}</Button>
        <span className="flex-1" />
        <SaveBar it={it} />
      </div>
      <div className="flex items-center gap-2">
        <b className="font-medium text-ink">{kindName(it.kind)}</b>
        <span className="text-sm text-muted-foreground">{ago(it.created_at)}</span>
        <span className="ml-auto flex gap-0.5">
          {it.url && <Button asChild variant="ghost" size="icon-sm" className={icon}><a href={it.url} target="_blank" rel="noopener" {...hint(it.url.includes("suno") ? "Open on Suno" : it.url.includes("poetry") ? "Open in Poetry Studio" : "Open link")}><ExternalLink /></a></Button>}
          {it.path && <Button asChild variant="ghost" size="icon-sm" className={icon}><a href={fileUrl(it.id)} download {...hint("Download file")}><Download /></a></Button>}
        </span>
      </div>
      <h2 className="mt-3 mb-1 text-xl font-medium tracking-tight text-ink [overflow-wrap:anywhere]">{title}</h2>
      <div className="text-sm text-muted-foreground">
        {it.project && <><a href="#" onClick={(e) => { e.preventDefault(); goProject(it.project!); }} className="hover:text-ink hover:underline">{it.project}</a> · </>}
        {new Date(it.created_at).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}
        {it.thread && <> · <a href={it.thread} title="Thread that made it" className="whitespace-nowrap hover:text-ink hover:underline">Thread&nbsp;<ArrowUpRight aria-hidden className="inline size-[1em]" /></a></>}
      </div>
      {it.kind === "song" && it.body && <div className="mt-3 max-h-[34vh] overflow-y-auto pr-1 leading-[1.55] whitespace-pre-wrap">{it.body}</div>}
      {(style.length > 0 || it.tags.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-1">
          {style.map((s) => <Badge key={s} variant="muted" className="max-w-full truncate">{s}</Badge>)}
          {it.tags.map((t) => (
            <Badge key={t} variant="soft">
              #{t}<button type="button" aria-label="Remove tag" onClick={() => removeTag(it.id, t)} className="opacity-70 hover:opacity-100">×</button>
            </Badge>
          ))}
        </div>
      )}
      <div className="mt-auto flex flex-col gap-2 pt-5">
        <h4 className="m-0 text-sm font-medium text-ink">Saved to</h4>
        <div className="flex flex-wrap gap-1">
          {it.boards.length ? it.boards.map((b) => (
            <Badge key={b.id} variant="muted">
              <a href={`#board/${b.id}`} className="hover:text-foreground">{b.name}</a>
              <button type="button" title={`Remove from ${b.name}`} aria-label="Remove from board" className="opacity-70 hover:opacity-100"
                onClick={async () => { await api(`/boards/${b.id}/items`, { method: "DELETE", body: { ids: [it.id] } }); loadBoards(); refreshDetail(); }}>×</button>
            </Badge>
          )) : <span className="text-muted-foreground">No board yet</span>}
        </div>
        <h4 className="m-0 text-sm font-medium text-ink">Tags</h4>
        <Input
          id="tagIn"
          value={tag}
          onChange={(e) => setTag(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && tag.trim()) { addTag(it.id, tag.trim()); setTag(""); } }}
          placeholder="Add a tag and press Enter"
          className="h-8 text-sm"
        />
        {it.path && <div className="mt-2 font-mono text-[11px] text-faint [overflow-wrap:anywhere]">{it.path}</div>}
      </div>
    </aside>
  );
}

function Filmstrip() {
  const page = useMoody((s) => s.route);
  const items = useMoody(useShallow(visibleItems));
  const key = useMoody((s) => s.detail?.key);
  const ref = useRef<HTMLDivElement>(null);
  const idx = items.findIndex((x) => keyOf(x) === key);
  const near = items.slice(Math.max(0, idx - 12), idx + 13);
  useEffect(() => { ref.current?.querySelector("[data-on=true]")?.scrollIntoView({ block: "center" }); }, [key]);
  return (
    <div ref={ref} data-filmstrip className="flex flex-col items-center gap-2 overflow-y-auto border-l px-2 py-3 [scrollbar-width:none] max-md:hidden">
      {near.map((n) => {
        const on = keyOf(n) === key;
        return (
          <a key={keyOf(n)} href={itemHref(page, n.id, keyOf(n))} data-on={on}
            aria-label={n.title || "Open item"} aria-current={on ? "true" : undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              if (!on) openDetail(n.id, keyOf(n));
            }}
            className={cn("size-16 flex-none overflow-hidden bg-surface opacity-55 transition-opacity hover:opacity-100", on && "opacity-100 outline-1 outline-offset-2 outline-ink")}>
            <MiniThumb item={n} chars={90} textClassName="p-1 text-[6px]" />
          </a>
        );
      })}
    </div>
  );
}

export function DetailView() {
  const detail = useMoody((s) => s.detail);
  const it = useMoody((s) => s.detailItem);
  const media = useRef<HTMLAudioElement & HTMLVideoElement>(null);
  const board = useMoody(currentBoard);
  const viewer = useRef<HTMLDivElement>(null);
  // Keep Space and Enter on the viewer instead of activating the link underneath it.
  useLayoutEffect(() => {
    viewer.current?.focus({ preventScroll: true });
  }, [detail?.key]);
  useWheelSteps(viewer, !!detail);
  const [pin, setPin] = useState<number>(); // where the comment being written sits on the video's timeline
  // A draft's comments belong to its board. Anything else carries its own, wherever it is opened from.
  const version = detail?.version, asset = detail && version == null ? detail.id : null;
  const notes = useComments((s) =>
    version != null ? (s.board === board ? s.notes : NO_NOTES) : s.item === asset ? s.itemNotes : NO_NOTES);
  useEffect(() => {
    if (asset) void loadItemNotes(asset);
  }, [asset]);
  const pending = useComments((s) => s.pending);
  const name = useMoody((s) => s.boards.find((b) => b.id === board)?.name ?? s.boardData?.name);
  const storyboard = useMoody((s) => isStoryboard(s) && s.detail?.version == null);
  if (!detail) return null;
  const draft = detail.version != null;
  const title = draft ? name || "Board" : it?.title || "Untitled";
  const position = board && detail.version != null ? positionKey(board, detail.version) : undefined;
  return (
    <div ref={viewer} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
      className={cn("fixed inset-0 z-40 grid bg-background outline-none max-md:grid-cols-1 max-md:grid-rows-[auto_auto] max-md:overflow-y-auto",
        draft ? "md:grid-cols-[minmax(0,1fr)_340px]" : "md:grid-cols-[minmax(0,1fr)_340px_80px]")}>
      <div className="flex min-w-0 flex-col md:min-h-0 md:overflow-y-auto">
        {it ? <Stage it={it} media={media} position={position} lower={storyboard}
          marks={withPending(pending, notes.filter((n) => n.version === version), it.id, version)} draftAt={pin} /> : <div />}
        {it && (
          // The comment line and the comments, under the work they are about. A video's line up with its timeline.
          <div className={cn("px-8 pb-8", it.kind !== "video" && "mx-auto w-full max-w-3xl")}>
            {storyboard && <PanelBar />}
            <Comments key={version ?? it.id} title={title} item={it.id} board={board ?? undefined} version={version}
              linked={draft} onAt={setPin}
              ids={draft ? undefined : [it.id]} player={() => media.current} />
          </div>
        )}
      </div>
      <Button size="icon" {...hint("Close", "close")} aria-label="Close" onClick={closeDetail}
        className={cn("absolute top-4 right-4 z-10 bg-background", draft ? "md:right-[356px]" : "md:right-[436px]")}><X /></Button>
      {it ? <Panel it={it} title={title} /> : <aside className="border-l" />}
      {!draft && <Filmstrip />}
    </div>
  );
}
