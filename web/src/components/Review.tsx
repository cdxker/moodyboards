import { useCallback, useEffect, useRef, useState } from "react";
import { History, Link2, MessageSquare, ArrowLeftRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { MiniThumb } from "./media";
import { api, fileUrl, thumbUrl } from "@/lib/api";
import { useMoody, showHistory, selIds, clearSel, renderBoard } from "@/lib/store";
import type { Item } from "@/lib/types";

type Version = Pick<Item, "id" | "title" | "kind"> & {
  version: number;
  time: number;
  stage: string;
  changes: string;
  take: number;
};
type Note = {
  id: string;
  version?: number;
  comparison?: number;
  detail?: string;
  text: string;
  ids: string[];
  at?: number;
  end?: number;
  status: string;
  flags: number[];
  thread: string;
  time: number;
};
type Data = {
  link: { thread: string; title: string; provider: string; error: string | null } | null;
  versions: Version[];
  notes: Note[];
  history: Item[];
};
type Mode = "pin" | "feedback" | "link" | "notes";
const word = { variant: "word", size: "word" } as const;
const clock = (t: number) =>
  Math.floor(t / 60) + ":" + String(Math.floor(t) % 60).padStart(2, "0") + "." + String(Math.floor(t * 10) % 10);
const date = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const choices = {
  "Rethink this sequence":
    "Make a substantially different rough take. Change the staging, structure or rhythm so the difference is obvious. Keep this version for comparison and publish the new direction before the full render.",
  "More like this": "Use these references as the creative direction for the next pass.",
  "Avoid this": "Move away from this approach in the next pass.",
  "Use this version": "Use this version as the basis for the next pass.",
};
export function askReview(mode: Mode, ids: string[]) {
  window.dispatchEvent(new CustomEvent("moody-review", { detail: { mode, ids } }));
}

export function Review({ board }: { board: string }) {
  const [data, setData] = useState<Data>({ link: null, versions: [], notes: [], history: [] });
  const [chosen, choose] = useState<number>();
  const [comparing, compare] = useState(false);
  const [compareId, setCompareId] = useState<number>();
  const [minimized, minimize] = useState(false);
  const [dialog, open] = useState<Mode | null>(null);
  const [thread, setThread] = useState("");
  const [ids, pick] = useState<string[]>([]);
  const [text, write] = useState("");
  const [at, seek] = useState<number>();
  const [end, setEnd] = useState("");
  const [action, act] = useState("");
  const [stage, setStage] = useState("Draft");
  const [same, setSame] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [request, setRequest] = useState("");
  const [dest, setDest] = useState("");
  const [lastSeen, mark] = useState(() => Number(localStorage.getItem("review:" + board) || 0));
  const [showNew, setNew] = useState(0);
  const player = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const other = useRef<HTMLVideoElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const pending = useRef(0);
  const [right, setRight] = useState<Version>();
  const [detail, setDetail] = useState<string>();
  const [target, setTarget] = useState<Version>();
  const path = "/boards/" + board + "/review";
  const showing = useMoody((s) => s.historyItems);
  const saved = useMoody((s) => s.boardData?.items) ?? [];
  const { link, versions, notes, history } = data;
  const current = versions.find((v) => v.version === chosen) || versions[0];
  const alternatives = versions.filter(
    (v, i) =>
      v.take !== current?.take &&
      v.kind === current?.kind &&
      versions.findIndex((x) => x.take === v.take && x.kind === v.kind) === i,
  );
  const prior = alternatives.find((v) => v.version === compareId) || alternatives[0];
  const all = new Map([...history, ...saved, ...(showing || [])].map((i) => [i.id, i]));
  const fresh = history.filter((i) => i.created_at > lastSeen).length;
  const changed = [...all.values()].filter((it) => {
    const n = notes.find((n) => n.status === "Sent to T3" && n.thread === link?.thread && n.ids.includes(it.id));
    return it.flag && (!n || n.flags[n.ids.indexOf(it.id)] !== it.flag);
  });
  const reload = useCallback(async () => {
    const d = await api<Data>(path);
    if (useMoody.getState().board !== board) return;
    setData(d);
    choose((prev) => prev ?? d.versions[0]?.version);
    const active = useMoody.getState().historyItems;
    if (active && !active.length && d.history.length) {
      showHistory(d.history);
      setNew(0);
      return;
    }
    if (active) setNew(Math.max(0, d.history.length - active.length));
  }, [path, board]);
  useEffect(() => {
    const update = () => void reload().catch((e) => toast.error(e.message));
    update();
    const timer = setInterval(() => {
      if (!document.hidden) update();
    }, 10000);
    return () => clearInterval(timer);
  }, [reload]);
  function start(mode: Mode, selection: string[] = [], note?: Note) {
    player.current?.pause();
    const item = note ? note.detail : useMoody.getState().detail?.id;
    const playing = item
      ? document.querySelector<HTMLMediaElement>(
          '[aria-label="Close"] + video, [role=dialog] video, [role=dialog] audio',
        )
      : player.current;
    playing?.pause();
    setDetail(item);
    setRight(note ? versions.find((v) => v.version === note.comparison) : !item && comparing ? prior : undefined);
    setDest(link?.thread || "");
    setTarget(note ? versions.find((v) => v.version === note.version) : item ? undefined : current);
    pick(selection);
    write(note?.text || "");
    act("");
    setSame(false);
    setStage("Draft");
    setError("");
    setRequest(note?.id || crypto.randomUUID());
    seek(
      note
        ? note.at
        : playing && playing.currentTime > 0
          ? Math.floor(playing.currentTime * 1000) / 1000
          : undefined,
    );
    setEnd(note?.end?.toString() || "");
    open(mode === "feedback" && !link ? "link" : mode);
  }
  useEffect(() => {
    function onAsk(event: Event) {
      const { mode, ids } = (event as CustomEvent).detail;
      start(mode, ids);
    }
    window.addEventListener("moody-review", onAsk);
    return () => window.removeEventListener("moody-review", onAsk);
  });
  function show(v: Version, t = 0) {
    pending.current = t;
    minimize(false);
    compare(false);
    if (player.current && current === v) player.current.currentTime = t;
    choose(v.version);
    panel.current?.scrollIntoView({ block: "start" });
  }
  function viewHistory() {
    showHistory(history);
    setNew(0);
    const newest = history[0]?.created_at || 0;
    mark(newest);
    localStorage.setItem("review:" + board, String(newest));
  }
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const body =
        dialog === "link"
          ? { action: "connect", thread: link ? null : thread.trim() }
          : dialog === "pin"
            ? { action: "publish", stage, item: ids[0], changes: text, sameTake: same ? versions[0]?.take : null }
            : {
                action: "send",
                thread: dest,
                id: request,
                ids,
                text: [action ? choices[action as keyof typeof choices] : "", text.trim()]
                  .filter(Boolean)
                  .join("\n"),
                version: target?.version,
                comparison: right?.version,
                detail,
                at,
                end: at != null && end ? Number(end) : undefined,
              };
      const response = await api<Data & { status?: string }>(path, { method: "POST", body });
      if (dialog === "link") {
        showHistory(null);
        setThread("");
        setData(response);
        toast.success(link ? "Thread disconnected" : "Connected. Importing media…");
      }
      if (dialog === "pin") {
        setData(response);
        show(response.versions[0]);
        toast.success("Result pinned");
      }
      if (dialog === "feedback") toast(response.status || "Sent to T3");
      open(null);
      clearSel();
      await reload();
    } catch (e) {
      setError((e as Error).message);
      void reload();
    } finally {
      setBusy(false);
    }
  }
  const sync = () => {
    const a = player.current,
      b = other.current;
    if (!a || !b || !Number.isFinite(b.duration)) return;
    if (Math.abs(Math.min(a.currentTime, b.duration) - b.currentTime) > 0.05)
      b.currentTime = Math.min(a.currentTime, b.duration);
    if (a.paused || a.currentTime >= b.duration) b.pause();
    else if (b.paused) void b.play().catch(() => {});
  };
  const label = (v: Version) => "Take " + v.take + " · " + v.stage;
  const directions = dialog === "feedback";
  const retry = notes.find((n) => n.id === request);
  return (
    <div ref={panel} className="mb-5">
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-1">
        {(link || current) && (
          <Button
            {...word}
            aria-pressed={!showing}
            onClick={() => {
              showHistory(null);
              void renderBoard(board);
            }}
          >
            Board
          </Button>
        )}
        {link && (
          <Button {...word} aria-pressed={!!showing} onClick={viewHistory}>
            <History />
            {showing && showNew ? showNew + " new · Show" : "History " + history.length}
            {!showing && lastSeen > 0 && fresh > 0 ? " · " + fresh + " new" : ""}
          </Button>
        )}
        {current && (
          <Button
            {...word}
            onClick={() => {
              player.current?.pause();
              minimize(!minimized);
            }}
          >
            {minimized ? "Show result" : "Hide result"}
          </Button>
        )}
        {link && (
          <Button {...word} onClick={() => start("notes")}>
            <MessageSquare />
            Feedback {notes.length || ""}
          </Button>
        )}
        <Button {...word} className="ml-auto" title={link?.title} onClick={() => start("link")}>
          <Link2 />
          {link
            ? (link.provider === "codex" ? "Codex" : link.provider === "Fable" ? "Fable" : "Claude") + " connected"
            : "Connect thread"}
        </Button>
      </div>
      {link?.error && (
        <p role="status" className="mb-3 text-sm">
          {link.error}
        </p>
      )}
      {current && (
        <div hidden={minimized} className="mb-6 border-b pb-5">
          <div
            className={
              comparing
                ? "grid grid-cols-1 gap-4 md:grid-cols-2"
                : "grid grid-cols-1 items-center gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(245px,1fr)]"
            }
          >
            <div className="min-w-0">
              {comparing && <p className="mb-2 text-sm">{label(current)}</p>}
              {current.kind === "image" ? (
                <img
                  src={fileUrl(current.id)}
                  className="mx-auto max-h-[48vh] object-contain"
                  alt={current.title || "Result"}
                />
              ) : current.kind === "video" ? (
                <video
                  ref={player}
                  key={current.id}
                  className="max-h-[50vh] w-full bg-black"
                  playsInline
                  controls
                  preload="metadata"
                  poster={thumbUrl(current.id)}
                  src={fileUrl(current.id)}
                  onLoadedMetadata={(e) => {
                    e.currentTarget.currentTime = pending.current;
                  }}
                  onTimeUpdate={sync}
                  onSeeked={sync}
                  onPlay={sync}
                  onPause={sync}
                />
              ) : (
                <audio
                  ref={player}
                  key={current.id}
                  className="w-full"
                  controls
                  src={fileUrl(current.id)}
                  onLoadedMetadata={(e) => {
                    e.currentTarget.currentTime = pending.current;
                  }}
                />
              )}
            </div>
            {comparing && prior && (
              <div>
                <div className="mb-2 text-sm">
                  {alternatives.length > 1 ? (
                    <select
                      aria-label="Compare with"
                      className="max-w-full bg-background"
                      value={prior.version}
                      onChange={(e) => setCompareId(Number(e.target.value))}
                    >
                      {alternatives.map((v) => (
                        <option key={v.version} value={v.version}>
                          {label(v)} · {v.title}
                        </option>
                      ))}
                    </select>
                  ) : (
                    label(prior) + " · " + prior.title
                  )}
                </div>
                {prior.kind === "video" ? (
                  <video
                    ref={other}
                    muted
                    playsInline
                    onLoadedMetadata={sync}
                    className="max-h-[50vh] w-full bg-black"
                    poster={thumbUrl(prior.id)}
                    src={fileUrl(prior.id)}
                  />
                ) : (
                  <img alt="Other take" src={fileUrl(prior.id)} className="mx-auto max-h-[48vh] object-contain" />
                )}
              </div>
            )}
            <div className={comparing ? "md:col-span-2" : ""}>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <select
                  className="max-w-full border-b bg-background py-1 font-medium"
                  aria-label="Version"
                  value={current.version}
                  onChange={(e) =>
                    show(
                      versions.find((v) => v.version === Number(e.target.value))!,
                      player.current?.currentTime || 0,
                    )
                  }
                >
                  {versions.map((v) => (
                    <option key={v.version} value={v.version}>
                      {label(v)} · {date(v.time)}
                    </option>
                  ))}
                </select>
                {prior && current.kind !== "audio" && (
                  <Button {...word} onClick={() => compare(!comparing)}>
                    <ArrowLeftRight />
                    {comparing ? "Close comparison" : "Compare takes"}
                  </Button>
                )}
              </div>
              <h2 className="my-3 font-serif text-3xl tracking-tight">{current.title}</h2>
              <p className="max-w-prose text-sm text-muted-foreground">{current.changes}</p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Button variant="default" onClick={() => start("feedback", selIds())}>
                  Give feedback
                </Button>
                {versions[0].version !== current.version && (
                  <Button onClick={() => show(versions[0])}>Latest render</Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {link && (
        <div className="mb-3 flex flex-wrap items-center gap-x-5">
          <span className="text-sm text-muted-foreground">
            {showing ? "Media seen by the agent and its helpers" : "Saved to this board"}
          </span>
          {changed.length > 0 && (
            <Button {...word} onClick={() => start("feedback", changed.map((i) => i.id).slice(0, 100))}>
              Review ratings ({Math.min(changed.length, 100)})
            </Button>
          )}
          {!current && (
            <Button {...word} onClick={() => start("feedback", selIds())}>
              Give feedback
            </Button>
          )}
        </div>
      )}
      <Dialog
        open={!!dialog}
        onOpenChange={(v) => {
          if (!v && !busy) open(null);
        }}
      >
        <DialogContent className="max-h-[88vh] overflow-auto rounded-xs sm:max-w-xl">
          <DialogTitle>
            {dialog === "link"
              ? link
                ? "Connected thread"
                : "Connect a T3 thread"
              : dialog === "pin"
                ? "Pin result"
                : dialog === "notes"
                  ? "Feedback"
                  : "Give feedback"}
          </DialogTitle>
          <DialogDescription>
            {dialog === "pin"
              ? "Keep a snapshot of this file at the top of the board."
              : link?.title || "Paste a local thread link or ID to start capturing media."}
          </DialogDescription>
          {dialog === "link" && (
            <>
              {!link && (
                <Input
                  aria-label="Thread link"
                  placeholder="t3-thread://… or https://app.t3.codes/threads/…"
                  value={thread}
                  onChange={(e) => setThread(e.target.value)}
                />
              )}
              <p className="text-sm">
                {link
                  ? "Disconnecting clears this board’s history and stops capture. Saved items, versions and feedback stay."
                  : "History includes media returned by tools in this thread and its helpers, including past sessions. Browsing and ratings stay private until you send feedback."}
              </p>
            </>
          )}
          {dialog === "notes" && (
            <>
              <Button onClick={() => start("feedback", selIds())}>New feedback</Button>
              {!notes.length && <p className="text-sm">Sent comments will appear here with their references.</p>}
              {notes.map((n) => {
                const v = versions.find((x) => x.version === n.version);
                return (
                  <article className="border-t pt-3 text-sm" key={n.id}>
                    <p className="text-muted-foreground">
                      {date(n.time)} · {n.status}
                    </p>
                    {v && (
                      <Button
                        {...word}
                        onClick={() => {
                          open(null);
                          show(v, n.at);
                          if (n.comparison) {
                            setCompareId(n.comparison);
                            compare(true);
                          }
                        }}
                      >
                        {label(v)} {n.comparison ? "· Compare " : ""}
                        {n.at != null ? clock(n.at) : ""}
                        {n.end != null ? " – " + clock(n.end) : ""}
                      </Button>
                    )}
                    <p className="whitespace-pre-wrap">{n.text}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {n.ids.map((id, i) => (
                        <a href={fileUrl(id)} target="_blank" rel="noreferrer" key={id}>
                          <img className="h-14 w-20 object-cover" src={thumbUrl(id)} alt="Selected reference" />
                          {n.flags[i] === 1 ? "Liked" : n.flags[i] === -1 ? "Disliked" : ""}
                        </a>
                      ))}
                    </div>
                    {n.status === "Failed" && n.thread === link?.thread && (
                      <Button
                        onClick={() => {
                          if (v) show(v, n.at);
                          start("feedback", n.ids, n);
                        }}
                      >
                        Retry…
                      </Button>
                    )}
                  </article>
                );
              })}
            </>
          )}
          {(directions || dialog === "pin") && !!ids.length && (
            <div className="flex gap-2 overflow-x-auto">
              {ids.map((id) => {
                const it = all.get(id);
                return (
                  it && (
                    <div key={id} className="shrink-0 text-xs">
                      <div className="h-16 w-24">
                        <MiniThumb item={it} />
                      </div>
                      {it.flag === 1 ? "Liked" : it.flag === -1 ? "Disliked" : "Reference"}
                    </div>
                  )
                );
              })}
            </div>
          )}
          {dialog === "pin" && (
            <>
              <div className="flex gap-2">
                {["Draft", "Final"].map((s) => (
                  <Button key={s} aria-pressed={stage === s} onClick={() => setStage(s)}>
                    {s}
                  </Button>
                ))}
              </div>
              {versions.length > 0 && (
                <label className="text-sm">
                  <input type="checkbox" checked={same} onChange={(e) => setSame(e.target.checked)} /> Another
                  render of take {versions[0].take} · same creative edit
                </label>
              )}
              {!same && (
                <Textarea
                  maxLength={500}
                  value={text}
                  onChange={(e) => write(e.target.value)}
                  placeholder="What changed in this take?"
                />
              )}
            </>
          )}
          {directions && (
            <>
              {(target || detail) && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  {target
                    ? right
                      ? "Left · " + label(target) + " / Right · " + label(right)
                      : label(target)
                    : all.get(detail!)?.title}
                  {at != null && (
                    <>
                      <span className="font-mono">{clock(at)}</span>
                      <Input
                        className="w-32"
                        type="number"
                        min={at}
                        step=".1"
                        aria-label="End in seconds"
                        placeholder="End (seconds)"
                        value={end}
                        onChange={(e) => setEnd(e.target.value)}
                      />
                      <Button {...word} onClick={() => seek(undefined)}>
                        Whole take
                      </Button>
                    </>
                  )}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {Object.keys(choices).map((a) => (
                  <Button key={a} aria-pressed={a === action} onClick={() => act(a === action ? "" : a)}>
                    {a}
                  </Button>
                ))}
              </div>
              {action && (
                <p className="text-sm text-muted-foreground">{choices[action as keyof typeof choices]}</p>
              )}
              <Textarea
                value={text}
                onChange={(e) => write(e.target.value)}
                placeholder="What should change?"
                maxLength={3500}
                className="min-h-24"
              />
              <p className="text-sm text-muted-foreground">
                T3 queues this for a busy agent’s next turn. An idle thread starts a new turn.
              </p>
            </>
          )}
          {error && (
            <p role="alert" className="text-sm">
              {error}
            </p>
          )}
          {dialog !== "notes" && (
            <div className="flex justify-end gap-3">
              <Button disabled={busy} onClick={() => open(null)}>
                Cancel
              </Button>
              <Button
                variant="default"
                disabled={
                  busy ||
                  (directions &&
                    (!dest ||
                      dest !== link?.thread ||
                      (!ids.length && !text.trim() && !action) ||
                      retry?.status === "Check thread"))
                }
                onClick={submit}
              >
                {busy
                  ? "Working…"
                  : directions
                    ? "Send to agent"
                    : dialog === "pin"
                      ? "Pin result"
                      : link
                        ? "Disconnect"
                        : "Connect"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
