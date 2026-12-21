// Comments on a piece of work, right under it: one line to write in, and what was said below that.
// A comment belongs to the asset it is about, so it shows on that asset in the library and on every board that
// holds it. Only a comment on a board's draft (a take) belongs to the board.
// On a video or a sound the line says the moment it will be pinned to, "Comment at 0:14", and each comment leads with
// its moment. The player draws the same moments as marks on its timeline (VideoPlayer).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Link2, Mic, Send, X } from "lucide-react";
import { toast } from "sonner";
import { create } from "zustand";
import { Button } from "./ui/button";
import { api } from "@/lib/api";
import { ago, playbackClock as clock } from "@/lib/format";
import { hint } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { Playback, sendVoice, VoiceCard } from "./Voice";

export type Note = {
  id: string; time: number; version?: number; ids: string[]; text: string; at?: number;
  tracked?: number; fetchedAt?: number; fetchedBy?: string;
  /** on an asset's comment: the kind of agent that read it, and whether any agent is listening for it */
  fetchedWith?: string | null; watched?: boolean;
  /** a comment he spoke: the text is what was said, and the recording is at /voice/<id> */
  voice?: { seconds: number };
  /** set only on an agent's review note drawn among comments (a timeline mark): the agent's name */
  agent?: string;
};
export type AgentLinkData = { thread: string; title: string; provider: string; error: string | null; url?: string | null };
export const useComments = create<{
  /** the board being looked at: its drafts' comments and its linked agent */
  board: string; notes: Note[]; link?: AgentLinkData | null;
  /** how many comments each commented asset has, for the tiles */
  counts: Record<string, number>;
  /** the asset open large, and its comments */
  item: string; itemNotes: Note[];
  /** voice notes still being written down */
  pending: Note[];
}>(() => ({ board: "", notes: [], counts: {}, item: "", itemNotes: [], pending: [] }));
const provider = (name: string) => (name === "codex" ? "Codex" : name === "Fable" ? "Fable" : "Claude");
export const agentName = (link: AgentLinkData) => provider(link.provider);

export const loadCounts = () =>
  api<{ counts: Record<string, number> }>("/comments").then(({ counts }) => useComments.setState({ counts })).catch(() => {});
export async function loadItemNotes(id: string) {
  if (useComments.getState().item !== id) useComments.setState({ item: id, itemNotes: [] });
  const { notes } = await api<{ notes: Note[] }>("/items/" + id + "/comments").catch(() => ({ notes: [] as Note[] }));
  if (useComments.getState().item === id) useComments.setState({ itemNotes: notes });
}

/** The notes on an asset, or on a draft, with the voice notes still being written down in front. */
export const withPending = (pending: Note[], notes: Note[], item?: string, version?: number) => [
  ...pending.filter((p) => (version != null ? p.version === version : p.version == null && p.ids[0] === item) && !notes.some((n) => n.id === p.id)),
  ...notes,
];
/** Pin a comment to another moment. It moves at once, and back if that did not save. */
export async function moveNote(note: Note, at: number) {
  const put = (at?: number) => useComments.setState((s) => {
    const move = (list: Note[]) => list.map((n) => (n.id === note.id ? { ...n, at } : n));
    return { notes: move(s.notes), itemNotes: move(s.itemNotes) };
  });
  put(at);
  try {
    await api("/comments/move", { method: "POST", body: { id: note.id, at } });
  } catch {
    put(note.at);
    toast.error("That comment didn’t move. Try again.");
  }
}

export function LinkedThread({ link }: { link: AgentLinkData }) {
  const title = link.title || "Untitled thread";
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-muted-foreground">
        <Link2 aria-hidden className="size-[1.1em] text-foreground" />
        <span>Linked to <span className="font-medium text-foreground">{agentName(link)}</span></span>
      </span>
      <span className="min-w-0 font-medium text-foreground [overflow-wrap:anywhere]">
        {link.url ? (
          <a className="underline decoration-foreground/25 underline-offset-4 hover:decoration-current"
            href={link.url} title="Open thread in T3 Code">
            {title}<span className="whitespace-nowrap">&nbsp;<ArrowUpRight aria-hidden className="inline size-[1em]" /></span>
          </a>
        ) : title}
      </span>
    </div>
  );
}

