// The Shorts feed: one clip at a time, scrolled like Reels until there are none left, and laid out like Reels on the web.
// The actions are a column of plain icons beside the clip, level with its foot; on a phone there is no beside, so they are
// a row under it. Previous and next stand at the edge of the page. Under the clip are its name and description.
// A comment is the gallery's card from the speech bubble (TileComment), or said into the microphone (VoiceCard), and what
// has been said shows only as marks on the timeline (Timeline).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChevronDown, ChevronUp, Ellipsis, Heart, MessageCircle, Mic, Play, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { loadItemNotes, useComments, type Note } from "@/components/Comments";
import { Timeline } from "@/components/Timeline";
import { paper } from "@/components/gallery/Tile";
import { TileComment } from "@/components/gallery/TileComment";
import { sendVoice, VoiceCard, type Recording } from "@/components/Voice";
import { useIsMobile } from "@/hooks/use-mobile";
import { SoundArt } from "@/components/media";
import { cn } from "@/lib/utils";
import { fileUrl } from "@/lib/api";
import { playbackClock } from "@/lib/format";
import { hint } from "@/lib/shortcuts";
import { loadQueue, sendReaction, shortsKeys, toggleAuto, useShorts, Viewing, type Exit, type Short } from "@/lib/shorts";
import { prefs } from "@/lib/store";

const NO_NOTES: Note[] = [];
const playable = (s: Short) => s.kind === "video" || s.kind === "audio";
/** How long a still or a poem stays up when the feed moves by itself. */
const readingTime = (s: Short) => (s.kind === "poem" ? Math.max(8, (s.body || "").split(/\s+/).length / 3) : 6) * 1000;

/** The clip's shape, from its thumbnail until the clip itself has loaded. */
const shape = (s: Short) => (s.kind === "poem" ? 4 / 5 : s.kind === "audio" ? 1 : s.w && s.h ? s.w / s.h : 9 / 16);

interface MediaProps {
  short: Short;
  active: boolean;
  muted: boolean;
  player: React.RefObject<HTMLMediaElement | null>;
  onShape: (ratio: number) => void;
  onBlocked: () => void;
  onPaused: (paused: boolean) => void;
  onEnded: () => void;
  onFailed: () => void;
}

