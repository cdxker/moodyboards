// One item, large: the picture, video, poem, email or song on a blurred stage; details and saving on the
// right; a filmstrip of its neighbours to step through. Arrows, J/K step; Esc or G go back.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ChevronDown, Download, ExternalLink, Heart, MessageSquare, ThumbsDown, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Comments } from "./Comments";
import { Badge } from "@/components/ui/badge";
import { VideoPlayer } from "./VideoPlayer";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { api, fileUrl, thumbUrl } from "@/lib/api";
import { ago, isBareAudio, isTexty, kindName } from "@/lib/format";
import type { ItemDetail } from "@/lib/types";
import {
  addTag, boardName, closeDetail, goProject, keyOf, loadBoards, openDetail, openPicker, positionKey, quickSave, refreshDetail, removeTag, saveNote, setFlag, useMoody, useRating, visibleItems,
} from "@/lib/store";
import { ZoomImage } from "./ZoomImage";
import { MiniThumb, SoundArt } from "@/components/media";

type MediaRef = RefObject<HTMLAudioElement & HTMLVideoElement | null>;

function Stage({ it, media, position, onComment }: { it: ItemDetail; media: MediaRef; position?: string; onComment?: (at: number) => void }) {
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
  // Keys pressed inside the email frame still close and step the detail view.
  const onFrameLoad = () => {
    try {
      frame.current?.contentWindow?.addEventListener("keydown", (ev) => {
        if (["Escape", "ArrowLeft", "ArrowRight"].includes(ev.key)) document.dispatchEvent(new KeyboardEvent("keydown", { key: ev.key }));
      });
    } catch { /* cross-origin */ }
  };
  const lifted = "relative max-h-[calc(100vh-64px)] max-w-full rounded-md shadow-lift max-md:max-h-[calc(55vh-64px)]";
  let stage: React.ReactNode;
  if (it.kind === "video") stage = <VideoPlayer key={it.id} id={it.id} media={media} detail autoPlay={!position} onComment={onComment} />;
  else if (it.kind === "image") stage = <ZoomImage key={it.id} src={fileUrl(it.id)} alt={it.title || "Image"} />;
  else if (it.kind === "poem") stage = <div className={cn(lifted, "w-[min(720px,100%)] overflow-y-auto bg-paper px-14 py-12 font-serif text-[18px] leading-[1.65] whitespace-pre-wrap text-ink")}>{it.body}</div>;
  else if (it.kind === "email") stage = <iframe ref={frame} onLoad={onFrameLoad} src={`/email/${it.id}`} title={it.title || "Email"} className={cn(lifted, "h-[calc(100vh-64px)] w-[min(760px,100%)] border-0 bg-white")} />;
  else if (it.kind === "song") stage = (
    <div className="relative flex flex-col items-center gap-5">
      <img src={thumbUrl(it.id)} alt="" className="w-[min(440px,60vh)] rounded-md shadow-lift" />
      {it.audio ? <audio ref={media} src={`/audio/${it.id}`} controls preload="none" className="w-[min(440px,60vh)]" />
        : it.url && <Button asChild><a href={it.url} target="_blank" rel="noopener">Listen on Suno</a></Button>}
    </div>
  );
  else stage = (
    <div className={cn(lifted, "flex flex-col items-center gap-5 overflow-hidden p-15")}>
      <div className="absolute inset-0"><SoundArt iconClassName="hidden" /></div>
      <SoundArt className="relative size-20 bg-none" iconClassName="size-20 max-h-20 max-w-20 [stroke-width:1]" />
      <audio ref={media} src={fileUrl(it.id)} controls preload={position ? "metadata" : "none"} className="relative max-w-full" />
    </div>
  );
  const blur = !isTexty(it) && !isBareAudio(it);
  return (
    <div className="relative grid min-w-0 min-h-0 grid-cols-1 place-items-center overflow-hidden p-8">
      {blur && <div className="absolute -inset-10 scale-110 bg-cover bg-center opacity-35 blur-[60px] saturate-[1.2]" style={{ backgroundImage: `url('${thumbUrl(it.id)}')` }} />}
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
      <Button variant="ghost" className="max-w-[150px] shrink gap-0.5 pr-2 pl-3" title="Choose a board" onClick={(e) => openPicker(e.currentTarget.getBoundingClientRect(), [it.id])}>
        <span className="truncate">{tb ? boardName(tb) : "Board"}</span><ChevronDown />
      </Button>
      <Button variant={saved ? "secondary" : "default"} aria-pressed={saved} title={saved ? "Saved. Click to remove" : "Save (B)"} onClick={() => quickSave([it.id])}>
        {saved ? "Saved" : "Save"}
      </Button>
    </div>
  );
}

