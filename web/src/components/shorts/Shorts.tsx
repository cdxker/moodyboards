// The Shorts feed, laid out like Instagram Reels: one clip at a time, who made it written over its foot, and a rail of
// buttons at its side (over the clip on a phone). Comments open beside it, or in a sheet under it on a phone. It ends
// when there are no clips left.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ChevronDown, ChevronsDown, ChevronUp, Heart, MessageCircle, Play, ThumbsDown, Volume2, VolumeX, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Comments, loadItemNotes, useComments, type Note } from "@/components/Comments";
import { SoundArt } from "@/components/media";
import { cn } from "@/lib/utils";
import { fileUrl } from "@/lib/api";
import { useIsMobile } from "@/hooks/use-mobile";
import { playbackClock } from "@/lib/format";
import { hint } from "@/lib/shortcuts";
import { loadQueue, sendReaction, shortsKeys, Viewing, type Exit, type Short } from "@/lib/shorts";
import { prefs } from "@/lib/store";

const NO_NOTES: Note[] = [];
const playable = (s: Short) => s.kind === "video" || s.kind === "audio";
/** How long a still or a poem stays up when the feed moves by itself. */
const readingTime = (s: Short) => (s.kind === "poem" ? Math.max(8, (s.body || "").split(/\s+/).length / 3) : 6) * 1000;

/** The clip's shape, from its thumbnail until the clip itself has loaded. */
const shape = (s: Short) => (s.kind === "video" || s.kind === "image") && s.w && s.h ? s.w / s.h : 9 / 16;

interface MediaProps {
  short: Short;
  active: boolean;
  muted: boolean;
  player: React.RefObject<HTMLMediaElement | null>;
  /** comments pinned to a moment, and the one being written */
  marks: Note[];
  draftAt?: number;
  onShape: (ratio: number) => void;
  onBlocked: () => void;
  onEnded: () => void;
  onFailed: () => void;
  onMark: (n: Note) => void;
}

