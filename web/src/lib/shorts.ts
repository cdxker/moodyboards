// Shorts on the client: the queue, and the stopwatch that measures each viewing (shorts.mjs stores it).
import { create } from "zustand";
import { api } from "./api";
import { prefs } from "./store";
import type { Kind } from "./types";

export interface Short {
  id: number;
  /** the piece in the library, which holds the comments */
  item: string;
  media: string;
  kind: Kind;
  title: string;
  agent: string;
  project: string | null;
  /** the description under the clip */
  note: string;
  take: number;
  reaction: number;
  body: string | null;
  /** the file's extension, null for a poem */
  ext: string | null;
  w?: number | null;
  h?: number | null;
}

export interface ShortReport extends Short {
  comments: { text: string; at: number | null }[];
  thread: string | null;
  revises: number | null;
  submitted_at: number;
  status: "waiting" | "reviewed" | "replaced";
  /** waiting once more, after he had finished it */
  again: boolean;
  reaction_at: number | null;
  duration: number | null;
  /** seconds */
  watch: number;
  /** 0 to 1, null for an image or poem */
  seen: number | null;
  loops: number;
  /** the second he moved on, null if it had played to the end */
  exitAt: number | null;
  /** milliseconds watched in each second of the clip */
  seconds: number[];
  verdict: string;
  views: { id: string; started_at: number; watch_ms: number; sound_ms: number; loops: number; pauses: number; exit: Exit | null; exit_at: number | null; failed: number }[];
}

export type Exit = "next" | "prev" | "auto" | "slop" | "left";

export const useShorts = create<{ waiting: number; /** move on by itself when a clip ends */ auto: boolean }>(() => ({ waiting: 0, auto: prefs.get("shortsAuto", false) }));
export const toggleAuto = () => {
  const auto = !useShorts.getState().auto;
  prefs.set("shortsAuto", auto);
  useShorts.setState({ auto });
};
export const loadQueue = async () => {
  const list = await api<Short[]>("/shorts");
  useShorts.setState({ waiting: list.length });
  return list;
};
/** What a downloaded clip is called. */
export const downloadName = (s: Short) => s.title + (s.take > 1 ? ` (take ${s.take})` : "") + s.ext;
/** Put everything he has finished back in the feed. Given the ids that came back, take those out again. */
export async function requeue(undo?: number[]) {
  const { ids, waiting } = await api<{ ids: number[]; waiting: number }>("/shorts/requeue", { method: "POST", body: { undo } });
  useShorts.setState({ waiting });
  return ids;
}
export const loadWaiting = () => void loadQueue().catch(() => {});

/** The open feed's actions, for the keyboard. */
export const shortsKeys: { current: Record<"next" | "prev" | "like" | "slop" | "play" | "mute" | "auto" | "comment" | "voice", () => void> | null } = { current: null };

export async function sendReaction(id: number, reaction: number, at: number | null) {
  useShorts.setState(await api<{ waiting: number }>(`/shorts/${id}/reaction`, { method: "POST", body: { reaction, at } }));
}

const TICK = 200;
/** Stop the clock when nothing has been touched for this long, so a clip left looping is not an hour of interest. */
const IDLE = 180_000;
let touched = Date.now();
for (const type of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"]) window.addEventListener(type, () => { touched = Date.now(); }, { passive: true, capture: true });

/** One viewing of one short. Time counts only while it is on screen and, for a video or sound, actually playing. */
export class Viewing {
  private id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  private n = 0;
  private startedAt = Date.now();
  private watchMs = 0;
  private soundMs = 0;
  private seconds: number[] = [];
  private exitAt: number | null = null;
  private last = performance.now();
  private timer: number;
  private sentAt = 0;
  private done = false;
  private loopedAt = 0;
  loops = 0;
  pauses = 0;
  /** He is writing or saying a comment: the clip runs on underneath, and that is not interest in it. */
  writing = false;
  failed = false;

  /** The player is the one on screen when the viewing starts: by the time it ends, the next clip's has taken its place. */
  constructor(private short: Short, private player: HTMLMediaElement | null) {
    this.timer = window.setInterval(() => this.tick(), TICK);
    document.addEventListener("visibilitychange", this.onHide);
    window.addEventListener("pagehide", this.onLeave);
  }
  get position() { return this.player?.currentTime ?? this.watchMs / 1000; }

  /** The clip reached its end. Skipping there along the timeline is not a full play. */
  ended() {
    if (this.watchMs - this.loopedAt > (this.player?.duration || 0) * 800) this.loops++;
    this.loopedAt = this.watchMs;
  }

  private tick() {
    const now = performance.now(), ms = Math.min(now - this.last, 1000), el = this.player;
    this.last = now;
    if (document.hidden || this.writing) return;
    if (Date.now() - touched > Math.max(IDLE, (el?.duration || 0) * 2000)) { el?.pause(); return; }
    if (el && (el.paused || el.ended || el.readyState < 3)) return;
    this.watchMs += ms;
    if (el) {
      if (!el.muted) this.soundMs += ms;
      const at = Math.floor(el.currentTime);
      this.seconds[at] = (this.seconds[at] || 0) + ms;
    }
    if (this.watchMs - this.sentAt > 5000) this.send(null);
  }
  private onHide = () => { if (document.hidden) this.send("left"); };
  private onLeave = () => this.send("left");

  private send(exit: Exit | null) {
    if (exit === "left" && this.watchMs < 300) return;
    this.sentAt = this.watchMs;
    const duration = this.player?.duration;
    const body = {
      id: this.id, n: ++this.n, startedAt: this.startedAt, duration: duration && Number.isFinite(duration) ? duration : null,
      watchMs: this.watchMs, soundMs: this.soundMs, loops: this.loops, pauses: this.pauses, failed: this.failed,
      seconds: Array.from(this.seconds, (ms) => Math.round(ms || 0)), exit, exitAt: exit ? (this.exitAt ?? this.position) : null,
    };
    const post = (retry: boolean): Promise<void> =>
      api<{ waiting: number }>(`/shorts/${this.short.id}/view`, { method: "POST", body, keepalive: !!exit && body.seconds.length < 5000 })
        .then((r) => useShorts.setState(r))
        .catch(() => { if (retry) window.setTimeout(() => void post(false), 4000); });
    void post(!!exit);
  }
  finish(exit: Exit) {
    if (this.done) return;
    this.done = true;
    this.tick();
    window.clearInterval(this.timer);
    document.removeEventListener("visibilitychange", this.onHide);
    window.removeEventListener("pagehide", this.onLeave);
    this.send(exit);
  }
}
