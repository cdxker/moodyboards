import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Link2 } from "lucide-react";
import { create } from "zustand";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";
import { api } from "@/lib/api";
import { ago, playbackClock } from "@/lib/format";

export type Note = { id: string; time: number; version?: number; ids: string[]; text: string; at?: number; tracked?: number; fetchedAt?: number; fetchedBy?: string };
export type AgentLinkData = { thread: string; title: string; provider: string; error: string | null; url?: string | null };
export const useComments = create<{ board: string; notes: Note[]; link?: AgentLinkData | null }>(() => ({ board: "", notes: [] }));
export const agentName = (link: AgentLinkData) =>
  link.provider === "codex" ? "Codex" : link.provider === "Fable" ? "Fable" : "Claude";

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
  const by = link && link.thread === note.fetchedBy ? agentName(link) : null;
  if (!note.fetchedAt) return <span>{link ? "Waiting for pickup" : "Saved to board"}</span>;
  return (
    <span title={new Date(note.fetchedAt).toLocaleString() + " · Retrieved from the comment feed"}>
      {by ? "Picked up by " + by : "Fetched"} · {Date.now() - note.fetchedAt < 60000 ? "just now" : ago(note.fetchedAt) + " ago"}
    </span>
  );
}
const clock = (at: number) => playbackClock(at, true);
const requestId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");

type Props = {
  board: string;
  ids?: string[];
  version?: number;
  player?: () => HTMLMediaElement | null;
  autoFocus?: boolean;
  focusAt?: { at: number };
  onDismiss?: () => void;
  onPosted?: () => void;
};

export function Comments({ board, ids = [], version, player, autoFocus, focusAt, onDismiss, onPosted }: Props) {
  // Keep unsent words and their original playback position while browsing other media.
  const key = "comment:" + board + ":" + (version ?? ids.join(","));
  const [draft] = useState<{ text: string; at?: number }>(() =>
    JSON.parse(sessionStorage.getItem(key) || '{"text":""}'),
  );
  const [text, write] = useState(draft.text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [at, setAt] = useState<number | undefined>(draft.at);
  const request = useRef<{ key: string; id: string } | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!focusAt) return;
    field.current?.focus({ preventScroll: true });
    field.current?.form?.scrollIntoView({ block: "nearest" });
    // A deliberate timeline pick can reposition an existing draft. Ordinary
    // playback and refocusing the field leave its timestamp alone.
    const next = Math.round(focusAt.at * 1000) / 1000;
    setAt(next);
    const saved = sessionStorage.getItem(key);
    if (saved) sessionStorage.setItem(key, JSON.stringify({ ...JSON.parse(saved), at: next }));
  }, [focusAt, key]);
  const data = useComments();
  const link = data.board === board ? data.link : undefined;
  const notes =
    data.board !== board || onPosted
      ? []
      : data.notes.filter((n) => (version != null ? n.version === version : n.ids.includes(ids[0])));
  function pause() {
    const el = player?.();
    if (!el) return;
    el.pause();
    if (!text && (!focusAt || at == null)) setAt(Math.round(el.currentTime * 1000) / 1000);
  }
  async function submit() {
    if (busy || !text.trim()) return;
    setBusy(true);
    setError("");
    try {
      const body = { action: "comment", text, at, ids, version };
      const fingerprint = JSON.stringify(body);
      if (request.current?.key !== fingerprint) request.current = { key: fingerprint, id: requestId() };
      const { notes } = await api<{ notes: Note[] }>("/boards/" + board + "/review", {
        method: "POST",
        body: { ...body, id: request.current.id },
      });
      if (useComments.getState().board === board) useComments.setState({ notes });
      request.current = null;
      sessionStorage.removeItem(key);
      write("");
      setAt(undefined);
      onPosted?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Comments" className="my-3 min-w-0 text-sm">
      {link !== undefined && (
        <div className="mb-2 space-y-1.5">
          {link && <LinkedThread link={link} />}
          <p className="text-xs text-muted-foreground">
            {link ? `${agentName(link)} can pick this up on its next check.` : "Comments stay on this board. No thread linked."}
          </p>
        </div>
      )}
      <form
        className="rounded-xs border focus-within:border-foreground/60"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Textarea
          ref={field}
          autoFocus={autoFocus}
          aria-label="Add a comment"
          placeholder="Add a comment…"
          className="max-h-36 min-h-14 resize-none rounded-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
          maxLength={4000}
          value={text}
          readOnly={busy}
          onFocus={pause}
          onClick={pause}
          onChange={(e) => {
            const value = e.target.value;
            write(value);
            if (value) sessionStorage.setItem(key, JSON.stringify({ text: value, at }));
            else sessionStorage.removeItem(key);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void submit();
            }
          }}
        />
        <div className="flex items-center justify-between gap-2 px-2 pb-2">
          <span className="pl-1 text-xs text-muted-foreground">{at != null ? "At " + clock(at) : ""}</span>
          {onDismiss && <Button type="button" size="sm" variant="ghost" className="ml-auto"
            disabled={busy} onClick={onDismiss}>Close</Button>}
          <Button size="sm" variant="default" type="submit" disabled={busy || !text.trim()}>
            {busy ? "Posting…" : "Comment"}
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="mt-2">
          {error}
        </p>
      )}
      <div aria-live="polite" className="max-h-52 overflow-auto">
        {notes.map((n) => (
          <article key={n.id} className="mt-3 border-b pb-3 last:border-0">
            <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              {n.at != null && player && n.version === version && (
                <button
                  className="font-mono text-foreground underline underline-offset-2"
                  type="button"
                  onClick={() => {
                    const el = player();
                    if (el) {
                      el.pause();
                      el.currentTime = n.at!;
                      if (!text) setAt(n.at);
                    }
                  }}
                >
                  {clock(n.at)}
                </button>
              )}
              <span>{ago(n.time)} ago</span>
              <Receipt note={n} />
              {n.ids.length > 1 && <span>On {n.ids.length} items</span>}
            </div>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{n.text || "Shared references"}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