function Media({ short, active, muted, player, marks, draftAt, onShape, onBlocked, onEnded, onFailed, onMark }: MediaProps) {
  const own = useRef<HTMLMediaElement | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const range = useRef<HTMLInputElement>(null);
  const [paused, setPaused] = useState(false);
  const [failed, setFailed] = useState(false);
  const [duration, setDuration] = useState(0);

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
    let raf = 0;
    const draw = () => {
      const share = el.duration ? el.currentTime / el.duration : 0;
      if (bar.current) bar.current.style.width = share * 100 + "%";
      if (range.current && document.activeElement !== range.current) range.current.value = String(share);
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisible);
      el.pause();
      if (player.current === el) player.current = null;
    };
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const fail = () => { setFailed(true); if (active) onFailed(); };
  useEffect(() => { if (active && failed) onFailed(); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const events = {
    src: fileUrl(short.media), preload: "auto", onEnded, onError: fail,
    onPlay: () => setPaused(false), onPause: (e: React.SyntheticEvent<HTMLMediaElement>) => setPaused(!e.currentTarget.ended),
    onDurationChange: (e: React.SyntheticEvent<HTMLMediaElement>) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0),
    ref: (el: HTMLMediaElement | null) => { own.current = el; if (el) el.muted = muted; },
  };
  if (failed) return <p className="grid size-full place-items-center text-sm text-white/70">This one won’t play.</p>;
  if (short.kind === "poem")
    return <div className="size-full overflow-y-auto bg-background px-6 pt-16 pb-40 font-serif text-lg leading-relaxed whitespace-pre-wrap text-ink">{short.body}</div>;
  if (short.kind === "image")
    return <img src={fileUrl(short.media)} alt={short.title} onError={fail} onLoad={(e) => onShape(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} className="size-full object-contain" />;
  const left = (t: number) => ({ left: `${duration ? (t / duration) * 100 : 0}%` });
  return (
    <>
      {short.kind === "audio"
        ? <><SoundArt className="bg-transparent text-white/50" iconClassName="max-h-16 max-w-16" /><audio {...events} /></>
        : <video {...events} playsInline onLoadedMetadata={(e) => e.currentTarget.videoWidth && onShape(e.currentTarget.videoWidth / e.currentTarget.videoHeight)} className="size-full object-contain" />}
      {active && paused && <Play aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 size-14 -translate-1/2 fill-white text-white drop-shadow-lg" />}
      {/* The timeline along the bottom edge, with a mark at each comment's moment. */}
      <div className="group/bar absolute inset-x-0 bottom-0 z-2 h-5" onClick={(e) => e.stopPropagation()}>
        <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/30 transition-[height] group-hover/bar:h-[5px]"><div ref={bar} className="h-full w-0 bg-white" /></div>
        <input ref={range} type="range" aria-label="Seek" min={0} max={1} step="any" defaultValue={0} disabled={!duration} tabIndex={-1}
          onChange={(e) => { const el = own.current; if (el && duration) el.currentTime = e.target.valueAsNumber * duration; }}
          onPointerUp={(e) => e.currentTarget.blur()}
          className="absolute inset-0 w-full cursor-pointer opacity-0" />
        {duration > 0 && marks.map((n) => (
          <button key={n.id} type="button" {...hint(`${playbackClock(n.at!)}  ${n.text.length > 60 ? n.text.slice(0, 60) + "…" : n.text}`, undefined, "top")} aria-label={`Comment at ${playbackClock(n.at!)}: ${n.text}`}
            onClick={() => onMark(n)} style={left(n.at!)}
            className="absolute -bottom-1 grid size-5 -translate-x-1/2 place-items-center before:size-2.5 before:rounded-full before:bg-white before:shadow-[0_0_0_2px_rgb(0_0_0/.55)] before:transition-transform hover:before:scale-125" />
        ))}
        {draftAt != null && duration > 0 && <span aria-hidden style={left(draftAt)} className="pointer-events-none absolute bottom-0 size-2.5 -translate-x-1/2 rounded-full border-2 border-white bg-black" />}
      </div>
    </>
  );
}

/** One button of the rail: a big icon with a word or a count under it. On a phone the rail lies over the clip. */
function RailButton({ label, under, pressed, className, onClick, children, ...rest }: {
  label: string; under: string | number; pressed?: boolean; className?: string; onClick: () => void; children: ReactNode;
}) {
  return (
    <button type="button" aria-label={label} aria-pressed={pressed} onMouseDown={(e) => e.preventDefault() /* Space keeps playing and pausing after a click */} onClick={onClick} {...rest}
      className={cn("flex w-14 flex-col items-center gap-1 text-white drop-shadow-[0_1px_2px_rgb(0_0_0/.9)] transition-transform active:scale-90 md:text-ink md:drop-shadow-none [&>svg]:size-7", className)}>
      {children}
      <span className="text-xs font-medium tabular-nums">{under}</span>
    </button>
  );
}

/** Who made it and what it is, over the foot of the clip. A wide clip has it on a strip below, clear of its subtitles. A long note opens with a tap. */
function Caption({ short, wide }: { short: Short; wide: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("pointer-events-none absolute inset-x-0 bottom-0 z-1 bg-linear-to-t from-black/75 via-black/35 to-transparent px-4 pt-16 pb-6 text-white max-md:pr-20", wide && "md:static md:bg-none md:pt-3 md:pb-4")}>
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid size-8 flex-none place-items-center rounded-full bg-white text-sm font-semibold text-black">{short.agent[0].toUpperCase()}</span>
        <p className="min-w-0 truncate text-md font-semibold" data-agent>{short.agent}{short.project && <span className="font-normal text-white/75"> · {short.project}</span>}</p>
        {short.take > 1 && <span className="flex-none rounded-sm border border-white/60 px-1.5 text-xs">Take {short.take}</span>}
      </div>
      <p className="mt-2 truncate text-md" data-title>{short.title}</p>
      {short.note && <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(!open); }} className={cn("pointer-events-auto mt-0.5 block w-full text-left text-sm text-white/85", !open && "truncate")}>{short.note}</button>}
    </div>
  );
}

