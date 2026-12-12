import { useRef, useState } from "react";
import { create } from "zustand";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ago } from "@/lib/format";

export type Note = { id: string; time: number; version?: number; ids: string[]; text: string; at?: number };
export const useComments = create<{ board: string; notes: Note[] }>(() => ({ board: "", notes: [] }));
const clock = (at: number) => Math.floor(at / 60) + ":" + String(Math.floor(at) % 60).padStart(2, "0");
const requestId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");

type Props = {
  board: string;
  ids?: string[];
  version?: number;
  player?: () => HTMLMediaElement | null;
  onPosted?: () => void;
};

export function Comments({ board, ids = [], version, player, onPosted }: Props) {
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
  const data = useComments();
  const notes =
    data.board !== board || onPosted
      ? []
      : data.notes.filter((n) => (version != null ? n.version === version : n.ids.includes(ids[0])));
  function pause() {
    const el = player?.();
    if (!el) return;
    el.pause();
    if (!text) setAt(Math.floor(el.currentTime * 1000) / 1000);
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
      <form
        className={cn(
          "rounded-xs border focus-within:border-foreground/60",
          version != null && "flex items-end",
        )}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Textarea
          aria-label="Add a comment"
          placeholder="Add a comment…"
          rows={version != null ? 1 : undefined}
          className={cn(
            "max-h-36 resize-none rounded-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent",
            version != null ? "min-h-10 min-w-0 flex-1" : "min-h-14",
          )}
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
        <div
          className={cn(
            "flex items-center justify-between gap-2 px-2",
            version != null ? "min-h-10 shrink-0" : "pb-2",
          )}
        >
          <span className="pl-1 text-xs text-muted-foreground">{at != null ? "At " + clock(at) : ""}</span>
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
            <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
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
              <span>{ago(n.time)}</span>
              {n.ids.length > 1 && <span>On {n.ids.length} items</span>}
            </div>
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{n.text || "Shared references"}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
