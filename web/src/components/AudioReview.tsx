// The board player for a published audio version: its waveform with the comments on it, and A/B against another
// take. Both takes play together and only one is heard, so switching keeps the exact moment, playing or paused.
// Level match turns the louder take down by the gain Signal (or the estimate) measured. Changed sections are
// hatched above the waveform and stepped through with N.
//
// A is the version being reviewed: comments are pinned to it and its element is the one the comment line reads.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { fileUrl } from "@/lib/api";
import { ago, playbackClock as clock } from "@/lib/format";
import { hint } from "@/lib/shortcuts";
import { rates, setSpeed, useSpeed } from "@/lib/playback-speed";
import { prefs } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  label, loadComparison, loadWave, matchedVolumes, signed,
  type AgentNote, type Comparison, type Version, type Wave,
} from "@/lib/review";
import type { Note } from "./Comments";
import { Playback } from "./Voice";
import { Button } from "./ui/button";
import "./AudioReview.css";

type Side = "A" | "B";
type Props = {
  current: Version;
  /** every version of the board, newest first: B is chosen from the other audio takes */
  versions: Version[];
  /** Denzell's comments on this version, and agents' notes on it */
  notes: Note[];
  agentNotes: AgentNote[];
  /** where the comment being written is pinned */
  draftAt?: number;
  media: RefObject<HTMLAudioElement | null>;
  onReady?: () => void;
  onRemember?: () => void;
  /** told which take is heard, so the comment line can say it is still on A */
  onSide?: (side: Side, other?: Version) => void;
};

const EPS = 0.02;

