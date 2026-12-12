import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, ChevronDown, ChevronUp, Copy, History, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Textarea } from "./ui/textarea";
import { Comments, useComments, type Note } from "./Comments";
import { api, fileUrl, thumbUrl } from "@/lib/api";
import { useMoody, showHistory, renderBoard } from "@/lib/store";
import type { Item } from "@/lib/types";

type Version = Pick<Item, "id" | "title" | "kind"> & {
  version: number;
  time: number;
  stage: string;
  take: number;
};
type Data = {
  link: { thread: string; title: string; provider: string; error: string | null } | null;
  versions: Version[];
  notes: Note[];
  history: Item[];
  lastPoll: number | null;
};
const word = { variant: "word", size: "word" } as const;
const label = (v: Version) => "Take " + v.take + " · " + v.stage;
const date = (ms: number) =>
  new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

function AgentLink({
  board,
  link,
  lastPoll,
}: {
  board: string;
  link: Data["link"];
  lastPoll: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const skill = useRef<HTMLTextAreaElement>(null);
  const host = "http://127.0.0.1:" + (location.port || "5230");
  const instructions = [
    "Follow MoodyBoards board " + board + " while you work.",
    "Use watch_board on " +
      host +
      '/mcp with board "' +
      board +
      '" and after 0. ' +
      (!link
        ? "Include your own local T3 thread UUID as thread on the first call to capture media in History if available. "
        : "") +
      "Keep the returned after cursor. Check for new comments between edits and before expensive renders. While waiting use waitSeconds 20 and repeat with the new cursor.",
    "If MCP is unavailable, poll " +
      host +
      "/api/boards/" +
      board +
      "/comments?after=0 and replace 0 with the returned cursor.",
    "Inspect the referenced files at the indicated times. Use comments as creative direction. Publish an early playable draft with add_item and publish_result. Use a new take for a substantial change and sameTake for an export of the same edit.",
  ].join("\n\n");
  async function copy() {
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(instructions);
      else {
        const container = skill.current?.closest("details");
        const wasOpen = container?.open;
        if (container) container.open = true;
        skill.current?.select();
        if (!document.execCommand("copy")) throw new Error();
        if (container && !wasOpen) container.open = false;
      }
      toast.success("Agent instructions copied");
    } catch {
      skill.current?.closest("details")?.setAttribute("open", "");
      skill.current?.select();
      toast("Select and copy the instructions below.");
    }
  }
  async function unlink() {
    try {
      await api("/boards/" + board + "/review", {
        method: "POST",
        body: { action: "connect", thread: null },
      });
      showHistory(null);
      setOpen(false);
      window.dispatchEvent(new Event("moody-refresh"));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        {...word}
        className="ml-auto"
        onClick={() => {
          setConfirm(false);
          setOpen(true);
        }}
      >
        <Link2 />
        Link to agent
      </Button>
      <DialogContent className="max-h-[88vh] overflow-y-auto rounded-xs">
        <DialogTitle>Link to agent</DialogTitle>
        <DialogDescription>
          Paste these instructions into Codex, Claude or Fable once. The agent checks for comments as it
          works. Posting a comment never starts a turn.
        </DialogDescription>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{lastPoll ? "Last checked " + date(lastPoll) : "No recent comment checks"}</span>
          <Button variant="default" onClick={copy}>
            <Copy />
            Copy skill
          </Button>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer">Agent instructions</summary>
          <Textarea ref={skill} className="mt-2 max-h-52 text-sm" readOnly value={instructions} />
        </details>
        {link && (
          <div className="border-t pt-3 text-sm">
            <p>
              Capturing media from{" "}
              {link.provider === "codex" ? "Codex" : link.provider === "Fable" ? "Fable" : "Claude"} ·{" "}
              {link.title}
            </p>
            {confirm ? (
              <>
                <p className="my-2">
                  Stopping capture clears this History. Saved items, drafts and comments stay on the board.
                </p>
                <Button onClick={unlink}>Stop and clear history</Button>{" "}
                <Button onClick={() => setConfirm(false)}>Cancel</Button>
              </>
            ) : (
              <Button {...word} onClick={() => setConfirm(true)}>
                Stop capture…
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Player({
  board,
  current,
  prior,
  controls,
}: {
  board: string;
  current: Version;
  prior?: Version;
  controls?: React.ReactNode;
}) {
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const other = useRef<HTMLVideoElement>(null);
  const detail = useMoody((s) => s.detail?.id);
  useEffect(() => {
    if (detail) player.current?.pause();
  }, [detail]);
  function sync() {
    const a = player.current,
      b = other.current;
    if (!a || !b || !Number.isFinite(b.duration)) return;
    if (Math.abs(Math.min(a.currentTime, b.duration) - b.currentTime) > 0.06)
      b.currentTime = Math.min(a.currentTime, b.duration);
    if (a.paused || a.currentTime >= b.duration) b.pause();
    else if (b.paused) void b.play().catch(() => {});
  }
  const key = "position:" + board + ":" + current.version;
  function remember() {
    if (player.current) sessionStorage.setItem(key, String(player.current.currentTime));
  }
  function resume() {
    const t = Number(sessionStorage.getItem(key));
    if (player.current && t > 0 && t < player.current.duration) player.current.currentTime = t;
  }
  return (
    <div
      className={
        prior
          ? "grid grid-cols-1 gap-4 md:grid-cols-2"
          : "grid items-center gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]"
      }
    >
      <div className="min-w-0">
        {prior && (
          <p className="mb-2 text-sm">
            {label(current)} · {current.title}
          </p>
        )}
        {current.kind === "image" ? (
          <img
            src={fileUrl(current.id)}
            className="mx-auto max-h-[50vh] object-contain"
            alt={current.title || "Draft"}
          />
        ) : current.kind === "video" ? (
          <video
            ref={player}
            className="aspect-video max-h-[52vh] w-full bg-black object-contain"
            playsInline
            controls
            preload="metadata"
            poster={thumbUrl(current.id)}
            src={fileUrl(current.id)}
            onLoadedMetadata={resume}
            onTimeUpdate={sync}
            onSeeked={() => {
              remember();
              sync();
            }}
            onPlay={sync}
            onPause={() => {
              remember();
              sync();
            }}
          />
        ) : (
          <audio
            ref={player}
            className="w-full"
            controls
            src={fileUrl(current.id)}
            onLoadedMetadata={resume}
            onPause={remember}
            onSeeked={remember}
          />
        )}
      </div>
      {prior && (
        <div>
          <p className="mb-2 text-sm">
            {label(prior)} · {prior.title}
          </p>
          {prior.kind === "video" ? (
            <video
              key={prior.id}
              ref={other}
              playsInline
              muted
              onLoadedMetadata={sync}
              className="aspect-video max-h-[52vh] w-full bg-black object-contain"
              poster={thumbUrl(prior.id)}
              src={fileUrl(prior.id)}
            />
          ) : (
            <img alt="Other take" src={fileUrl(prior.id)} className="mx-auto max-h-[50vh] object-contain" />
          )}
        </div>
      )}
      <div className="min-w-0">
        {controls}
        {!prior && <h2 className="font-serif text-3xl tracking-tight">{current.title}</h2>}
        {prior && <p className="text-sm">Comment on {label(current)}</p>}
        <Comments board={board} version={current.version} player={() => player.current} />
      </div>
    </div>
  );
}

export function Review({ board }: { board: string }) {
  const [data, setData] = useState<Data>({
    link: null,
    versions: [],
    notes: [],
    history: [],
    lastPoll: null,
  });
  const [chosen, choose] = useState<number>();
  const [compareId, compare] = useState<number>();
  const [collapsed, collapse] = useState(false);
  const [lastSeen, mark] = useState(() => Number(localStorage.getItem("review:" + board) || 0));
  const [watching, setWatching] = useState<number>();
  const panel = useRef<HTMLDivElement>(null);
  const showing = useMoody((s) => s.historyItems);
  const { link, versions, history, lastPoll } = data;
  const latest = versions[0];
  const current = versions.find((v) => v.version === (showing ? chosen : watching)) || latest;
  const alternatives = versions.filter(
    (v, i) =>
      v.take !== current?.take &&
      v.kind === current?.kind &&
      versions.findIndex((x) => x.take === v.take && x.kind === v.kind) === i,
  );
  const prior = showing ? alternatives.find((v) => v.version === compareId) : undefined;
  const fresh = showing
    ? Math.max(0, history.length - showing.length)
    : lastSeen
      ? history.filter((i) => i.created_at > lastSeen).length
      : 0;
  useEffect(() => {
    let active = true;
    useComments.setState({ board, notes: [] });
    async function update() {
      try {
        const d = await api<Data>("/boards/" + board + "/review");
        if (!active) return;
        setData(d);
        setWatching((prev) => prev ?? d.versions[0]?.version);
        const now = useComments.getState();
        if (now.board === board && d.notes.length >= now.notes.length)
          useComments.setState({ notes: d.notes });
        const items = useMoody.getState().historyItems;
        if (items && !items.length && d.history.length) showHistory(d.history);
      } catch (e) {
        if (active) toast.error((e as Error).message);
      }
    }
    void update();
    const timer = setInterval(() => {
      if (!document.hidden) void update();
    }, 8000);
    window.addEventListener("moody-refresh", update);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("moody-refresh", update);
    };
  }, [board]);
  function pause() {
    panel.current?.querySelector<HTMLMediaElement>("video,audio")?.pause();
  }
  function viewHistory() {
    pause();
    showHistory(history);
    const newest = history[0]?.created_at || 0;
    mark(newest);
    localStorage.setItem("review:" + board, String(newest));
  }
  return (
    <div ref={panel} className="mb-5">
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-1">
        {(link || latest || showing) && (
          <div role="group" aria-label="Board view" className="flex items-center gap-5">
            <Button
              {...word}
              aria-pressed={!showing}
              onClick={() => {
                if (showing) {
                  pause();
                  showHistory(null);
                  void renderBoard(board);
                }
              }}
            >
              Board
            </Button>
            <Button {...word} aria-pressed={!!showing} onClick={viewHistory}>
              <History />
              History <span className="text-xs tabular-nums">{history.length || ""}</span>
            </Button>
            {fresh > 0 && (
              <Button size="xs" onClick={viewHistory}>
                {fresh} new
              </Button>
            )}
          </div>
        )}
        <AgentLink board={board} link={link} lastPoll={lastPoll} />
      </div>
      {link?.error && (
        <p role="status" className="mb-3 text-sm">
          {link.error}
        </p>
      )}
      {latest && !showing && (
        <div className="mb-6 border-b pb-4">
          {collapsed && (
            <button
              type="button"
              className="flex w-full items-center justify-between gap-4 text-sm"
              aria-label="Show player"
              aria-expanded={false}
              onClick={() => collapse(false)}
            >
              <span className="truncate font-medium">{current.title}</span>
              <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
                <ChevronDown className="size-4" />
                Show player
              </span>
            </button>
          )}
          <div hidden={collapsed}>
            <Player
              key={current.version}
              board={board}
              current={current}
              controls={
                <>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 text-sm text-muted-foreground">
                    <span>
                      {label(current)} · {date(current.time)}
                    </span>
                    <Button
                      {...word}
                      aria-expanded
                      onClick={() => {
                        pause();
                        collapse(true);
                      }}
                    >
                      <ChevronUp />
                      Hide player
                    </Button>
                  </div>
                  {latest.version !== current.version && (
                    <Button className="mb-2" size="sm" onClick={() => setWatching(latest.version)}>
                      View latest draft
                    </Button>
                  )}
                </>
              }
            />
          </div>
        </div>
      )}
      {showing && (
        <>
          {versions.length > 1 && (
            <div className="mb-5 border-b pb-3">
              <div className="flex flex-wrap items-center gap-4 text-sm">
                <select
                  className="max-w-full bg-background py-1"
                  aria-label="Draft history"
                  value={chosen ?? ""}
                  onChange={(e) => {
                    pause();
                    choose(Number(e.target.value) || undefined);
                    compare(undefined);
                  }}
                >
                  <option value="">View drafts ({versions.length})</option>
                  {versions.map((v) => (
                    <option key={v.version} value={v.version}>
                      {label(v)} · {date(v.time)} · {v.title}
                    </option>
                  ))}
                </select>
                {!!alternatives.length && current.kind !== "audio" && (
                  <Button
                    {...word}
                    onClick={() => {
                      choose(current.version);
                      compare(prior ? undefined : alternatives[0].version);
                    }}
                  >
                    <ArrowLeftRight />
                    {prior ? "Close comparison" : "Compare takes"}
                  </Button>
                )}
                {prior && alternatives.length > 1 && (
                  <select
                    aria-label="Compare with"
                    className="max-w-full bg-background"
                    value={prior.version}
                    onChange={(e) => compare(Number(e.target.value))}
                  >
                    {alternatives.map((v) => (
                      <option key={v.version} value={v.version}>
                        {label(v)} · {v.title}
                      </option>
                    ))}
                  </select>
                )}
                {chosen && (
                  <Button
                    {...word}
                    className="ml-auto"
                    onClick={() => {
                      choose(undefined);
                      compare(undefined);
                    }}
                  >
                    Hide drafts
                  </Button>
                )}
              </div>
              {chosen && (
                <div className="mt-3">
                  <Player key={current.version} board={board} current={current} prior={prior} />
                </div>
              )}
            </div>
          )}
          <p className="text-sm text-muted-foreground">Media the agent and its helpers viewed</p>
        </>
      )}
    </div>
  );
}
