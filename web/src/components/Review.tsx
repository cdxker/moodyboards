import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, ChevronDown, ChevronUp, Copy, History, Link2, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { VideoPlayer } from "./VideoPlayer";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Textarea } from "./ui/textarea";
import { agentName, Comments, Receipt, useComments, type AgentLinkData, type Note } from "./Comments";
import { ago } from "@/lib/format";
import { api, fileUrl, thumbUrl } from "@/lib/api";
import { useMoody, showHistory, renderBoard, openDetail, positionKey } from "@/lib/store";
import type { Item } from "@/lib/types";

type Version = Pick<Item, "id" | "kind"> & {
  version: number;
  time: number;
  stage: string;
  take: number;
};
type Data = {
  link: AgentLinkData | null;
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
  const notes = useComments(s => s.notes);
  const ready = useComments(s => s.board === board && s.link !== undefined);
  const fetched = notes.filter(n => n.fetchedAt).length;
  const waiting = notes.filter(n => n.tracked && !n.fetchedAt).length;
  const lastCheck = lastPoll ? "Feed checked " + (Date.now() - lastPoll < 60000 ? "just now" : ago(lastPoll) + " ago") : "No checks yet";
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
        ? "Include your own local T3 thread UUID as thread on each call to capture media in History and identify your comment pickups. "
        : "If you are the linked thread, include your own thread UUID as thread on each call to identify comment pickups. ") +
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
  if (!ready) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        {...word}
        className="ml-auto h-auto min-w-0 max-w-full flex-wrap justify-end gap-x-2 gap-y-1 py-1"
        title={link?.title}
        onClick={() => {
          setConfirm(false);
          setOpen(true);
        }}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <Link2 />
          {link ? (
            <>
              <span className="text-foreground">{agentName(link)} linked</span>
              <span className="min-w-0 truncate">· {link.title}</span>
            </>
          ) : "Link to agent"}
        </span>
        {(link || lastPoll) && (
          <span className="text-xs">
            {waiting > 0 ? `${waiting} waiting · ` : fetched > 0 ? `${fetched} fetched · ` : ""}
            {lastCheck}
          </span>
        )}
      </Button>
      <DialogContent className="max-h-[88vh] overflow-y-auto rounded-xs">
        <DialogTitle>{link ? agentName(link) + " linked" : "Link to agent"}</DialogTitle>
        {link && (link.url ? <a className="text-sm underline underline-offset-4" href={link.url}>{link.title} ↗</a>
          : <p className="text-sm">{link.title}</p>)}
        <DialogDescription>
          {link ? "This thread supplies the media in History. " : "Paste the instructions into Codex, Claude or Fable. "}
          Comments go to the board’s feed. The agent checks between tasks. Posting won’t start or interrupt a turn.
        </DialogDescription>
        {(link || lastPoll) && <div className="border-y py-3 text-sm">
          <p>{fetched} fetched · {waiting} waiting for pickup</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Fetched means a reader retrieved the comment. A name appears when the reader identifies the linked thread.
            Only the agent can confirm what it changed.
          </p>
        </div>}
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

