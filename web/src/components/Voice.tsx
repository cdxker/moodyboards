// Voice notes: a comment said out loud. VoiceCard records one, in the same small card a comment is typed in (TileComment),
// and sendVoice hands it to the server, which writes it down and posts it as a comment. Playback hears one again.
import { useEffect, useRef, useState, type RefObject } from "react";
import { Play, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { api, ApiError } from "@/lib/api";
import { playbackClock as clock } from "@/lib/format";
import { hint } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { protectVoice, removeVoice, saveVoice, unsentVoices, type OutgoingVoice, type Recording } from "@/lib/voice-outbox";
import { useComments, type Note } from "./Comments";

const MAX_SECONDS = 600;
const BARS = 56;

export type { Recording } from "@/lib/voice-outbox";

function download(note: OutgoingVoice) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(note.sound);
  const type = note.sound.type.split(";")[0];
  const ext = type === "audio/mp4" ? "m4a" : type.split("/")[1] || "webm";
  link.download = note.sound instanceof File ? note.sound.name : `voice-${note.id}.${ext}`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

const sending = new Set<string>();
const leaveWarnings = new Map<string, () => void>();

/** Submit only after trying to save a local copy. Never clear it on a timeout,
 * a dropped connection, or a response that doesn't include this voice note. */
export async function sendVoice(note: OutgoingVoice, stored = false): Promise<boolean> {
  const { item, board, version, id, time, at } = note;
  if (sending.has(id)) return false;
  sending.add(id);
  const pending = { id, time, version, ids: board ? [] : [item], text: "Writing down what you said…", at };
  useComments.setState((s) => ({ pending: [...s.pending, pending] }));
  if (!stored) {
    if (!leaveWarnings.has(id)) leaveWarnings.set(id, protectVoice());
    stored = await saveVoice(note).then(() => true, () => false);
  }
  const release = () => {
    leaveWarnings.get(id)?.();
    leaveWarnings.delete(id);
  };
  if (stored) release();
  toast.loading(stored ? "Voice note saved locally. Sending for transcription…" : "Sending voice note. Keep this tab open.", {
    id, duration: Infinity, description: undefined, dismissible: false, action: <button className="underline" onClick={() => download(note)}>Download</button>,
  });
  try {
    const form = new FormData();
    form.set("id", id);
    form.set("item", item);
    if (board) { form.set("board", board); form.set("version", String(version)); }
    form.set("sound", note.sound);
    form.set("track", JSON.stringify(note.track));
    if (at != null) form.set("at", String(at));
    const d = await api<{ counts: Record<string, number>; notes: Note[] }>("/comments/voice", { method: "POST", body: form });
    if (!d.notes.some(n => n.id === id && n.voice)) throw new Error("No receipt from MoodyBoards.");
    release();
    if (stored) await removeVoice(id).catch(() => toast.warning("Sent, but the browser couldn’t clear the local copy."));
    useComments.setState((s) => ({ counts: d.counts, ...(board ? (s.board === board ? { notes: d.notes } : {}) : s.item === item ? { itemNotes: d.notes } : {}) }));
    toast.success("Voice note sent", { id, duration: 3000, action: undefined, description: undefined });
    return true;
  } catch (e) {
    // A 400 is MoodyBoards refusing this note (its draft or item is gone, the recording won't open): a retry gets the
    // same answer, so offer to let it go too, or it comes back on every page open.
    const permanent = e instanceof ApiError && e.status === 400;
    const discard = async () => {
      if (stored && !(await removeVoice(id).then(() => true, () => false))) {
        toast.warning("The browser couldn’t clear the local copy.");
        return;
      }
      release();
      toast.dismiss(id);
    };
    toast.error(stored ? "Voice note saved locally. Send failed." : "Send failed. Keep this tab open.", {
      id, duration: Infinity, dismissible: false, description: (e as Error).message,
      action: <div className="flex gap-2 underline">
        <button onClick={() => void sendVoice(note, stored)}>Retry</button>
        <button onClick={() => download(note)}>Download</button>
        {permanent && <button onClick={() => void discard()}>Discard</button>}
      </div>,
    });
    return false;
  } finally {
    sending.delete(id);
    useComments.setState((s) => ({ pending: s.pending.filter((n) => n.id !== id) }));
  }
}

/** Resume interrupted sends even when Shorts is no longer open. */
export function useVoiceOutbox() {
  useEffect(() => {
    const resume = () => void unsentVoices().then(notes => {
      for (const note of notes) void sendVoice(note, true);
    }).catch(() => {}); // Private browsing may disable IndexedDB.
    resume();
    window.addEventListener("online", resume);
    return () => window.removeEventListener("online", resume);
  }, []);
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

/** Where the browser allows the microphone, for a page it does not: this machine's own address, or https from anywhere else. */
const secure = () => (location.hostname === "moody.localhost" ? "http://127.0.0.1:5230" : "https://moody.cdxker.com") + location.pathname + location.hash;

/** It records from the moment it opens. Send, Enter or the microphone again ends it. Cancel or Esc throws it away.
 *  Drag it by anything but its buttons to see what is under it. */
export function VoiceCard({ title, anchor, player, onAt, onPlayPause, onDone, onClose }: CardProps) {
  const [error, setError] = useState("");
  const [attachment, setAttachment] = useState<File>();
  const unavailable = !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined";
  const [at, setAt] = useState<number>();
  const [seconds, setSeconds] = useState<number>(); // unset until the microphone is on
  const [interrupted, setInterrupted] = useState(false);
  const [levels, setLevels] = useState<number[]>([]);
  const [shift, setShift] = useState({ x: 0, y: 0 });
  const grab = useRef<{ x: number; y: number; box: DOMRect; shift: typeof shift } | null>(null);
  const finish = useRef<(keep: boolean) => void>(onClose);
  const now = useRef({ player, onAt, onDone, onClose });
  now.current = { player, onAt, onDone, onClose };

  useEffect(() => {
    let stream: MediaStream | undefined, context: AudioContext | undefined, recording = false, timer = 0, over = false;
    const off = () => {
      window.clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
      void context?.close();
      stream = context = undefined;
    };
    finish.current = () => { over = true; off(); now.current.onClose(); };
    const start = async () => {
      if (unavailable) return setError("This browser can’t record here.");
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (over) return off();
      const type = ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      context = new AudioContext();
      const ear = context.createAnalyser(), wave = new Float32Array((ear.fftSize = 1024));
      context.createMediaStreamSource(stream).connect(ear);
      const parts: Blob[] = [], track: Recording["track"] = [], began = performance.now();
      const playhead = () => { const el = now.current.player?.(); return el ? Math.round(el.currentTime * 1000) / 1000 : undefined; };
      const pin = playhead();
      recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      // The browser may stop on its own (device removed, interrupted audio
      // session). Listen from the start so Send can still use the captured data.
      let stopped = false, submitted = false, settled = false, fallback = 0;
      const complete = () => {
        if (settled) return;
        settled = true;
        release();
        window.clearTimeout(fallback);
        off();
        if (!submitted) return;
        if (parts.length) {
          now.current.onDone({ sound: new Blob(parts, { type: parts[0].type || recorder.mimeType }), at: pin, track });
        } else {
          toast.error("The microphone returned no audio. Nothing was sent.", { duration: Infinity });
        }
      };
      recorder.onstop = () => {
        stopped = true;
        off();
        if (over) complete();
        else setInterrupted(true);
      };
      recorder.onerror = () => { if (!over) setInterrupted(true); };
      recorder.start(1000);
      const release = protectVoice();
      recording = true;
      setAt(pin);
      now.current.onAt(pin);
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
        window.clearInterval(timer);
        submitted = keep;
        if (keep) {
          // Wait for the final dataavailable event before assembling the Blob.
          // An interrupted recorder can already be inactive with stop still queued.
          if (stopped) complete();
          else fallback = window.setTimeout(complete, 5000);
        }
        if (recorder.state !== "inactive") {
          try { recorder.stop(); } catch { complete(); }
        }
        if (!keep) complete();
        now.current.onAt(undefined);
        now.current.onClose();
      };
    };
    void start().catch((e) => {
      off();
      if (!over) setError(refused(e));
    });
    // Scrolling on while talking sends what was said: it was about the clip he is leaving.
    return () => {
      // After Send, the recorder owns cleanup until the final audio chunk arrives.
      if (over) return;
      if (recording) finish.current(true);
      else { over = true; off(); }
    };
  }, []);

  const live = seconds != null;
  const send = () => {
    if (!attachment) return finish.current(true);
    onDone({ sound: attachment, at, track: [] });
    finish.current(false);
  };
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
        className="w-80 max-w-[calc(100vw-24px)] cursor-grab touch-none rounded-xs border-line-strong p-0 outline-none select-none active:cursor-grabbing data-[state=open]:animate-none"
        style={{ translate: `${shift.x}px ${shift.y}px` }}
        onPointerDown={(e) => {
          if (e.button || (e.target as Element).closest("button, input, a, label")) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          grab.current = { x: e.clientX, y: e.clientY, box: e.currentTarget.getBoundingClientRect(), shift };
        }}
        onPointerMove={(e) => {
          const g = grab.current;
          if (!g) return;
          // It stays whole on the page.
          const within = (d: number, from: number, to: number, size: number) => Math.max(12 - from, Math.min(size - 12 - to, d));
          setShift({ x: g.shift.x + within(e.clientX - g.x, g.box.left, g.box.right, innerWidth), y: g.shift.y + within(e.clientY - g.y, g.box.top, g.box.bottom, innerHeight) });
        }}
        onLostPointerCapture={() => { grab.current = null; }}
        onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
        onCloseAutoFocus={(e) => e.preventDefault()}
        // A press elsewhere never throws away what he has said.
        onInteractOutside={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if ((e.target as HTMLElement).closest("button, input, a") || e.metaKey || e.ctrlKey) return;
          const key = e.key.toLowerCase();
          if (key === "enter") send();
          else if (key === " ") onPlayPause();
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        {error ? (
          <div className="space-y-2 px-3 pt-3 pb-1 text-sm">
            <p role="alert">
              {error} {unavailable && location.protocol === "http:" && (
                <a className="underline" href={secure()}>Open this page where it can</a>
              )}
            </p>
            <label className="block">
              Attach a voice note
              <input type="file" accept="audio/*" capture="user" className="mt-1 block w-full text-xs file:mr-2 file:underline"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && (!file.size || file.size >= 30_000_000)) {
                    e.target.value = "";
                    setAttachment(undefined);
                    toast.error(file.size ? "Choose a recording under 30 MB." : "That recording is empty.");
                    return;
                  }
                  setAttachment(file);
                  setAt(file ? player?.()?.currentTime : undefined);
                }} />
            </label>
          </div>
        ) : (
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
            {error ? "" : !live ? "Waiting for the microphone" : interrupted ? "Recording stopped" : at != null ? "at " + clock(Math.floor(at)) : "Listening"}
          </span>
          <Button type="button" size="sm" onClick={() => finish.current(false)}>{error && !attachment ? "Close" : "Cancel"}</Button>
          {(!error || attachment) && <Button type="button" variant="default" size="sm" disabled={!live && !attachment} data-voice-send {...hint("Send", "post", "top")} onClick={send}>Send</Button>}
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