function Panel({ it, media, version, title, focusAt }: { it: ItemDetail; media: MediaRef; version?: number; title: string; focusAt?: { at: number } }) {
  const board = useMoody(s=>s.route.name === "board" ? s.board : null);
  const { flag, failed, dislikeFailed } = useRating(it);
  const focusComment = useMoody(s => s.detail?.focusComment);
  const [note, setNote] = useState(it.note || "");
  const [tag, setTag] = useState("");
  useEffect(() => setNote(it.note || ""), [it.id, it.note]);
  const style = it.kind === "song" && typeof it.meta?.style === "string" ? it.meta.style.split(/,\s*/).filter(Boolean).slice(0, 10) : [];
  const icon = "size-8 text-muted-foreground hover:text-foreground";
  return (
    <aside className="flex flex-col gap-1 overflow-y-auto border-l p-5 max-md:border-l-0">
      <div className="mb-4 flex items-center gap-2">
        <Button size="icon" aria-pressed={flag === 1} aria-label="Like"
          title={failed ? "Couldn’t save. Click to try again" : flag === 1 ? "Unlike" : "Like (L)"}
          aria-description={failed ? "Couldn’t save. Try again." : undefined}
          onClick={() => setFlag(it.id, 1)} className="like-button relative bg-surface hover:bg-surface-2 aria-pressed:bg-surface">
          <Heart />
          {failed && <span className="like-error" aria-hidden>!</span>}
        </Button>
        <Button size="icon" aria-pressed={flag === -1} title={dislikeFailed ? "Couldn’t save. Click to try again" : "Dislike (D)"} onClick={() => setFlag(it.id, -1)}
          className="relative bg-surface hover:bg-surface-2 aria-pressed:bg-surface aria-pressed:text-brand"><ThumbsDown />{dislikeFailed && <span className="like-error" aria-hidden>!</span>}</Button>
        <span className="flex-1" />
        <SaveBar it={it} />
      </div>
      <div className="flex items-center gap-2">
        <b className="font-semibold">{kindName(it.kind)}</b>
        <span className="text-sm text-muted-foreground">{ago(it.created_at)}</span>
        <span className="ml-auto flex gap-0.5">
          {it.url && <Button asChild variant="ghost" size="icon-sm" className={icon}><a href={it.url} target="_blank" rel="noopener" title={it.url.includes("suno") ? "Open on Suno" : it.url.includes("poetry") ? "Open in Poetry Studio" : "Open link"}><ExternalLink /></a></Button>}
          {it.thread && <Button asChild variant="ghost" size="icon-sm" className={icon}><a href={it.thread} title="Thread that made it"><MessageSquare /></a></Button>}
          {it.path && <Button asChild variant="ghost" size="icon-sm" className={icon}><a href={fileUrl(it.id)} download title="Download file"><Download /></a></Button>}
        </span>
      </div>
      <h2 className="mt-3 mb-1 text-xl font-medium tracking-tight [overflow-wrap:anywhere]">{title}</h2>
      <div className="text-sm text-muted-foreground">
        {it.project && <><a href="#" onClick={(e) => { e.preventDefault(); goProject(it.project!); }} className="hover:text-brand-text">{it.project}</a> · </>}
        {new Date(it.created_at).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}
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
      {board && (
        <Comments key={version ?? it.id} board={board} version={version} autoFocus={focusComment} focusAt={focusAt}
          ids={version == null ? [it.id] : undefined} player={() => media.current} />
      )}
      <label htmlFor="noteIn" className="mt-3 text-sm text-muted-foreground">Library note</label>
      <Textarea
        id="noteIn"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => { if (note !== (it.note || "")) saveNote(it.id, note); }}
        placeholder="Note to future you: why this one matters"
        className="mt-3 min-h-18 rounded-sm border-transparent bg-surface focus-visible:bg-background"
      />
      <div className="mt-auto flex flex-col gap-2 pt-5">
        <h4 className="m-0 font-semibold">Saved to</h4>
        <div className="flex flex-wrap gap-1">
          {it.boards.length ? it.boards.map((b) => (
            <Badge key={b.id} variant="muted">
              <a href={`#board/${b.id}`} className="hover:text-foreground">{b.name}</a>
              <button type="button" title={`Remove from ${b.name}`} aria-label="Remove from board" className="opacity-70 hover:opacity-100"
                onClick={async () => { await api(`/boards/${b.id}/items`, { method: "DELETE", body: { ids: [it.id] } }); loadBoards(); refreshDetail(); }}>×</button>
            </Badge>
          )) : <span className="text-muted-foreground">No board yet</span>}
        </div>
        <h4 className="m-0 font-semibold">Tags</h4>
        <Input
          id="tagIn"
          value={tag}
          onChange={(e) => setTag(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && tag.trim()) { addTag(it.id, tag.trim()); setTag(""); } }}
          placeholder="Add a tag and press Enter"
          className="h-8 rounded-full border-transparent bg-surface text-sm focus-visible:bg-background"
        />
        {it.path && <div className="mt-2 text-xs text-faint [overflow-wrap:anywhere]">{it.path}</div>}
      </div>
    </aside>
  );
}