export function Receipt({ note }: { note: Note }) {
  const link = useComments(s => s.link);
  if (!note.tracked) return null;
  const by = note.fetchedWith ? provider(note.fetchedWith) : link && link.thread === note.fetchedBy ? agentName(link) : null;
  // An asset's comment says itself whether an agent is listening. A draft's goes to its board's agent.
  if (!note.fetchedAt) return <span>{(note.watched ?? !!link) ? "Waiting for pickup" : "Saved"}</span>;
  return (
    <span title={new Date(note.fetchedAt).toLocaleString() + " · Retrieved from the comment feed"}>
      {by ? "Picked up by " + by : "Fetched"}
    </span>
  );
}
export const requestId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");
const exact = (t: number) => Math.round(t * 1000) / 1000;

/** The comment being written: its words, the moment it is pinned to, and posting it. It is on the assets in
 *  ids, or with a board and version on that board's draft. Unsent words are kept for this tab, wherever the same
 *  work is commented on. */
export function useDraft(ids: string[], board?: string, version?: number) {
  const key = "comment:" + (version != null ? board + ":" + version : ids.join(","));
  const [saved] = useState<{ text: string; at?: number }>(() =>
    JSON.parse(sessionStorage.getItem(key) || '{"text":""}'),
  );
  const [text, setText] = useState(saved.text);
  const [at, setAt] = useState<number | undefined>(saved.at);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ key: string; id: string } | null>(null);

  function write(value: string, pin: number | undefined) {
    setText(value);
    setAt(pin);
    if (value) sessionStorage.setItem(key, JSON.stringify({ text: value, at: pin }));
    else sessionStorage.removeItem(key);
  }
  /** Resolves true once the comment is on the board. A retry of the same words is the same comment. */
  async function post() {
    if (busy || !text.trim()) return false;
    setBusy(true);
    setError("");
    try {
      const body = { text, at, ids, version };
      const fingerprint = JSON.stringify(body);
      if (request.current?.key !== fingerprint) request.current = { key: fingerprint, id: requestId() };
      const id = request.current.id;
      if (version != null) {
        const { notes } = await api<{ notes: Note[] }>("/boards/" + board + "/review", {
          method: "POST",
          body: { action: "comment", ...body, id },
        });
        if (useComments.getState().board === board) useComments.setState({ notes });
      } else {
        const d = await api<{ counts: Record<string, number>; notes: Note[] }>("/comments", {
          method: "POST",
          body: { text, at, ids, id },
        });
        useComments.setState((s) => ({ counts: d.counts, ...(ids.length === 1 && s.item === ids[0] ? { itemNotes: d.notes } : {}) }));
      }
      request.current = null;
      write("", undefined);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { text, at, busy, error, write, post };
}

type Props = {
  /** what it is on, by name, and the one asset a voice note is about. Without them there is no microphone. */
  title?: string;
  item?: string;
  /** the assets the comment is on */
  ids?: string[];
  /** or a board's draft: the board and the draft's version */
  board?: string;
  version?: number;
  player?: () => HTMLMediaElement | null;
  autoFocus?: boolean;
  /** What the comment is on, where the line does not sit right under it: "3 items", "Take 2 · Draft". */
  about?: string;
  /** Name the agent thread that reads these. A board says so under its title, so only the large view asks. */
  linked?: boolean;
  /** Show this many comments, the newest, with a way to the rest. */
  limit?: number;
  /** Controls at the end of the line's row. */
  actions?: ReactNode;
  /** Told where the comment being written is pinned, so the player can mark it on its timeline. */
  onAt?: (at: number | undefined) => void;
  onDismiss?: () => void;
  onPosted?: () => void;
  /** More to say after a comment's time and receipt, such as the take that addresses it. */
  extra?: (note: Note) => ReactNode;
};

export function Comments({ title, item, board, ids = [], version, player, autoFocus, about, linked, limit, actions, onAt, onDismiss, onPosted, extra }: Props) {
  const { text, at, busy, error, write, post } = useDraft(ids, board, version);
  const [now, setNow] = useState<number>(); // the playhead in whole seconds, for "Comment at 0:14"
  const [all, setAll] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const media = useRef(player);
  media.current = player;

  useEffect(() => {
    const el = media.current?.();
    if (!el) return;
    const tick = () => setNow(Math.floor(el.currentTime));
    tick();
    el.addEventListener("timeupdate", tick);
    el.addEventListener("seeked", tick);
    return () => {
      el.removeEventListener("timeupdate", tick);
      el.removeEventListener("seeked", tick);
    };
  }, []);
  useEffect(() => {
    onAt?.(at);
    return () => onAt?.(undefined);
  }, [at, onAt]);
  const mic = useRef<HTMLButtonElement>(null);
  const [talking, setTalking] = useState(false);
  // V and the microphone share a toggle: pressed again it sends, or cancels while permission is pending.
  const voice = () => {
    if (talking) {
      const send = document.querySelector<HTMLButtonElement>("[data-voice-send]:enabled");
      return send ? send.click() : setTalking(false);
    }
    if (document.fullscreenElement) void document.exitFullscreen(); // the card is outside a fullscreen player
    setTalking(true);
  };
  // The clip runs on without its sound while he talks, so the recording is only him.
  useEffect(() => {
    const el = talking && media.current?.();
    if (!el) return;
    const was = el.muted;
    el.muted = true;
    return () => { el.muted = was; };
  }, [talking]);
  const playPause = () => {
    const el = player?.();
    if (el?.paused) void el.play().catch(() => {});
    else el?.pause();
  };
  // The line grows with what is written, up to a few lines.
  useLayoutEffect(() => {
    const el = field.current!;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [text]);

  function seek(to: number) {
    const el = player?.();
    if (!el) return;
    el.pause();
    el.currentTime = to;
  }
  const playhead = () => {
    const el = player?.();
    return el ? exact(el.currentTime) : undefined;
  };
  async function submit() {
    if (!(await post())) return;
    field.current?.blur();
    onPosted?.();
  }

  const data = useComments();
  const link = board && data.board === board ? data.link : undefined;
  // A draft lists its board's comments on it. One asset lists its own, from anywhere. A selection lists none.
  const notes = onPosted
    ? []
    : version != null
      ? withPending(data.pending, data.board === board ? data.notes.filter((n) => n.version === version) : [], undefined, version)
      : ids.length === 1 ? withPending(data.pending, data.item === ids[0] ? data.itemNotes : [], ids[0]) : [];
  const shown = limit && !all ? notes.slice(0, limit) : notes;
  const moment = (n: Note) => n.at != null && !!player && n.version === version;
  const timed = notes.some(moment);
  const time = at ?? now;
  const placeholder =
    (about ? "Comment on " + about : time != null ? "Comment" : "Add a comment") + (time != null ? " at " + clock(time) : "");
  const moved = at != null && now != null && Math.floor(at) !== now;
  const inBar = "mt-[3px] flex-none";
  return (
    <section aria-label="Comments" className="min-w-0 text-sm">
      <div className="flex items-start gap-3">
        <form
          className="flex min-w-0 flex-1 items-start gap-1 rounded-xs border bg-background pr-1 pl-3 focus-within:border-foreground/60"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <textarea
            ref={field}
            rows={1}
            autoFocus={autoFocus}
            data-comment-box
            aria-label="Add a comment"
            placeholder={placeholder}
            className="peer max-h-32 min-w-0 flex-1 resize-none bg-transparent py-[7px] leading-5 outline-none placeholder:text-muted-foreground focus-visible:outline-none"
            maxLength={4000}
            value={text}
            readOnly={busy}
            onFocus={() => {
              // The line lives outside a fullscreen player. Playback carries on.
              if (player && document.fullscreenElement) void document.exitFullscreen();
            }}
            // The first character pins the comment to where the player is. It keeps playing.
            onChange={(e) => write(e.target.value, e.target.value ? (at ?? playhead()) : undefined)}
            onKeyDown={(e) => {
              // Enter posts. Shift+Enter starts a new line.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
              // Esc leaves the line, so the page's keys work again. What you typed stays.
              if (e.key === "Escape") e.currentTarget.blur();
            }}
          />
          {text && at != null && (
            <button
              type="button"
              {...hint(moved ? "Move to " + clock(now!) : "Pinned to this moment", undefined, "top")}
              className="mt-2 flex-none px-1 font-mono text-xs leading-5 whitespace-nowrap text-muted-foreground tabular-nums hover:text-ink"
              onClick={() => write(text, playhead())}
            >
              at {clock(at)}
            </button>
          )}
          {!text && !autoFocus && <kbd aria-hidden className="mt-[7px] flex-none peer-focus:hidden max-md:hidden">C</kbd>}
          {(text || onDismiss) && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className={inBar}
              disabled={busy}
              aria-label={text ? "Discard comment" : "Close"}
              {...hint(text ? "Discard" : "Close", undefined, "top")}
              onClick={() => {
                if (text) write("", undefined);
                if (text && !onDismiss) field.current?.focus();
                else onDismiss?.();
              }}
            >
              <X />
            </Button>
          )}
          {item && (
            <Button ref={mic} type="button" variant="ghost" size="icon-sm" className={cn(inBar, talking && "text-ink [&>svg]:fill-current")} data-voice-button
              aria-label="Say it instead" aria-haspopup="dialog" aria-expanded={talking} {...hint(talking ? "Send" : "Voice note", "voice", "top")} onClick={voice}>
              <Mic />
            </Button>
          )}
          <Button
            type="submit"
            variant="ghost"
            size="icon-sm"
            className={cn(inBar, text.trim() && "text-ink")}
            disabled={busy || !text.trim()}
            aria-label="Post comment"
            {...hint(busy ? "Posting…" : "Post", "post", "top")}
          >
            <Send />
          </Button>
        </form>
        {actions}
      </div>
      {item && talking && (
        <VoiceCard title={title || "this"} anchor={mic} player={player} onPlayPause={playPause} onAt={(t) => onAt?.(t ?? at)} onClose={() => setTalking(false)}
          onDone={(r) => void sendVoice({ ...r, item, ...(version != null ? { board, version } : {}), id: requestId(), time: Date.now() })} />
      )}
      {error && (
        <p role="alert" className="mt-1.5 text-xs">
          Couldn’t post. {error}
        </p>
      )}
      {linked && link !== undefined && (
        <p className="mt-1.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {link ? (
            <>
              <Link2 aria-hidden className="size-3 flex-none" />
              <span className="truncate">
                {agentName(link)} reads these on its next check
                {" · "}
                {link.url ? (
                  <a className="hover:text-ink hover:underline" href={link.url} title="Open thread in T3 Code">
                    {link.title || "Untitled thread"} <ArrowUpRight aria-hidden className="inline size-[1em]" />
                  </a>
                ) : (
                  link.title || "Untitled thread"
                )}
              </span>
            </>
          ) : (
            "No agent is linked. Comments stay on this board."
          )}
        </p>
      )}
      <ul aria-live="polite" className={cn("grid gap-x-3", timed ? "grid-cols-[auto_minmax(0,1fr)]" : "grid-cols-1")}>
        {shown.map((n) => (
          <li key={n.id} className="col-span-full grid grid-cols-subgrid items-baseline pt-2">
            {timed &&
              (moment(n) ? (
                <button
                  type="button"
                  {...hint("Go to this moment")}
                  className="text-left font-mono text-xs text-muted-foreground tabular-nums hover:text-ink hover:underline"
                  onClick={() => seek(n.at!)}
                >
                  {clock(n.at!)}
                </button>
              ) : (
                <span />
              ))}
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
              {n.text || "Shared references"}
              <span className="ml-2 text-xs whitespace-nowrap text-muted-foreground">
                <Playback note={n} onPlay={() => player?.()?.pause()} className="mr-2 text-ink" />
                {ago(n.time)} ago
                {n.tracked ? <> · <Receipt note={n} /></> : null}
                {n.ids.length > 1 && " · On " + n.ids.length + " items"}
                {extra?.(n) ? <> · {extra(n)}</> : null}
              </span>
            </p>
          </li>
        ))}
      </ul>
      {shown.length < notes.length && (
        <Button variant="word" size="word" className="mt-1 text-xs" onClick={() => setAll(true)}>
          All {notes.length} comments
        </Button>
      )}
    </section>
  );
}