function Player({ board, current, prior }: { board: string; current: Version; prior?: Version }) {
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const other = useRef<HTMLVideoElement>(null);
  const [comment, setComment] = useState<{ at: number }>();
  const detail = useMoody((s) => s.detail?.id);
  const notes = useComments((s) => s.notes).filter((n) => n.version === current.version);
  const count = notes.length;
  const key = positionKey(board, current.version);
  function inspect() {
    player.current?.pause();
    remember();
    void openDetail(current.id, undefined, current.version);
  }
  useEffect(() => {
    if (detail) player.current?.pause();
    else if (player.current?.readyState) resume();
  }, [detail, key]);
  useEffect(() => setComment(undefined), [!!prior]);
  function sync() {
    const a = player.current,
      b = other.current;
    if (!a || !b || !Number.isFinite(b.duration)) return;
    if (b.playbackRate !== a.playbackRate) b.playbackRate = a.playbackRate;
    if (Math.abs(Math.min(a.currentTime, b.duration) - b.currentTime) > 0.06)
      b.currentTime = Math.min(a.currentTime, b.duration);
    if (a.paused || a.currentTime >= b.duration) b.pause();
    else if (b.paused) void b.play().catch(() => {});
  }
  function remember() {
    if (player.current) sessionStorage.setItem(key, String(player.current.currentTime));
  }
  function resume() {
    const t = Number(sessionStorage.getItem(key));
    if (player.current && t >= 0 && t <= player.current.duration && player.current.currentTime !== t)
      player.current.currentTime = t;
  }
  return (
    <div className={prior ? "grid grid-cols-1 gap-4 md:grid-cols-2" : undefined}>
      <div className="min-w-0">
        {prior && <p className="mb-2 text-sm">{label(current)}</p>}
        {current.kind === "image" ? (
          <button
            type="button"
            disabled={!!prior}
            className="block w-full enabled:cursor-zoom-in"
            onClick={inspect}
            aria-label="Open image details"
          >
            <img src={fileUrl(current.id)} className="mx-auto max-h-[65svh] object-contain" alt="" />
          </button>
        ) : current.kind === "video" ? (
          <VideoPlayer id={current.id} media={player} onReady={resume} onRemember={remember} onSync={sync}
            onComment={(at) => setComment({ at })} />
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
          <p className="mb-2 text-sm">{label(prior)}</p>
          {prior.kind === "video" ? (
            <video
              key={prior.id}
              ref={other}
              playsInline
              muted
              onLoadedMetadata={sync}
              className="aspect-video max-h-[65svh] w-full bg-black object-contain"
              poster={thumbUrl(prior.id)}
              src={fileUrl(prior.id)}
            />
          ) : (
            <img alt="Other take" src={fileUrl(prior.id)} className="mx-auto max-h-[65svh] object-contain" />
          )}
        </div>
      )}
      {prior ? (
        <div className="min-w-0 md:col-span-2">
          <p className="text-sm">Comment on {label(current)}</p>
          <Comments board={board} version={current.version} player={() => player.current} focusAt={comment} />
        </div>
      ) : comment ? (
        <Comments board={board} version={current.version} player={() => player.current} focusAt={comment}
          onDismiss={() => setComment(undefined)}
          onPosted={() => setComment(undefined)} />
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-x-3">
          <Button {...word} onClick={inspect} aria-haspopup="dialog">
            <MessageSquare /> Details &amp; comments {count || ""}
          </Button>
          <span role="status" className="text-xs text-muted-foreground">
            {notes[0]?.tracked ? <Receipt note={notes[0]} /> : null}
          </span>
        </div>
      )}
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
  const title = useMoody((s) => s.boards.find((b) => b.id === board)?.name ?? s.boardData?.name);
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
    useComments.setState({ board, notes: [], link: undefined });
    async function update() {
      try {
        const d = await api<Data>("/boards/" + board + "/review");
        if (!active) return;
        setData(d);
        setWatching((prev) => prev ?? d.versions[0]?.version);
        const now = useComments.getState();
        if (now.board === board && d.notes.length >= now.notes.length)
          useComments.setState({ notes: d.notes, link: d.link });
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
      <header className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-1">
        <h1 className="min-w-0 text-xl font-medium tracking-tight [overflow-wrap:anywhere]">{title}</h1>
        <AgentLink board={board} link={link} lastPoll={lastPoll} />
      </header>
      {(link || latest || showing) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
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
          {latest && !showing && (
            <Button
              {...word}
              aria-expanded={!collapsed}
              onClick={() => {
                if (!collapsed) pause();
                collapse(!collapsed);
              }}
            >
              {collapsed ? <ChevronDown /> : <ChevronUp />}
              {collapsed ? "Show player" : "Hide player"}
            </Button>
          )}
        </div>
      )}
      {link?.error && (
        <p role="status" className="mb-3 text-sm">
          {link.error}
        </p>
      )}
      {latest && !showing && (
        <div hidden={collapsed} className="mb-5 border-b pb-1">
          {latest.version !== current.version && (
            <Button className="mb-2" size="sm" onClick={() => setWatching(latest.version)}>
              View latest draft
            </Button>
          )}
          <Player key={current.version} board={board} current={current} />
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
                      {label(v)} · {date(v.time)}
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
                        {label(v)}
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
