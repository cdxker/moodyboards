// A player's timeline, with the comments on it: each is a mark hanging under the track at its moment, read by pointing at
// it or tapping it. The library's player and the Shorts feed both draw this one.
import { useEffect, useRef, useState, type RefObject } from "react";
import { ago, playbackClock as clock } from "@/lib/format";
import type { Note } from "./Comments";
import { Playback } from "./Voice";
import "./VideoPlayer.css";

type Props = {
  media: RefObject<HTMLMediaElement | null>;
  duration: number;
  time: number;
  buffer?: number;
  playing: boolean;
  /** Comments on this work. Those with a time show as marks. */
  marks?: Note[];
  /** Where the comment being written will be pinned. */
  draftAt?: number;
  /** A comment to show without being pointed at: the one just posted. */
  show?: string;
  onTime?: (time: number) => void;
};

export function Timeline({ media, duration, time, buffer = 0, playing, marks, draftAt, show, onTime }: Props) {
  const [hover, setHover] = useState<number>();
  const [open, setOpen] = useState<string>(); // the mark being pointed at
  const [held, setHeld] = useState<string>(); // the mark that was clicked or tapped: it stays open until playback resumes
  const root = useRef<HTMLDivElement>(null);
  const leaving = useRef(0);
  const point = (id: string) => { window.clearTimeout(leaving.current); setOpen(id); };
  /** A moment's grace, so the pointer can cross from a mark to the voice note on its card. */
  const leave = () => { window.clearTimeout(leaving.current); leaving.current = window.setTimeout(() => setOpen(undefined), 160); };
  useEffect(() => () => window.clearTimeout(leaving.current), []);
  useEffect(() => { if (playing) setHeld(undefined); }, [playing]);
  useEffect(() => {
    if (!held) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setHeld(undefined); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [held]);

  /** Stop on a comment's moment. */
  function goTo(at: number) {
    media.current!.pause();
    media.current!.currentTime = at;
  }
  const progress = duration ? Math.min(100, (time / duration) * 100) : 0;
  /** The time under the pointer along the timeline. Near a paused playhead it is the exact frame. */
  function timeAt(e: React.MouseEvent<HTMLElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    return !playing && Math.abs(x - progress / 100) * rect.width < 6 ? time : x * duration;
  }
  const pins = duration ? (marks ?? []).filter((n) => n.at != null) : [];
  const shown = pins.find((n) => n.id === (open ?? held ?? show));
  const pct = (at: number) => Math.min(100, (at / duration) * 100);
  return (
    <div ref={root} className="video-seek" onPointerLeave={() => setHover(undefined)}>
      <div className="video-track">
        <div className="video-buffer" style={{ width: (duration ? (buffer / duration) * 100 : 0) + "%" }} />
        <div className="video-played" style={{ width: progress + "%" }} />
      </div>
      {hover != null && duration > 0 && !shown && (
        <div className="video-hint" style={{ left: `clamp(60px, ${(hover / duration) * 100}%, 100% - 60px)` }}>
          <span>{clock(hover, true)}</span>
        </div>
      )}
      {shown && (
        <div key={shown.id} className="video-card" data-voice={shown.voice ? "" : undefined} onPointerEnter={() => point(shown.id)} onPointerLeave={leave} style={{ left: `clamp(min(130px, 50%), ${pct(shown.at!)}%, 100% - min(130px, 50%))` }}>
          <div className="video-card-meta">
            {shown.agent && <><b className="font-medium">{shown.agent}</b> · agent · </>}
            {clock(shown.at!)} · {ago(shown.time)} ago
          </div>
          <Playback note={shown} onPlay={() => media.current?.pause()} className="mb-0.5" />
          <p>{shown.text || "Shared references"}</p>
        </div>
      )}
      <input
        type="range"
        aria-label="Seek"
        aria-valuetext={clock(time) + " of " + clock(duration)}
        min={0}
        max={duration || 1}
        disabled={!duration}
        step="any"
        value={time}
        onPointerMove={(e) => {
          if (e.pointerType !== "touch") setHover(timeAt(e));
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            e.preventDefault();
            media.current!.currentTime = Math.max(0, Math.min(duration, time + (e.key === "ArrowRight" ? 1 : -1)));
          }
        }}
        onChange={(e) => {
          const t = e.target.valueAsNumber;
          media.current!.currentTime = t;
          onTime?.(t);
        }}
      />
      {pins.map((n) => (
        <button
          key={n.id}
          type="button"
          className="video-mark"
          data-agent={n.agent ? "" : undefined}
          style={{ left: pct(n.at!) + "%" }}
          aria-label={`${n.agent ? n.agent + " note" : "Comment"} at ${clock(n.at!)}: ${n.text}`}
          data-open={shown?.id === n.id || undefined}
          onMouseDown={(e) => e.preventDefault()} // keeps the focus off it, so Space still plays
          onPointerEnter={(e) => { if (e.pointerType !== "touch") point(n.id); }}
          onPointerLeave={leave}
          onFocus={() => setOpen(n.id)}
          onBlur={() => setOpen(undefined)}
          onClick={() => { goTo(n.at!); setHeld(n.id); }}
        />
      ))}
      {draftAt != null && duration > 0 && (
        <button
          type="button"
          className="video-mark"
          data-draft
          style={{ left: pct(draftAt) + "%" }}
          aria-label={`The comment you are writing, at ${clock(draftAt)}`}
          onClick={() => goTo(draftAt)}
        />
      )}
    </div>
  );
}