export function AudioReview({ current, versions, notes, agentNotes, draftAt, media, onReady, onRemember, onSide }: Props) {
  const others = versions.filter((v) => v.kind === "audio" && v.version !== current.version);
  // B starts as the take before this one, or else the nearest after it.
  const [otherVersion, setOther] = useState<number | undefined>(
    () => (others.find((v) => v.version < current.version) ?? others.at(-1))?.version,
  );
  const other = others.find((v) => v.version === otherVersion);
  const b = useRef<HTMLAudioElement>(null);
  const [side, setSideState] = useState<Side>("A");
  const sideRef = useRef<Side>("A");
  const [matched, setMatched] = useState(() => prefs.get<boolean>("abLevelMatch", true));
  const speed = useSpeed();
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [time, setTimeState] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [durA, setDurA] = useState(0);
  const [durB, setDurB] = useState(0);
  const [waveA, setWaveA] = useState<Wave | null>();
  const [waveB, setWaveB] = useState<Wave | null>();
  const [cmp, setCmp] = useState<Comparison | null>();
  const [cmpError, setCmpError] = useState("");
  const lastSet = useRef(new WeakMap<HTMLMediaElement, number>());

  // ---------- loading ----------
  useEffect(() => {
    let live = true;
    setWaveA(undefined);
    loadWave(current.id).then((w) => live && setWaveA(w), () => live && setWaveA(null));
    return () => { live = false; };
  }, [current.id]);
  useEffect(() => {
    let live = true;
    setWaveB(undefined);
    setCmp(undefined);
    setCmpError("");
    if (!other) return;
    loadWave(other.id).then((w) => live && setWaveB(w), () => live && setWaveB(null));
    loadComparison(current.id, other.id).then(
      (c) => live && setCmp(c),
      (e: Error) => { if (live) { setCmp(null); setCmpError(e.message); } },
    );
    return () => { live = false; };
  }, [current.id, other?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- the two players ----------
  const el = (s: Side) => (s === "B" ? b.current : media.current);
  const heard = () => (el(sideRef.current) ?? media.current)!;
  const unheard = () => el(sideRef.current === "A" ? "B" : "A");
  const partner = (x: HTMLMediaElement) => (x === media.current ? b.current : media.current);
  /** Move a player without it counting as a seek of its own. */
  function place(x: HTMLMediaElement | null, t: number) {
    if (!x) return;
    const to = Number.isFinite(x.duration) ? Math.min(t, x.duration) : t;
    lastSet.current.set(x, to);
    if (Math.abs(x.currentTime - to) > EPS / 2) x.currentTime = to;
  }
  function seek(t: number) {
    const to = Math.max(0, t);
    // A change can be in the longer take’s tail. Follow the take that has audio there.
    if (to >= heard().duration && to < (unheard()?.duration ?? 0)) setSide(sideRef.current === "A" ? "B" : "A");
    place(media.current, to);
    place(b.current, to);
    setTimeState(to);
  }
  function volumes(s: Side) {
    const a = media.current, x = b.current;
    const v = matched && cmp ? matchedVolumes(cmp.gainDbB) : { a: 1, b: 1 };
    if (a) { a.muted = muted || s !== "A"; a.volume = v.a * volume; }
    if (x) { x.muted = muted || s !== "B"; x.volume = v.b * volume; }
  }
  useLayoutEffect(() => {
    volumes(sideRef.current);
    for (const track of [media.current, b.current]) {
      if (track) track.defaultPlaybackRate = track.playbackRate = speed;
    }
  }, [side, muted, volume, matched, cmp, speed, other?.id]);
  function setSide(s: Side) {
    if (s === sideRef.current || (s === "B" && !b.current)) return;
    const from = heard(), to = el(s)!;
    if (from.currentTime >= to.duration) {
      toast.info("This take ends earlier. Seek back to compare.");
      return;
    }
    place(to, from.currentTime);
    sideRef.current = s;
    volumes(s);
    setSideState(s);
    if (!from.paused && to.paused && to.currentTime < to.duration - 0.05) void to.play().catch(() => {});
  }
  useEffect(() => onSide?.(side, other), [side, other, onSide]);
  // A new B starts unheard. If B was heard, A is heard again.
  useEffect(() => { if (sideRef.current === "B") { sideRef.current = "A"; setSideState("A"); } }, [other?.id]);

  function pauseBoth() {
    // Pause synchronously. A following shortcut can seek before the pause event arrives.
    media.current?.pause();
    b.current?.pause();
    setPlaying(false);
  }
  function toggle() {
    const x = heard();
    if (!x.paused) return pauseBoth();
    if (x.ended || x.currentTime >= x.duration - 0.05) seek(0);
    void x.play().catch((e) => { if (e.name !== "AbortError") toast.error("Couldn’t play this take."); });
  }
  const events = (x: () => HTMLAudioElement | null) => ({
    onSeeking: () => {
      const me = x(); if (!me) return;
      if (Math.abs(me.currentTime - (lastSet.current.get(me) ?? -1)) <= EPS) return;
      place(partner(me), me.currentTime); // a seek from outside, like a comment's time: the other take follows
      setTimeState(me.currentTime);
    },
    onPlay: () => {
      const me = x(), them = me && partner(me);
      if (them?.paused && me!.currentTime < (them.duration || 0) - 0.05) { place(them, me!.currentTime); void them.play().catch(() => {}); }
      setPlaying(!heard().paused);
    },
    onPause: () => {
      const me = x(), them = me && partner(me);
      // A take that ran out leaves the longer one playing, unless it was the one being heard.
      if (me?.paused && them && (!me.ended || me === heard())) them.pause();
      setPlaying(!heard().paused);
      onRemember?.();
    },
    onTimeUpdate: () => {
      const m = heard(), f = unheard();
      if (x() !== m) return;
      if (f && !m.paused && m.currentTime < f.duration - 0.1) {
        if (Math.abs(f.currentTime - m.currentTime) > 0.08) place(f, m.currentTime);
        if (f.paused) void f.play().catch(() => {});
      }
    },
  });
  // The playhead moves smoothly while playing.
  useEffect(() => {
    if (!playing) return setTimeState(heard().currentTime);
    let frame = 0;
    const tick = () => { setTimeState(heard().currentTime); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- changed sections ----------
  const changes = cmp?.changes ?? [];
  const nextChange = changes.find((c) => c.start > time + 0.25);
  const prevChange = [...changes].reverse().find((c) => c.start < time - 0.75);
  const duration = Math.max(durA, other ? durB : 0, waveA?.duration ?? 0) || 0;

  function onKey(e: React.KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey || (e.target as HTMLElement).closest("textarea,select,[role=menu]")) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === " " && !(e.target as HTMLElement).closest("button")) toggle();
    else if (k === "a" && other) setSide("A");
    else if (k === "b" && other) setSide("B");
    else if (k === "n" && !e.shiftKey && nextChange) seek(nextChange.start);
    else if (k === "n" && e.shiftKey && prevChange) seek(prevChange.start);
    else if (k === "m") setMuted((m) => !m);
    else return;
    e.preventDefault();
    e.stopPropagation(); // these keys mean something else in the gallery (B saves, M moves)
  }

  const shownWave = side === "B" ? waveB : waveA;
  const ghost = other ? (side === "B" ? waveA : waveB) : undefined;
  const status = !other
    ? null
    : cmp === undefined
      ? "Comparing…"
      : cmp === null
        ? "Couldn’t compare these takes. " + cmpError
        : cmp.source === "signal"
          ? "Measured by Signal"
          : cmp.signal.error
            ? "Signal couldn’t read these files (" + cmp.signal.error + "). Showing an estimate from levels."
            : "Estimated from levels" + (cmp.signal.available ? "" : ". Install Signal to compare the audio directly.");
  return (
    <div className="audio-review" role="group" aria-label="Audio player" tabIndex={-1} onKeyDown={onKey} data-side={side}>
      <audio ref={media} preload="auto" src={fileUrl(current.id)} {...events(() => media.current)}
        onLoadedMetadata={(e) => { setDurA(e.currentTarget.duration || 0); onReady?.(); setTimeState(e.currentTarget.currentTime); }}
        onEnded={() => { if (sideRef.current === "A") setPlaying(false); }} />
      {other && (
        <audio key={other.id} ref={b} preload="auto" src={fileUrl(other.id)} {...events(() => b.current)}
          onLoadedMetadata={(e) => { setDurB(e.currentTarget.duration || 0); place(e.currentTarget, media.current?.currentTime ?? 0); }} />
      )}

      <WaveLane
        wave={shownWave}
        ghost={ghost ?? undefined}
        duration={duration}
        time={time}
        playing={playing}
        changes={changes}
        notes={notes}
        agentNotes={agentNotes}
        draftAt={side === "A" ? draftAt : undefined}
        onSeek={seek}
        onPause={pauseBoth}
      />

      <div className="audio-controls">
        <Button variant="ghost" size="icon" aria-label={playing ? "Pause" : "Play"} {...hint(playing ? "Pause" : "Play", "abPlay", "top")} onClick={toggle}>
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </Button>
        <span className="audio-time">
          {clock(time)}<span className="text-muted-foreground"> / {duration ? clock(duration) : "–:––"}</span>
        </span>
        {other && (
          <div role="radiogroup" aria-label="Which take you hear" className="ab-switch">
            {(["A", "B"] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={side === s}
                {...hint(s === "A" ? "Hear " + label(current) + " (A)" : "Hear " + label(other) + " (B)", s === "A" ? "abA" : "abB", "top")}
                onClick={() => setSide(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        {other && (
          <Button variant="word" size="word" aria-pressed={matched} disabled={!cmp}
            {...hint(cmp ? "Play both at the same level. B " + signed(cmp.gainDbB) + " to match A" : "Level match needs a comparison", undefined, "top")}
            onClick={() => { prefs.set("abLevelMatch", !matched); setMatched(!matched); }}>
            Level match{cmp && <span className="ml-1 font-mono text-xs tabular-nums">{signed(cmp.gainDbB)}</span>}
          </Button>
        )}
        {other && changes.length > 0 && (
          <span className="audio-changes">
            <Button variant="ghost" size="icon-sm" aria-label="Previous change" disabled={!prevChange} {...hint("Previous changed section", "abPrev", "top")} onClick={() => prevChange && seek(prevChange.start)}><ChevronLeft /></Button>
            <span className="text-xs text-muted-foreground tabular-nums">{changes.length} {changes.length === 1 ? "change" : "changes"}</span>
            <Button variant="ghost" size="icon-sm" aria-label="Next change" disabled={!nextChange} {...hint("Next changed section", "abNext", "top")} onClick={() => nextChange && seek(nextChange.start)}><ChevronRight /></Button>
          </span>
        )}
        <span className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1">
          {others.length > 0 && (
            <label className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <span className="max-sm:hidden">B</span>
              <select aria-label="Compare with" className="max-w-[11rem] truncate bg-background py-1 text-sm text-foreground"
                value={otherVersion ?? ""} onChange={(e) => setOther(Number(e.target.value) || undefined)}>
                <option value="">No comparison</option>
                {others.map((v) => <option key={v.version} value={v.version}>{label(v)}</option>)}
              </select>
            </label>
          )}
          <select className="bg-background py-1 font-mono text-xs" aria-label="Playback speed" value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}>
            {rates.map((rate) => <option key={rate} value={rate}>{rate}×</option>)}
          </select>
          <input type="range" min="0" max="1" step="0.01" value={volume} aria-label="Playback volume"
            className="w-16 cursor-pointer accent-foreground" onChange={(e) => { setVolume(e.target.valueAsNumber); setMuted(false); }} />
          <Button variant="ghost" size="icon" aria-label={muted ? "Unmute" : "Mute"} {...hint(muted ? "Unmute" : "Mute", "abMute", "top")} onClick={() => setMuted(!muted)}>
            {muted ? <VolumeX /> : <Volume2 />}
          </Button>
        </span>
      </div>
      {(status || waveA === null) && (
        <p className="audio-status" role="status">
          {side === "B" && other && <span className="text-ink">Hearing B, {label(other)}. Comments stay on A. </span>}
          {waveA === null && "No waveform for this file. "}
          {status}
        </p>
      )}
    </div>
  );
}

/** The waveform, the changed sections above it and the comments hanging under it. Dragging along it seeks. */
function WaveLane({ wave, ghost, duration, time, playing, changes, notes, agentNotes, draftAt, onSeek, onPause }: {
  wave?: Wave | null; ghost?: Wave | null; duration: number; time: number; playing: boolean;
  changes: Comparison["changes"]; notes: Note[]; agentNotes: AgentNote[]; draftAt?: number;
  onSeek: (t: number) => void; onPause: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number>();
  const [open, setOpen] = useState<string>();
  const [held, setHeld] = useState<string>();
  useEffect(() => {
    if (!held) return;
    if (playing) { setHeld(undefined); return; }
    const timer = window.setTimeout(() => setHeld(undefined), 3000);
    return () => window.clearTimeout(timer);
  }, [playing, held]);
  useEffect(() => {
    const c = canvas.current!;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(c);
    return () => ro.disconnect();
  }, []);
  // Redraw on every move of the playhead: a few hundred bars, cheap.
  useLayoutEffect(() => {
    const c = canvas.current;
    if (!c || !width) return;
    const dpr = window.devicePixelRatio || 1, h = c.clientHeight;
    c.width = width * dpr;
    c.height = h * dpr;
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, h);
    if (!duration) return;
    const css = getComputedStyle(c);
    const color = (v: string) => css.getPropertyValue(v).trim() || "#888";
    const ink = color("--foreground"), unplayed = color("--muted-foreground"), ghostInk = color("--line");
    const step = 3, bar = 2, mid = h / 2, n = Math.floor(width / step);
    const draw = (w: Wave, fill: (x: number) => string, scale = 1) => {
      for (let i = 0; i < n; i++) {
        const t0 = (i / n) * duration, t1 = ((i + 1) / n) * duration;
        if (t0 >= w.duration) break;
        const from = Math.floor((t0 / w.duration) * w.peaks.length), to = Math.max(from + 1, Math.ceil((t1 / w.duration) * w.peaks.length));
        let p = 0;
        for (let j = from; j < Math.min(to, w.peaks.length); j++) p = Math.max(p, w.peaks[j]);
        const y = Math.max(0.5, Math.pow(p, 0.75) * (mid - 1) * scale);
        g.fillStyle = fill(i * step);
        g.fillRect(i * step, mid - y, bar, y * 2);
      }
    };
    if (ghost) draw(ghost, () => ghostInk, 1);
    const played = (time / duration) * width;
    if (wave) draw(wave, (x) => (x + bar <= played ? ink : unplayed), ghost ? 0.82 : 1);
    else {
      g.fillStyle = color("--line-strong");
      g.fillRect(0, mid - 0.5, width, 1);
    }
  }, [wave, ghost, duration, time, width]);

  const pct = (t: number) => (duration ? Math.min(100, Math.max(0, (t / duration) * 100)) : 0);
  type Pin = { id: string; at: number; end?: number; text: string; time: number; agent?: string; note?: Note };
  const pins: Pin[] = [
    ...notes.filter((n) => n.at != null).map((n) => ({ id: n.id, at: n.at!, text: n.text, time: n.time, note: n })),
    ...agentNotes.filter((n) => n.at != null).map((n) => ({ id: n.id, at: n.at!, end: n.end, text: n.text, time: n.time, agent: n.agent })),
  ];
  const shown = pins.find((p) => p.id === (open ?? held));
  function timeAt(e: React.PointerEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * duration;
  }
  return (
    <div className="wave-lane" onPointerLeave={() => setHover(undefined)}>
      <div className="wave-changes" aria-label="Changed sections">
        {changes.map((c, i) => (
          <button key={i} type="button" className="wave-change" style={{ left: pct(c.start) + "%", width: Math.max(0.4, pct(c.end) - pct(c.start)) + "%" }}
            aria-label={`Changed section ${clock(c.start)} to ${clock(c.end)}`} {...hint(`Changed ${clock(c.start)}–${clock(c.end)}`, undefined, "top")}
            onClick={() => { setHeld(undefined); onSeek(c.start); }} />
        ))}
      </div>
      <div className="wave-body">
        {changes.map((c, i) => (
          <div key={i} aria-hidden className="wave-shade" style={{ left: pct(c.start) + "%", width: Math.max(0.4, pct(c.end) - pct(c.start)) + "%" }} />
        ))}
        {agentNotes.filter((n) => n.at != null && n.end != null).map((n) => (
          <div key={n.id} aria-hidden className="wave-span" style={{ left: pct(n.at!) + "%", width: pct(n.end!) - pct(n.at!) + "%" }} />
        ))}
        <canvas ref={canvas} className="wave-canvas" aria-hidden />
        <div aria-hidden className="wave-head" style={{ left: pct(time) + "%" }} />
        {hover != null && duration > 0 && !shown && (
          <div className="video-hint" style={{ left: `clamp(40px, ${pct(hover)}%, 100% - 40px)` }}><span>{clock(hover, true)}</span></div>
        )}
        <input
          type="range" aria-label="Seek" className="wave-seek"
          aria-valuetext={clock(time) + " of " + clock(duration)}
          min={0} max={duration || 1} step="any" value={Math.min(time, duration || 1)} disabled={!duration}
          onPointerMove={(e) => { if (e.pointerType !== "touch") setHover(timeAt(e)); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              const d = (e.shiftKey ? 5 : 1) * (e.key === "ArrowRight" ? 1 : -1);
              onSeek(Math.max(0, Math.min(duration, time + d)));
            }
          }}
          onChange={(e) => { setHeld(undefined); onSeek(e.target.valueAsNumber); }}
        />
      </div>
      <div className="wave-marks">
        {pins.map((p) => (
          <button key={p.id} type="button" className="wave-mark" data-agent={p.agent ? "" : undefined} data-open={shown?.id === p.id || undefined}
            style={{ left: pct(p.at) + "%" }}
            aria-label={`${p.agent ? p.agent + " note" : "Comment"} at ${clock(p.at)}: ${p.text}`}
            onMouseDown={(e) => e.preventDefault()}
            onPointerEnter={(e) => { if (e.pointerType !== "touch") setOpen(p.id); }}
            onPointerLeave={() => setOpen(undefined)}
            onFocus={() => setOpen(p.id)} onBlur={() => setOpen(undefined)}
            onClick={() => { onPause(); onSeek(p.at); setHeld(p.id); }} />
        ))}
        {draftAt != null && duration > 0 && (
          <button type="button" className="wave-mark" data-draft style={{ left: pct(draftAt) + "%" }}
            aria-label={`The comment you are writing, at ${clock(draftAt)}`} onClick={() => onSeek(draftAt)} />
        )}
        {shown && (
          <div className={cn("video-card wave-card")} data-voice={shown.note?.voice ? "" : undefined}
            style={{ left: `clamp(min(130px, 50%), ${pct(shown.at)}%, 100% - min(130px, 50%))` }}>
            <div className="video-card-meta">
              {shown.agent ? <><b className="font-medium">{shown.agent}</b> · agent · </> : null}
              {clock(shown.at)}{shown.end != null ? "–" + clock(shown.end) : ""} · {ago(shown.time)} ago
            </div>
            {shown.note && <Playback note={shown.note} onPlay={onPause} className="mb-0.5" />}
            <p>{shown.text || "Shared references"}</p>
          </div>
        )}
      </div>
    </div>
  );
}
