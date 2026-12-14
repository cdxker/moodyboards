// Voice notes: a comment said out loud. VoiceCard records one, in the same small card a comment is typed in (TileComment),
// and sendVoice hands it to the server, which writes it down and posts it as a comment. Playback hears one again.
import { useEffect, useRef, useState, type RefObject } from "react";
import { Play, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { api } from "@/lib/api";
import { playbackClock as clock } from "@/lib/format";
import { hint } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { requestId, useComments, type Note } from "./Comments";

const MAX_SECONDS = 600;
const BARS = 56;

export interface Recording {
  sound: Blob;
  seconds: number;
  /** where the clip was when he started */
  at?: number;
  /** [seconds into the recording, second of the clip], so each sentence finds its moment */
  track: [number, number][];
}

/** Post a recording. Until it is written down it is a comment that says so, and it survives him scrolling on. */
export async function sendVoice(item: string, r: Recording, id = requestId()): Promise<string | undefined> {
  const note: Note = { id, time: Date.now(), ids: [item], text: "Writing down what you said…", at: r.at };
  useComments.setState((s) => ({ pending: [...s.pending, note] }));
  const form = new FormData();
  form.set("id", id);
  form.set("item", item);
  form.set("sound", r.sound);
  form.set("track", JSON.stringify(r.track));
  if (r.at != null) form.set("at", String(r.at));
  try {
    const d = await api<{ counts: Record<string, number>; notes: Note[] }>("/comments/voice", { method: "POST", body: form });
    useComments.setState((s) => ({ counts: d.counts, ...(s.item === item ? { itemNotes: d.notes } : {}) }));
    return id;
  } catch (e) {
    toast.error("Your voice note didn’t send. " + (e as Error).message, { duration: 60000, action: { label: "Try again", onClick: () => void sendVoice(item, r, id) } });
  } finally {
    useComments.setState((s) => ({ pending: s.pending.filter((n) => n.id !== id) }));
  }
}

const refused = (e: unknown) => {
  const name = (e as DOMException)?.name;
  return name === "NotAllowedError" ? "This page isn’t allowed to use the microphone. Allow it in the browser, then try again."
    : name === "NotFoundError" ? "No microphone found."
    : "The microphone wouldn’t start.";
};

interface CardProps {
  title: string;
  anchor: RefObject<HTMLButtonElement | null>;
  player?: () => HTMLMediaElement | null;
  onAt: (at: number | undefined) => void;
  onPlayPause: () => void;
  onDone: (r: Recording) => void;
  onClose: () => void;
}

/** It records from the moment it opens. Send, Enter or the microphone again ends it. Cancel or Esc throws it away. */
export function VoiceCard({ title, anchor, player, onAt, onPlayPause, onDone, onClose }: CardProps) {
  const [error, setError] = useState("");
  const [at, setAt] = useState<number>();
  const [seconds, setSeconds] = useState<number>(); // unset until the microphone is on
  const [levels, setLevels] = useState<number[]>([]);
  const finish = useRef<(keep: boolean) => void>(onClose);
  const now = useRef({ player, onAt, onDone, onClose });
  now.current = { player, onAt, onDone, onClose };

  useEffect(() => {
    let stream: MediaStream | undefined, context: AudioContext | undefined, recorder: MediaRecorder | undefined, timer = 0, over = false;
    const off = () => {
      window.clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
      void context?.close();
      stream = context = undefined;
    };
    finish.current = () => { over = true; off(); now.current.onClose(); };
    const start = async () => {
      // Browsers only give a page the microphone over https, or on the computer that serves it.
      if (!navigator.mediaDevices) return setError("The browser only allows the microphone on this computer or over https.");
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (over) return off();
        const type = ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
        recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
        context = new AudioContext();
      } catch (e) {
        off();
        return setError(refused(e));
      }
      const ear = context.createAnalyser(), wave = new Float32Array((ear.fftSize = 1024));
      context.createMediaStreamSource(stream).connect(ear);
      const parts: Blob[] = [], track: Recording["track"] = [], began = performance.now();
      const playhead = () => { const el = now.current.player?.(); return el ? Math.round(el.currentTime * 1000) / 1000 : undefined; };
      const pin = playhead();
      setAt(pin);
      now.current.onAt(pin);
      setSeconds(0);
      recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      recorder.start(1000);
      const tick = () => {
        const t = (performance.now() - began) / 1000, where = playhead();
        // Twice a second is as fine as a sentence needs.
        if (where != null && t - (track.at(-1)?.[0] ?? -1) >= 0.5) track.push([Math.round(t * 100) / 100, where]);
        ear.getFloatTimeDomainData(wave);
        const loud = Math.sqrt(wave.reduce((s, x) => s + x * x, 0) / wave.length);
        setSeconds(t);
        setLevels((l) => [...l.slice(1 - BARS), Math.min(1, loud * 6)]);
        if (t > MAX_SECONDS) finish.current(true);
      };
      tick();
      timer = window.setInterval(tick, 80);
      finish.current = (keep) => {
        if (over) return;
        over = true;
        const length = (performance.now() - began) / 1000;
        recorder!.onstop = () => {
          off();
          if (keep && length > 0.6) now.current.onDone({ sound: new Blob(parts, { type: recorder!.mimeType }), seconds: length, at: pin, track });
        };
        recorder!.stop();
        now.current.onAt(undefined);
        now.current.onClose();
      };
    };
    void start();
    // Scrolling on while talking sends what was said: it was about the clip he is leaving.
    return () => { if (recorder && !over) finish.current(true); else { over = true; off(); } };
  }, []);

  const live = seconds != null;
  return (
    <Popover open onOpenChange={(open) => !open && finish.current(false)}>
      <PopoverAnchor virtualRef={anchor as RefObject<HTMLButtonElement>} />
      <PopoverContent
        role="dialog"
        aria-label={"Voice note on " + title}
        data-voice-card
        side="top"
        align="end"
        sideOffset={10}
        collisionPadding={12}
        className="w-80 max-w-[calc(100vw-24px)] rounded-xs border-line-strong p-0 outline-none data-[state=open]:animate-none"
        onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
        onCloseAutoFocus={(e) => e.preventDefault()}
        // A press elsewhere never throws away what he has said.
        onInteractOutside={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.target instanceof HTMLButtonElement || e.metaKey || e.ctrlKey) return;
          const key = e.key.toLowerCase();
          if (key === "enter" || key === "v") finish.current(true);
          else if (key === " ") onPlayPause();
          else return;
          e.preventDefault();
        }}
      >
        {error ? <p role="alert" className="px-3 pt-3 pb-1 text-sm">{error}</p> : (
          <div className="flex h-[84px] items-center gap-3 px-3 pt-2">
            <div aria-hidden className="flex h-10 min-w-0 flex-1 items-center justify-end gap-[2px] overflow-hidden">
              {Array.from({ length: BARS }, (_, i) => levels[levels.length - BARS + i] ?? 0).map((v, i) => (
                <span key={i} className={cn("w-[2px] flex-none rounded-xs", v ? "bg-ink" : "bg-border")} style={{ height: Math.max(2, v * 40) }} />
              ))}
            </div>
            <span role="timer" className="w-9 flex-none text-right font-mono text-xs tabular-nums">{live ? clock(Math.floor(seconds)) : ""}</span>
          </div>
        )}
        <div className="flex items-center justify-end gap-2 px-3 pt-1 pb-3">
          <span aria-live="polite" className="mr-auto font-mono text-xs text-muted-foreground tabular-nums">
            {error ? "" : !live ? "Waiting for the microphone" : at != null ? "at " + clock(Math.floor(at)) : "Listening"}
          </span>
          <Button type="button" size="sm" onClick={() => finish.current(false)}>{error ? "Close" : "Cancel"}</Button>
          {!error && <Button type="button" variant="default" size="sm" disabled={!live} data-voice-send {...hint("Send", "post", "top")} onClick={() => finish.current(true)}>Send</Button>}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Hear a voice note again. */
export function Playback({ note, onPlay, className }: { note: Note; onPlay?: () => void; className?: string }) {
  const sound = useRef<HTMLAudioElement | null>(null);
  const [on, setOn] = useState(false);
  useEffect(() => () => sound.current?.pause(), []);
  if (!note.voice) return null;
  const toggle = () => {
    const el = (sound.current ??= new Audio(`/voice/${note.id}`));
    el.onended = el.onpause = () => setOn(false);
    if (on) return el.pause();
    onPlay?.();
    el.currentTime = 0;
    setOn(true);
    void el.play().catch(() => setOn(false));
  };
  return (
    <button type="button" aria-label={on ? "Stop the voice note" : "Play the voice note"} onMouseDown={(e) => e.preventDefault()} onClick={toggle}
      className={cn("inline-flex items-center gap-1 font-mono text-xs tabular-nums hover:opacity-60 [&_svg]:size-2.5 [&_svg]:fill-current", className)}>
      {on ? <Square /> : <Play />}{clock(Math.max(1, Math.round(note.voice.seconds)))}
    </button>
  );
}