function Filmstrip() {
  const items = useMoody(useShallow(visibleItems));
  const key = useMoody((s) => s.detail?.key);
  const ref = useRef<HTMLDivElement>(null);
  const idx = items.findIndex((x) => keyOf(x) === key);
  const near = items.slice(Math.max(0, idx - 12), idx + 13);
  useEffect(() => { ref.current?.querySelector("[data-on=true]")?.scrollIntoView({ block: "center" }); }, [key]);
  return (
    <div ref={ref} className="flex flex-col items-center gap-1 overflow-y-auto border-l px-2 py-3 [scrollbar-width:none] max-md:hidden">
      {near.map((n) => {
        const on = keyOf(n) === key;
        return (
          <button key={keyOf(n)} type="button" data-on={on} onClick={() => openDetail(n.id, keyOf(n))}
            className={cn("size-16 flex-none overflow-hidden rounded-sm bg-surface opacity-55 transition-opacity hover:opacity-100", on && "opacity-100 ring-2 ring-brand")}>
            <MiniThumb item={n} chars={90} textClassName="p-1 text-[6px]" />
          </button>
        );
      })}
    </div>
  );
}

export function DetailView() {
  const detail = useMoody((s) => s.detail);
  const it = useMoody((s) => s.detailItem);
  const media = useRef<HTMLAudioElement & HTMLVideoElement>(null);
  const board = useMoody((s) => s.route.name === "board" ? s.board : null);
  const [comment, setComment] = useState<{ target: typeof detail; at: number }>();
  const name = useMoody((s) => s.boards.find((b) => b.id === s.board)?.name ?? s.boardData?.name);
  if (!detail) return null;
  const draft = detail.version != null;
  const title = draft ? name || "Board" : it?.title || "Untitled";
  const position = board && detail.version != null ? positionKey(board, detail.version) : undefined;
  return (
    <div role="dialog" aria-modal="true" aria-label={title}
      className={cn("fixed inset-0 z-40 grid bg-background max-md:grid-cols-1 max-md:grid-rows-[55vh_auto] max-md:overflow-y-auto",
        draft ? "md:grid-cols-[minmax(0,1fr)_340px]" : "md:grid-cols-[minmax(0,1fr)_340px_80px]")}>
      {it ? <Stage it={it} media={media} position={position}
        onComment={board ? (at) => setComment({ target: detail, at }) : undefined} /> : <div />}
      <Button size="icon" title="Close (Esc)" aria-label="Close" onClick={closeDetail}
        className={cn("absolute top-4 right-4 z-10 bg-surface hover:bg-surface-2", draft ? "md:right-[356px]" : "md:right-[436px]")}><X /></Button>
      {it ? <Panel it={it} media={media} version={detail.version} title={title}
        focusAt={comment?.target === detail ? comment : undefined} /> : <aside className="border-l" />}
      {!draft && <Filmstrip />}
    </div>
  );
}