export function Shorts() {
  const [list, setList] = useState<Short[] | null>(null);
  const [fresh, setFresh] = useState<Short[]>([]);
  const [at, setAt] = useState(0);
  const [sound, setSound] = useState(() => prefs.get("shortsSound", true));
  const [blocked, setBlocked] = useState(false);
  const [auto, setAuto] = useState(() => prefs.get("shortsAuto", false));
  const [failed, setFailed] = useState(false);
  /** the comments are open: by a click, or by the key, which goes straight to writing */
  const [talk, setTalk] = useState<"open" | "keys" | null>(null);
  const [draftAt, setDraftAt] = useState<number>();
  const [shapes, setShapes] = useState<Record<number, number>>({});
  const [burst, setBurst] = useState(0);
  const phone = useIsMobile();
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
  const toggleAuto = () => { setAuto(!auto); prefs.set("shortsAuto", !auto); };
  const playPause = () => {
    const el = player.current;
    if (!el) return;
    if (blocked) return toggleSound();
    if (el.paused) void el.play().catch(() => {});
    else { el.pause(); if (viewing.current) viewing.current.pauses++; }
  };
  const onEnded = () => {
    viewing.current?.ended();
    if (auto && !talk) return step(1, "auto");
    const el = player.current;
    if (el) { el.currentTime = 0; void el.play().catch(() => {}); }
  };
  // Stills and poems have no end of their own.
  useEffect(() => {
    if (!auto || talk || !short || playable(short)) return;
    const t = window.setTimeout(() => keys.current.auto(), readingTime(short));
    return () => window.clearTimeout(t);
  }, [auto, id, talk]); // eslint-disable-line react-hooks/exhaustive-deps

  const keys = useRef({ slopped: () => {}, auto: () => {} });
  keys.current = { slopped: () => step(1, "slop"), auto: () => step(1, "auto") };
  useEffect(() => {
    shortsKeys.current = { next: () => step(1), prev: () => step(-1), like: () => react(1), slop: () => react(-1), play: playPause, mute: toggleSound, auto: toggleAuto, comment, close: () => setTalk(null) };
  });
  useEffect(() => () => { shortsKeys.current = null; }, []);

  // ---------- comments ----------
  // They belong to the piece, not to Shorts: the same line, list and moments as in the library (components/Comments).
  const itemId = short?.item;
  const counts = useComments((s) => s.counts);
  const notes = useComments((s) => (s.item === itemId ? s.itemNotes : NO_NOTES));
  const marks = useMemo(() => notes.filter((n) => n.at != null), [notes]);
  useEffect(() => { if (itemId) void loadItemNotes(itemId); }, [itemId]);
  const talking = !!talk && !!short;
  const comment = () => {
    if (!short) return;
    if (talking) document.querySelector<HTMLTextAreaElement>("[data-shorts-comments] [data-comment-box]")?.focus();
    else setTalk("keys");
  };
  const toMark = (n: Note) => {
    const el = player.current;
    if (el) { el.pause(); el.currentTime = n.at!; }
    if (!talk) setTalk("open");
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

  const silent = !sound || blocked;
  return (
    <div className="relative flex min-h-0 flex-1 max-md:bg-black">
      <div className="relative min-w-0 flex-1">
        <div ref={scroller} onScroll={onScroll} className="size-full snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none]">
          {list?.map((s, i) => {
            const ratio = Math.min(16 / 9, Math.max(9 / 16, shapes[s.id] ?? shape(s))), wide = ratio > 1;
            return (
              <section key={s.id} aria-label={s.title} className="h-full snap-start snap-always overflow-hidden [container-type:size]">
                {Math.abs(i - at) <= 1 && (
                  <div data-active={i === at || undefined} style={{ "--ratio": ratio } as React.CSSProperties}
                    className={cn("relative flex size-full items-end md:items-center md:justify-center md:gap-4", talking && "max-md:h-[45%]")}>
                    <div onClick={playable(s) ? onTap : undefined}
                      className={cn("relative size-full touch-manipulation overflow-hidden bg-black md:rounded-[10px]", wide
                        ? "md:h-auto md:w-[min(100cqw-14rem,(100cqh-8rem)*var(--ratio))]"
                        : "md:aspect-(--ratio) md:h-[min(100cqh-2rem,(100cqw-14rem)/var(--ratio))] md:w-auto")}>
                      <div className={cn("relative size-full", wide && "md:aspect-(--ratio) md:h-auto")}>
                      <Media short={s} active={i === at} muted={silent} player={player} marks={i === at ? marks : NO_NOTES} draftAt={i === at ? draftAt : undefined}
                        onShape={(r) => setShapes((m) => (m[s.id] === r ? m : { ...m, [s.id]: r }))} onMark={toMark} onEnded={onEnded}
                        onBlocked={() => setBlocked(true)} onFailed={() => { if (viewing.current) viewing.current.failed = true; }} />
                      </div>
                      <div aria-hidden className="pointer-events-none absolute inset-0 z-1 bg-linear-to-l from-black/35 to-25% to-transparent md:hidden" />
                      {!(talking && phone) && <Caption short={s} wide={wide} />}
                      {playable(s) && (
                        <button type="button" aria-label={silent ? "Turn sound on" : "Turn sound off"} {...hint(silent ? "Sound on" : "Sound off", "shortMute")} onMouseDown={(e) => e.preventDefault()}
                          onClick={(e) => { e.stopPropagation(); toggleSound(); }} className="absolute top-3 right-3 z-20 grid size-9 place-items-center rounded-full bg-black/50 text-white">
                          {silent ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                        </button>
                      )}
                      {i === at && burst > 0 && <Heart key={burst} aria-hidden onAnimationEnd={() => setBurst(0)} className="like-burst pointer-events-none absolute top-1/2 left-1/2 z-2 size-28 fill-[#f33722] text-[#f33722]" />}
                    </div>
                    <div className={cn("z-2 flex flex-none flex-col gap-5 max-md:absolute max-md:right-1 max-md:bottom-7 md:self-end md:pb-8", talking && "max-md:hidden")}>
                      <RailButton label="Like" pressed={s.reaction === 1} under={s.reaction === 1 ? "Liked" : "Like"} onClick={() => react(1)} className="like-button" {...hint("Like", "shortLike", "top")}><Heart /></RailButton>
                      <RailButton label="SLOP" pressed={s.reaction === -1} under="SLOP" onClick={() => react(-1)} className="aria-pressed:[&>svg]:fill-current" {...hint("SLOP, next", "shortSlop", "top")}><ThumbsDown /></RailButton>
                      <RailButton label="Comments" pressed={talking} under={counts[s.item] || "Comment"} onClick={() => (talking ? setTalk(null) : setTalk("open"))} {...hint("Comment", "shortComment", "top")}><MessageCircle className="-scale-x-100" /></RailButton>
                      <RailButton label="Auto" pressed={auto} under={auto ? "Auto on" : "Auto"} onClick={toggleAuto} className={auto ? "" : "opacity-70"} {...hint(auto ? "Stay and loop" : "Move on when a clip ends", "shortAuto", "top")}><ChevronsDown /></RailButton>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
          {(list || failed) && (
            // Keyed by length: the browser keeps its place on this page, so when new work goes in front of it the page has to
            // be a new one, or the feed would jump past what just arrived.
            <section key={list?.length} className="grid h-full snap-start snap-always place-items-center text-sm text-muted-foreground max-md:text-white/70" data-end>
              <div className="text-center">
                <p>{failed && !list ? "Couldn’t load your shorts." : "No more content"}</p>
                {failed && !list && <Button variant="word" size="word" className="mt-3" onClick={() => void load()}>Try again</Button>}
                {fresh.length > 0 && <Button className="mt-5" onClick={showFresh}>{fresh.length} new</Button>}
              </div>
            </section>
          )}
        </div>
        {!!list?.length && (
          <div className="absolute top-1/2 right-4 flex -translate-y-1/2 flex-col gap-3 max-md:hidden">
            {([[-1, "Previous", "shortPrev", ChevronUp, at > 0], [1, "Next", "shortNext", ChevronDown, at < list.length]] as const).map(([d, label, keys, Icon, can]) => (
              <button key={label} type="button" aria-label={label} disabled={!can} onMouseDown={(e) => e.preventDefault()} onClick={() => step(d)} {...hint(label, keys, "top")}
                className="grid size-10 place-items-center rounded-full bg-surface-2 text-ink transition-opacity hover:bg-line-strong disabled:opacity-30"><Icon className="size-5" /></button>
            ))}
          </div>
        )}
      </div>
      {talking && (
        <aside data-shorts-comments aria-label="Comments on this clip"
          onFocus={(e) => { if (viewing.current) viewing.current.writing = e.target.matches("textarea"); }}
          onBlur={() => { if (viewing.current) viewing.current.writing = false; }}
          // A click on a comment's time leaves the keys with the clip, so Space plays from there.
          onMouseDown={(e) => { if ((e.target as Element).closest("ul button")) e.preventDefault(); }}
          className="z-20 flex flex-col bg-background max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:h-[55%] max-md:rounded-t-[14px] md:w-[360px] md:flex-none md:border-l">
          <header className="flex flex-none items-center justify-between py-2 pr-2 pl-4">
            <h2 className="text-md font-semibold text-ink">Comments</h2>
            <Button variant="ghost" size="icon" aria-label="Close comments" {...hint("Close", "shortClose")} onClick={() => setTalk(null)}><X /></Button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
            <Comments key={short.id} ids={[short.item]} autoFocus={talk === "keys" || !phone} onAt={setDraftAt} player={playable(short) ? () => player.current : undefined} />
          </div>
        </aside>
      )}
    </div>
  );
}
