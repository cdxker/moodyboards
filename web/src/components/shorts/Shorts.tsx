// The Shorts feed: one clip at a time, scrolled like any short-video app, until there are none left. Nothing covers the
// clip. The line under it holds what it is and the buttons, and stays put while the clips move.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Heart, Play, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SoundArt } from "@/components/media";
import { cn } from "@/lib/utils";
import { fileUrl } from "@/lib/api";
import { hint } from "@/lib/shortcuts";
import { loadQueue, sendReaction, shortsKeys, Viewing, type Exit, type Short } from "@/lib/shorts";
import { prefs } from "@/lib/store";

const playable = (s: Short) => s.kind === "video" || s.kind === "audio";
/** How long a still or a poem stays up when the feed moves by itself. */
const readingTime = (s: Short) => (s.kind === "poem" ? Math.max(8, (s.body || "").split(/\s+/).length / 3) : 6) * 1000;

interface MediaProps {
  short: Short;
  active: boolean;
  muted: boolean;
  player: React.RefObject<HTMLMediaElement | null>;
  onBlocked: () => void;
  onEnded: () => void;
  onFailed: () => void;
  onTap: () => void;
}

function Media({ short, active, muted, player, onBlocked, onEnded, onFailed, onTap }: MediaProps) {
  const own = useRef<HTMLMediaElement | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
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
    let raf = 0;
    const draw = () => {
      if (bar.current) bar.current.style.transform = `scaleX(${el.duration ? el.currentTime / el.duration : 0})`;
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
    ref: (el: HTMLMediaElement | null) => { own.current = el; if (el) el.muted = muted; },
  };
  if (failed) return <p className="text-sm text-muted-foreground">This one won’t play.</p>;
  if (short.kind === "poem")
    return <div className="max-h-full max-w-[60ch] overflow-y-auto px-6 py-10 font-serif text-lg leading-relaxed whitespace-pre-wrap text-ink">{short.body}</div>;
  if (short.kind === "image") return <img src={fileUrl(short.media)} alt={short.title} onError={fail} className="size-full object-contain" />;
  return (
    <div className="relative size-full" onClick={onTap}>
      {short.kind === "audio"
        ? <><SoundArt className="bg-background" iconClassName="max-h-16 max-w-16" /><audio {...events} /></>
        : <video {...events} playsInline className="size-full object-contain" />}
      {active && paused && <Play aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 size-14 -translate-1/2 fill-white text-white drop-shadow-lg" />}
      <div className="absolute inset-x-0 bottom-0 h-0.5 bg-border"><div ref={bar} className="h-full origin-left scale-x-0 bg-ink" /></div>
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
    if (viewing.current) viewing.current.loops++;
    if (auto) return step(1, "auto");
    const el = player.current;
    if (el) { el.currentTime = 0; void el.play().catch(() => {}); }
  };
  // Stills and poems have no end of their own.
  useEffect(() => {
    if (!auto || !short || playable(short)) return;
    const t = window.setTimeout(() => keys.current.auto(), readingTime(short));
    return () => window.clearTimeout(t);
  }, [auto, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const keys = useRef({ slopped: () => {}, auto: () => {} });
  keys.current = { slopped: () => step(1, "slop"), auto: () => step(1, "auto") };
  useEffect(() => {
    shortsKeys.current = { next: () => step(1), prev: () => step(-1), like: () => react(1), slop: () => react(-1), play: playPause, mute: toggleSound, auto: toggleAuto };
  });
  useEffect(() => () => { shortsKeys.current = null; }, []);

  const keepFocus = (e: React.MouseEvent) => e.preventDefault(); // so Space keeps playing and pausing after a click
  const silent = !sound || blocked;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none]">
        {list?.map((s, i) => (
          <section key={s.id} aria-label={s.title} className="flex h-full snap-start snap-always items-center justify-center overflow-hidden">
            {Math.abs(i - at) <= 1 && (
              <Media short={s} active={i === at} muted={silent} player={player} onTap={playPause} onEnded={onEnded}
                onBlocked={() => setBlocked(true)} onFailed={() => { if (viewing.current) viewing.current.failed = true; }} />
            )}
          </section>
        ))}
        {(list || failed) && (
          // Keyed by length: the browser keeps its place on this page, so when new work goes in front of it the page has to
          // be a new one, or the feed would jump past what just arrived.
          <section key={list?.length} className="grid h-full snap-start snap-always place-items-center text-sm text-muted-foreground">
            <div className="text-center">
              <p>{failed && !list ? "Couldn’t load your shorts." : "No more content"}</p>
              {failed && !list && <Button variant="word" size="word" className="mt-3" onClick={() => void load()}>Try again</Button>}
              {fresh.length > 0 && <Button className="mt-5" onClick={showFresh}>{fresh.length} new</Button>}
            </div>
          </section>
        )}
      </div>
      <footer aria-hidden={!short} className={cn("flex h-32 flex-none flex-wrap content-center items-center gap-x-3 gap-y-2 px-4 md:h-24 md:flex-nowrap md:px-6", !short && "invisible")}>
        <div className="min-w-0 max-md:basis-full md:flex-1">
          <p className="truncate text-md font-medium text-ink">{short?.title}</p>
          <p className="truncate text-xs text-muted-foreground">{short && [short.agent, short.project, short.take > 1 && `Take ${short.take}`].filter(Boolean).join(" · ")}</p>
          {short?.note && <p className="truncate text-sm text-foreground">{short.note}</p>}
        </div>
        <Button variant="word" size="word" aria-pressed={auto} onMouseDown={keepFocus} onClick={toggleAuto} {...hint(auto ? "Stay and loop" : "Move on when a clip ends", "shortAuto", "top")}>Auto</Button>
        <Button variant="ghost" size="icon" className="size-11 max-md:mr-auto" onMouseDown={keepFocus} onClick={toggleSound} aria-label={silent ? "Turn sound on" : "Turn sound off"} {...hint(silent ? "Sound on" : "Sound off", "shortMute", "top")}>
          {silent ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
        </Button>
        <button type="button" aria-pressed={short?.reaction === -1} onMouseDown={keepFocus} onClick={() => react(-1)} {...hint("SLOP, next", "shortSlop", "top")}
          className={cn("h-11 flex-none rounded-xs border px-4 text-md font-semibold tracking-wide transition-[background-color,color,scale] active:scale-95",
            short?.reaction === -1 ? "border-ink bg-ink text-background" : "border-line-strong text-ink hover:border-ink")}>SLOP</button>
        <button type="button" aria-label="Like" aria-pressed={short?.reaction === 1} onMouseDown={keepFocus} onClick={() => react(1)} {...hint("Like", "shortLike", "top")}
          className="like-button grid size-11 flex-none place-items-center text-ink"><Heart className="size-7" /></button>
      </footer>
    </div>
  );
}