function Media({ short, active, muted, player, onShape, onBlocked, onPaused, onEnded, onFailed }: MediaProps) {
  const own = useRef<HTMLMediaElement | null>(null);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(() => { if (own.current) own.current.muted = muted; }, [muted]);
  useLayoutEffect(() => {
    const el = own.current;
    if (!el || !active) return;
    player.current = el;
    el.currentTime = 0;
    const play = () => el.play().catch((e: DOMException) => {
      // The browser wants a tap before it will play sound: start silent, and the first tap turns it on.
      if (e.name !== "NotAllowedError" || el.muted) return;
      el.muted = true;
      onBlocked();
      void el.play().catch(() => {});
    });
    void play();
    // Playback stops with the page, and picks up again only if it was playing.
    let resume = false;
    const onVisible = () => {
      if (document.hidden) { resume = !el.paused; el.pause(); } else if (resume) void play();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      el.pause();
      if (player.current === el) player.current = null;
    };
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = () => { setFailed(true); if (active) onFailed(); };
  useEffect(() => { if (active && failed) onFailed(); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const events = {
    src: fileUrl(short.media), preload: "auto", onEnded, onError: fail,
    onPlay: () => active && onPaused(false), onPause: (e: React.SyntheticEvent<HTMLMediaElement>) => active && onPaused(!e.currentTarget.ended),
    ref: (el: HTMLMediaElement | null) => { own.current = el; if (el) el.muted = muted; },
  };
  if (failed) return <p className="grid size-full place-items-center bg-surface text-sm text-muted-foreground">This one won’t play.</p>;
  if (short.kind === "poem")
    return <div className="size-full overflow-y-auto bg-surface px-6 py-6 pr-14 font-serif text-lg leading-relaxed whitespace-pre-wrap text-ink">{short.body}</div>;
  if (short.kind === "image")
    return <img src={fileUrl(short.media)} alt={short.title} onError={fail} onLoad={(e) => onShape(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} className="size-full object-contain" />;
  if (short.kind === "audio") return <><SoundArt /><audio {...events} /></>;
  return <video {...events} playsInline onLoadedMetadata={(e) => e.currentTarget.videoWidth && onShape(e.currentTarget.videoWidth / e.currentTarget.videoHeight)} className="size-full object-contain" />;
}

/** The clip's place and its comments, then its name and what it is. */
function Foot({ short, player, marks, draftAt, show, open, onOpen, children }: {
  short: Short; player: React.RefObject<HTMLMediaElement | null>; marks: Note[]; draftAt?: number; show?: string;
  /** the whole description is showing */
  open: boolean; onOpen: (open: boolean) => void;
  /** the actions, where they go under the clip */
  children?: React.ReactNode;
}) {
  const [{ time, duration, playing }, setState] = useState({ time: 0, duration: 0, playing: true });
  const words = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => { const el = words.current; if (el && !open) setLong(el.scrollHeight > el.clientHeight + 1); }, [short.note, open]);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const el = player.current;
      if (el) {
        const next = { time: el.currentTime, duration: Number.isFinite(el.duration) ? el.duration : 0, playing: !el.paused || el.ended };
        setState((s) => (s.time === next.time && s.duration === next.duration && s.playing === next.playing ? s : next));
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [player]);
  return (
    <div>
      {playable(short) ? (
        <div className="short-timeline"><Timeline media={player} duration={duration} time={time} playing={playing} marks={marks} draftAt={draftAt} show={show} /></div>
      ) : <div className="h-3" />}
      {/* In line with the clip, but never closer than 12px to the edge of a phone. */}
      <div className="px-[max(0px,0.75rem-(100cqw-100%)/2)]">
        {children}
        <div className="flex items-baseline gap-3">
          <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-ink" data-title>{short.title}</h2>
          {duration > 0 && <span className="flex-none text-xs text-faint tabular-nums">{playbackClock(Math.floor(time))} / {playbackClock(Math.floor(duration))}</span>}
        </div>
        {short.note && (
          <p ref={words} data-description onClick={long || open ? () => onOpen(!open) : undefined}
            className={cn("mt-0.5 text-sm leading-5 text-muted-foreground [overflow-wrap:anywhere]", open ? "max-h-40 overflow-y-auto" : "line-clamp-2", (long || open) && "cursor-pointer hover:text-ink")}>{short.note}</p>
        )}
      </div>
    </div>
  );
}

/** A mark on the clip itself: the gallery's paper square. */
const onClip = paper + " absolute size-8";
/** An action beside the clip: a plain icon, big enough to hit without looking. */
const action = "relative grid size-11 place-items-center text-ink transition-opacity hover:opacity-55 [&>svg]:size-6 [&>svg]:stroke-[1.75]";

export function Shorts() {
  const [list, setList] = useState<Short[] | null>(null);
  const [fresh, setFresh] = useState<Short[]>([]);
  const [at, setAt] = useState(0);
  const [sound, setSound] = useState(() => prefs.get("shortsSound", true));
  const [blocked, setBlocked] = useState(false);
  const auto = useShorts((s) => s.auto);
  const [failed, setFailed] = useState(false);
  /** the clip whose comment card is open */
  const [commenting, setCommenting] = useState<number | null>(null);
  /** the clip he is talking about */
  const [talking, setTalking] = useState<number | null>(null);
  /** the clip whose whole description is open */
  const [reading, setReading] = useState<number | null>(null);
  const phone = useIsMobile();
  const mic = useRef<HTMLButtonElement | null>(null);
  const [posted, setPosted] = useState<string>();
  const [paused, setPaused] = useState(false);
  const bubble = useRef<HTMLButtonElement | null>(null);
  const [draftAt, setDraftAt] = useState<number>();
  const [shapes, setShapes] = useState<Record<number, number>>({});
  const [burst, setBurst] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const player = useRef<HTMLMediaElement | null>(null);
  const viewing = useRef<Viewing | null>(null);
  /** why the feed is about to move, when it is not his own scroll */
  const why = useRef<Exit | null>(null);
  const shown = useRef({ list, at });
  shown.current = { list, at };
  const short = list?.[at];
  const current = useRef(short);
  current.current = short;

  // ---------- the queue ----------
  const load = useCallback(async () => {
    try {
      const waiting = await loadQueue();
      setFailed(false);
      const { list, at } = shown.current;
      if (!list) return setList(waiting);
      const known = new Set(list.map((s) => s.id));
      const added = waiting.filter((s) => !known.has(s.id));
      // At the end the page stays blank until he asks for more. Before that, new work joins the back of the line,
      // and a take that has been replaced drops out of it.
      if (at >= list.length) return setFresh(added);
      const still = new Set(waiting.map((s) => s.id));
      const kept = list.filter((s, i) => i <= at + 1 || still.has(s.id));
      if (added.length || kept.length < list.length) setList([...kept, ...added]);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 15000);
    window.addEventListener("focus", load);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", load); };
  }, [load]);

  // ---------- one viewing per stay on a clip ----------
  const id = short?.id;
  const speaking = id != null && talking === id;
  const writing = speaking || (id != null && commenting === id);
  const from = useRef(0);
  useEffect(() => {
    const s = current.current;
    why.current = null;
    if (!s) return;
    const v = (viewing.current = new Viewing(s, player.current));
    from.current = at;
    return () => {
      const to = shown.current.at;
      v.finish(to === from.current ? "left" : to < from.current ? "prev" : why.current ?? "next");
      if (viewing.current === v) viewing.current = null;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- moving ----------
  const step = (d: number, reason?: Exit) => {
    const el = scroller.current;
    if (!el || (d > 0 && at >= (list?.length ?? 0)) || at + d < 0) return;
    why.current = reason ?? null;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: (at + d) * el.clientHeight, behavior: still ? "instant" : "smooth" });
  };
  const showFresh = () => {
    flushSync(() => { setList([...(list || []), ...fresh]); setFresh([]); });
    const el = scroller.current!;
    el.scrollTo({ top: at * el.clientHeight, behavior: "instant" });
  };
  const onScroll = () => {
    const el = scroller.current!;
    const next = Math.max(0, Math.min(list?.length ?? 0, Math.round(el.scrollTop / el.clientHeight)));
    if (next === at) return;
    shown.current.at = next; // before the old viewing closes, so it knows which way he went
    setAt(next);
  };

  // ---------- acting on the clip ----------
  const react = (want: 1 | -1) => {
    const s = current.current;
    if (!s) return;
    const was = s.reaction, reaction = was === want ? 0 : want;
    const mark = (r: number) => setList((l) => l && l.map((x) => (x.id === s.id ? { ...x, reaction: r } : x)));
    mark(reaction);
    sendReaction(s.id, reaction, viewing.current?.position ?? null).catch(() => {
      mark(was);
      toast.error("That didn’t save. Try again.");
    });
    if (reaction === -1) window.setTimeout(() => { if (current.current?.id === s.id) keys.current.slopped(); }, 260);
  };
  const toggleSound = () => {
    const on = blocked || !sound;
    if (player.current) player.current.muted = !on;
    setBlocked(false);
    setSound(on);
    prefs.set("shortsSound", on);
  };
  const playPause = () => {
    const el = player.current;
    if (!el) return;
    if (blocked) return toggleSound();
    if (el.paused) void el.play().catch(() => {});
    else { el.pause(); if (viewing.current) viewing.current.pauses++; }
  };
  const onEnded = () => {
    viewing.current?.ended();
    if (auto && !writing) return step(1, "auto");
    const el = player.current;
    if (el) { el.currentTime = 0; void el.play().catch(() => {}); }
  };
  // Stills and poems have no end of their own.
  useEffect(() => {
    if (!auto || writing || !short || playable(short)) return;
    const t = window.setTimeout(() => keys.current.auto(), readingTime(short));
    return () => window.clearTimeout(t);
  }, [auto, id, writing]); // eslint-disable-line react-hooks/exhaustive-deps

  const keys = useRef({ slopped: () => {}, auto: () => {} });
  keys.current = { slopped: () => step(1, "slop"), auto: () => step(1, "auto") };
  useEffect(() => {
    shortsKeys.current = { next: () => step(1), prev: () => step(-1), like: () => react(1), slop: () => react(-1), play: playPause, mute: toggleSound, auto: toggleAuto, comment, voice };
  });
  useEffect(() => () => { shortsKeys.current = null; }, []);

  // ---------- comments ----------
  // They belong to the piece, not to Shorts: the same line, list and moments as in the library (components/Comments).
  const itemId = short?.item;
  const counts = useComments((s) => s.counts);
  const notes = useComments((s) => (s.item === itemId ? s.itemNotes : NO_NOTES));
  const pending = useComments((s) => s.pending);
  const marks = useMemo(() => [...pending.filter((p) => p.ids[0] === itemId && !notes.some((n) => n.id === p.id)), ...notes].filter((n) => n.at != null), [notes, pending, itemId]);
  useEffect(() => { if (itemId) void loadItemNotes(itemId); }, [itemId]);
  const comment = () => { if (!speaking) setCommenting(writing ? null : id ?? null); };
  // The open card takes the keys, so V and the microphone both reach it: pressed again, they send.
  const voice = () => {
    if (speaking) return document.querySelector<HTMLButtonElement>("[data-voice-send]")?.click();
    setCommenting(null);
    setTalking(id ?? null);
  };
  // The clock stops while the card is open. A card left open on a clip he scrolled past does not come back.
  useEffect(() => { if (viewing.current) viewing.current.writing = writing; }, [writing]);
  useEffect(() => { setCommenting(null); setTalking(null); setReading(null); setPosted(undefined); setPaused(false); }, [id]);
  // The comment just written shows on the timeline for a moment, so he sees where it went.
  const onPosted = () => {
    const id = useComments.getState().itemNotes[0]?.id;
    setPosted(id);
    window.setTimeout(() => setPosted((p) => (p === id ? undefined : p)), 2200);
  };
  // A voice note says it is being written down, and then what was heard, long enough to read it.
  const onSaid = async (item: string, r: Recording) => {
    const sent = sendVoice(item, r), id = useComments.getState().pending.at(-1)!.id;
    const here = () => current.current?.item === item;
    if (here()) setPosted(id);
    const done = await sent;
    if (!here()) return;
    if (!done) return setPosted(undefined);
    if (r.at == null) toast("Voice note sent");
    window.setTimeout(() => setPosted((p) => (p === id ? undefined : p)), 5000);
  };

  const tapped = useRef(0);
  /** A tap plays or pauses. A second one right after puts that back and likes the clip. It never takes a like away. */
  const onTap = () => {
    const now = performance.now(), twice = now - tapped.current < 300;
    tapped.current = twice ? 0 : now;
    playPause();
    if (!twice || !short) return;
    if (viewing.current && viewing.current.pauses > 0) viewing.current.pauses--;
    setBurst((n) => n + 1);
    if (short.reaction !== 1) react(1);
  };

  // The clip runs on without its sound while he talks, so the recording is only him.
  const silent = !sound || blocked;
  const actions = (s: Short, active: boolean) => (
    // Keeping the focus off these leaves Space to play and pause.
    <div data-actions onMouseDown={(e) => e.preventDefault()}
      className="flex md:absolute md:bottom-0 md:left-full md:ml-3 md:flex-col md:items-center md:gap-1.5 max-md:-mx-2.5 max-md:-mt-1.5 max-md:mb-0.5 max-md:items-center">
      <button type="button" aria-label="Like" aria-pressed={s.reaction === 1} onClick={() => react(1)} {...hint(s.reaction === 1 ? "Unlike" : "Like", "shortLike", phone ? "top" : "right")} className={cn(action, "like-button")}><Heart /></button>
      <button type="button" ref={active ? bubble : undefined} aria-label="Add a comment" aria-haspopup="dialog" aria-expanded={active && writing && !speaking} onClick={comment} {...hint("Comment", "shortComment", phone ? "top" : "right")}
        className={cn(action, active && writing && !speaking && "[&>svg]:fill-current")}>
        <MessageCircle className="-scale-x-100" />
        {counts[s.item] > 0 && <span data-count className="text-xs leading-none tabular-nums md:absolute md:top-full md:-mt-1.5 max-md:absolute max-md:left-full max-md:-ml-1.5">{counts[s.item]}</span>}
      </button>
      <button type="button" ref={active ? mic : undefined} aria-label="Say it instead" aria-haspopup="dialog" aria-expanded={active && speaking} onClick={voice} {...hint(active && speaking ? "Send" : "Voice note", "shortVoice", phone ? "top" : "right")}
        className={cn(action, counts[s.item] > 0 && "md:mt-2 max-md:ml-2", active && speaking && "[&>svg]:fill-current")}><Mic /></button>
      <button type="button" aria-label="SLOP" aria-pressed={s.reaction === -1} onClick={() => react(-1)} {...hint("SLOP, next", "shortSlop", phone ? "top" : "right")} className={cn(action, "text-xs font-bold tracking-wide max-md:w-13")}>
        <span className={cn("rounded-xs px-1 py-0.5", s.reaction === -1 && "bg-ink text-background")}>SLOP</span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><button type="button" aria-label="More" className={cn(action, "outline-none max-md:ml-auto")}><Ellipsis /></button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" onCloseAutoFocus={(e) => e.preventDefault()}>
          <DropdownMenuCheckboxItem checked={auto} onCheckedChange={toggleAuto}>Move on when a clip ends</DropdownMenuCheckboxItem>
          <DropdownMenuItem inset onSelect={() => { location.hash = "item/" + s.item; }}>Open in the library</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
  const edge = "grid size-11 place-items-center rounded-xs border border-line-strong bg-background text-ink transition-opacity hover:opacity-55 disabled:invisible [&>svg]:size-5";
  return (
    <div className="relative flex min-h-0 flex-1">
      <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none]">
        {list?.map((s, i) => {
          const active = i === at, ratio = Math.min(2.4, Math.max(0.4, shapes[s.id] ?? shape(s)));
          return (
            <section key={s.id} aria-label={s.title} className="grid h-full snap-start snap-always place-items-center overflow-hidden [container-type:size] [--foot:9rem] md:[--foot:6rem]">
              {Math.abs(i - at) <= 1 && (
                // The clip stays in the middle of the page, with room on both sides for what stands beside it.
                <div data-active={active || undefined} style={{ "--ratio": ratio, ...(active && reading === s.id ? { "--foot": phone ? "16rem" : "13rem" } : {}) } as React.CSSProperties}
                  className="w-[min(100cqw,(100cqh-var(--foot))*var(--ratio))] md:w-[min(100cqw-18rem,(100cqh-var(--foot)-2rem)*var(--ratio))]">
                  <div className="relative">
                    <div data-comment-stage onClick={active && playable(s) ? onTap : undefined}
                      className={cn("relative aspect-(--ratio) touch-manipulation bg-surface outline-1 outline-offset-4 outline-transparent transition-[outline-color]", active && writing && "md:outline-line-strong")}>
                      <Media short={s} active={active} muted={silent || speaking} player={player}
                        onShape={(r) => setShapes((m) => (m[s.id] === r ? m : { ...m, [s.id]: r }))} onEnded={onEnded}
                        onBlocked={() => setBlocked(true)} onPaused={setPaused} onFailed={() => { if (viewing.current) viewing.current.failed = true; }} />
                      {active && paused && <span aria-hidden className={cn(onClip, "pointer-events-none top-2 left-2")}><Play className="size-3.5 fill-current" /></span>}
                      {active && burst > 0 && <span key={burst} aria-hidden onAnimationEnd={() => setBurst(0)} className={cn(paper, "like-burst pointer-events-none absolute top-1/2 left-1/2 size-14")}><Heart className="size-6 fill-current" /></span>}
                      {playable(s) && (
                        <button type="button" aria-label={silent ? "Turn sound on" : "Turn sound off"} onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.stopPropagation(); toggleSound(); }}
                          {...hint(silent ? "Sound on" : "Sound off", "shortMute", "top")} className={cn(onClip, "right-2 bottom-2")}>{silent || (active && speaking) ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}</button>
                      )}
                    </div>
                    {!phone && actions(s, active)}
                  </div>
                  {/* Drawn only for the clip on screen. Its neighbours keep the room, so nothing moves as they arrive. */}
                  <div data-comment-stage className="h-(--foot)">
                    {active && <Foot short={s} player={player} marks={marks} draftAt={draftAt} show={posted} open={reading === s.id} onOpen={(o) => setReading(o ? s.id : null)}>{phone && actions(s, active)}</Foot>}
                  </div>
                </div>
              )}
            </section>
          );
        })}
        {(list || failed) && (
          // Keyed by length: the browser keeps its place on this page, so when new work goes in front of it the page has to
          // be a new one, or the feed would jump past what just arrived.
          <section key={list?.length} className="grid h-full snap-start snap-always place-items-center text-sm text-muted-foreground" data-end>
            <div className="text-center">
              <p>{failed && !list ? "Couldn’t load your shorts." : "No more content"}</p>
              {failed && !list && <Button variant="word" size="word" className="mt-3" onClick={() => void load()}>Try again</Button>}
              {fresh.length > 0 && <Button className="mt-5" onClick={showFresh}>{fresh.length} new</Button>}
            </div>
          </section>
        )}
      </div>
      {!!list?.length && (
        <div onMouseDown={(e) => e.preventDefault()} className="absolute top-1/2 right-5 flex -translate-y-1/2 flex-col gap-3 max-md:hidden">
          <button type="button" aria-label="Previous" disabled={at === 0} onClick={() => step(-1)} {...hint("Previous", "shortPrev", "left")} className={edge}><ChevronUp /></button>
          <button type="button" aria-label="Next" disabled={at >= list.length} onClick={() => step(1)} {...hint("Next", "shortNext", "left")} className={edge}><ChevronDown /></button>
        </div>
      )}
      {short && writing && !speaking && (
        <TileComment key={short.id} id={short.item} title={short.title} anchor={bubble} player={playable(short) ? () => player.current : undefined}
          onAt={setDraftAt} onPosted={onPosted} onClose={() => setCommenting(null)} />
      )}
      {short && speaking && (
        <VoiceCard key={short.id} title={short.title} anchor={mic} player={playable(short) ? () => player.current : undefined} onPlayPause={playPause}
          onAt={setDraftAt} onDone={(r) => void onSaid(short.item, r)} onClose={() => setTalking(null)} />
      )}
    </div>
  );
}
