// What the Shorts feed has learned: the totals, when he scrolls away, how each agent does, and a log of every short.
// Open a row for the clip, where it held him second by second, and each viewing.
import { useEffect, useRef, useState } from "react";
import { ChevronRight, Heart, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { loadItemNotes, useComments } from "@/components/Comments";
import { VideoPlayer } from "@/components/VideoPlayer";
import { SoundArt } from "@/components/media";
import { api, fileUrl, thumbUrl } from "@/lib/api";
import { ago, playbackClock, plural } from "@/lib/format";
import { hint } from "@/lib/shortcuts";
import { downloadName, requeue, type Exit, type ShortReport } from "@/lib/shorts";
import { cn } from "@/lib/utils";

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (x: number | null) => (x == null ? "–" : Math.round(x * 100) + "%");
const secs = (x: number | null) => (x == null ? "–" : x < 60 ? (x < 10 ? x.toFixed(1) : Math.round(x)) + "s" : playbackClock(x));
const EXIT: Record<Exit, string> = { next: "Scrolled on", prev: "Scrolled back", auto: "Moved on by itself", slop: "SLOP", left: "Closed the page" };

/** He has been through it, whether or not it is back in the feed. */
const finished = (r: ShortReport) => r.status === "reviewed" || r.again;

function stats(rows: ShortReport[]) {
  const done = rows.filter((r) => finished(r) && !r.verdict.startsWith("It would not"));
  const share = (n: number) => (done.length ? n / done.length : null);
  return {
    done, reviewed: done.length, waiting: rows.filter((r) => r.status === "waiting").length,
    liked: share(done.filter((r) => r.reaction === 1).length), slop: share(done.filter((r) => r.reaction === -1).length),
    seen: median(done.flatMap((r) => (r.seen == null ? [] : [r.seen]))),
    left: median(done.flatMap((r) => (r.exitAt == null ? [] : [r.exitAt]))),
  };
}

/** Bars on one baseline, one colour. Each column answers the pointer across its full height. */
function Bars({ values, label, height, gap = "gap-0.5" }: { values: number[]; label: (i: number) => string; height: string; gap?: string }) {
  const max = Math.max(...values) || 1;
  return (
    <div className={cn("flex border-b border-line-strong", height, gap)}>
      {values.map((v, i) => (
        <div key={i} {...hint(label(i), undefined, "top")} className="group/bar flex h-full min-w-0 flex-1 items-end justify-center">
          <div style={{ height: v ? `max(2px, ${(v / max) * 100}%)` : 0 }} className="w-full max-w-10 rounded-t-xs bg-foreground group-hover/bar:bg-muted-foreground" />
        </div>
      ))}
    </div>
  );
}

const BUCKETS: [string, number][] = [["0–1s", 1], ["1–3s", 3], ["3–5s", 5], ["5–10s", 10], ["10–20s", 20], ["20–40s", 40], ["40s+", Infinity]];
function LeavingChart({ rows }: { rows: ShortReport[] }) {
  const exits = rows.flatMap((r) => (r.exitAt == null ? [] : [r.exitAt]));
  const ended = rows.filter((r) => r.duration && r.loops).length;
  const counts = BUCKETS.map(([, to], i) => exits.filter((x) => x < to && x >= (BUCKETS[i - 1]?.[1] ?? 0)).length);
  const names = [...BUCKETS.map(([n]) => n), "To the end"], values = [...counts, ended];
  return (
    <section className="mb-12">
      <h2 className="mb-1 text-lg font-medium text-ink">When you scroll away</h2>
      <p className="mb-5 text-sm text-muted-foreground">Clips by the second you left them.</p>
      <div className="flex gap-2 text-center text-xs text-ink tabular-nums">{values.map((v, i) => <span key={i} className="flex-1">{v || ""}</span>)}</div>
      <Bars values={values} height="h-32" gap="gap-2" label={(i) => `${names[i]}: ${plural(values[i], "clip")}`} />
      <div className="mt-1.5 flex gap-2 text-center text-xs text-muted-foreground">{names.map((n) => <span key={n} className="min-w-0 flex-1">{n}</span>)}</div>
    </section>
  );
}

function Groups({ title, rows, by }: { title: string; rows: ShortReport[]; by: (r: ShortReport) => string }) {
  const groups = new Map<string, ShortReport[]>();
  for (const r of rows) groups.set(by(r), [...(groups.get(by(r)) || []), r]);
  return (
    <section className="mb-12 overflow-x-auto">
      <table className="w-full min-w-[480px] text-right text-sm tabular-nums">
        <thead><tr className="border-b text-xs text-muted-foreground [&>th]:py-2 [&>th]:font-normal">
          <th className="text-left text-lg font-medium! text-ink">{title}</th><th>Reviewed</th><th>Waiting</th><th>Liked</th><th>SLOP</th><th>Seen</th><th>Leaves at</th>
        </tr></thead>
        <tbody>{[...groups].map(([name, g]) => ({ name, ...stats(g) })).sort((a, b) => b.reviewed - a.reviewed).map((g) => (
          <tr key={g.name} className="border-b [&>td]:py-2">
            <td className="max-w-[260px] truncate text-left text-ink">{g.name}</td><td>{g.reviewed}</td><td>{g.waiting}</td><td>{pct(g.liked)}</td><td>{pct(g.slop)}</td><td>{pct(g.seen)}</td><td>{secs(g.left)}</td>
          </tr>
        ))}</tbody>
      </table>
    </section>
  );
}

/** Second by second, folded to at most 60 bars so a long clip still fits. */
function Attention({ r }: { r: ShortReport }) {
  const size = Math.ceil(r.seconds.length / 60);
  const bins = Array.from({ length: Math.ceil(r.seconds.length / size) }, (_, i) => {
    const part = r.seconds.slice(i * size, (i + 1) * size);
    return part.reduce((a, b) => a + b, 0) / part.length / 1000;
  });
  return (
    <div>
      <h3 className="mb-3 text-sm text-ink">Time spent on each second</h3>
      <Bars values={bins} height="h-20" gap="gap-px" label={(i) => `${playbackClock(i * size)}: ${bins[i].toFixed(1)}s`} />
      <div className="mt-1 flex justify-between text-xs text-muted-foreground tabular-nums"><span>0:00</span><span>{playbackClock(r.duration!)}</span></div>
    </div>
  );
}

function Detail({ r, all }: { r: ShortReport; all: ShortReport[] }) {
  const player = useRef<HTMLVideoElement | null>(null);
  const notes = useComments((s) => (s.item === r.item ? s.itemNotes : undefined));
  useEffect(() => { void loadItemNotes(r.item); }, [r.item]);
  const takes: ShortReport[] = [];
  for (let t = all.find((x) => x.id === r.revises); t; t = all.find((x) => x.id === t!.revises)) takes.push(t);
  return (
    <div className="grid gap-6 pt-1 pb-6 md:grid-cols-[320px_1fr]">
      <div>
        {r.kind === "video" ? <VideoPlayer id={r.media} media={player} marks={notes} />
          : r.kind === "audio" ? <audio controls preload="none" src={fileUrl(r.media)} className="w-full" />
          : r.kind === "image" ? <img src={thumbUrl(r.media)} alt="" className="max-h-80 w-full object-contain" /> : null}
      </div>
      <div className="min-w-0 space-y-5 text-sm">
        {r.note && <p className="text-foreground">{r.note}</p>}
        {r.duration && r.watch > 0 && <Attention r={r} />}
        {r.views.length > 0 && (
          <ul className="space-y-1 text-muted-foreground tabular-nums">
            {r.views.map((v) => (
              <li key={v.id}>
                {new Date(v.started_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                {" · "}{v.failed ? "Would not play" : [`${secs(v.watch_ms / 1000)} watched`, v.loops > 0 && plural(v.loops, "full play"), v.pauses > 0 && plural(v.pauses, "pause"), r.duration && !v.sound_ms && "no sound"].filter(Boolean).join(", ")}
                {" · "}{v.exit ? EXIT[v.exit] + (r.duration && v.exit !== "auto" ? ` at ${playbackClock(v.exit_at || 0)}` : "") : "Watching"}
              </li>
            ))}
          </ul>
        )}
        {takes.map((t) => <p key={t.id} className="text-muted-foreground">Take {t.take}: {t.verdict}</p>)}
        <p className="flex gap-4"><a className="underline underline-offset-4" href={`#item/${r.item}`}>Open in library</a>
          {r.ext && <a className="underline underline-offset-4" href={fileUrl(r.media)} download={downloadName(r)}>Download</a>}
          {r.thread && /^https?:/.test(r.thread) && <a className="underline underline-offset-4" href={r.thread} target="_blank" rel="noreferrer">Open thread</a>}</p>
      </div>
    </div>
  );
}

function Thumb({ r }: { r: ShortReport }) {
  const [broken, setBroken] = useState(false);
  if (r.kind === "audio" || r.kind === "poem" || broken) return <div className="size-11 flex-none"><SoundArt /></div>;
  return <img loading="lazy" src={thumbUrl(r.media)} alt="" onError={() => setBroken(true)} className="size-11 flex-none bg-surface object-cover" />;
}

export function ShortsAnalytics() {
  const [rows, setRows] = useState<ShortReport[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api<ShortReport[]>("/shorts/analytics").then((r) => { setRows(r); setFailed(false); }, () => setFailed(true));
  const requeueAll = async (undo?: number[]) => {
    setBusy(true);
    try {
      const ids = await requeue(undo);
      if (!undo) toast.success(`${plural(ids.length, "short")} back in the feed`, { duration: 10000, action: { label: "Undo", onClick: () => void requeueAll(ids) } });
      await load();
    } catch {
      toast.error("That didn’t save. Try again.");
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, []);
  if (!rows) return <p role="status" className="text-sm text-muted-foreground">{failed ? "Couldn’t load the analytics." : "Loading…"}</p>;
  if (!rows.length) return <p className="text-sm text-muted-foreground">Nothing has been submitted yet.</p>;
  const s = stats(rows);
  const retaken = new Set(rows.map((r) => r.revises)); // only a piece's latest take comes back
  const tiles: [string, string, string][] = [
    ["Reviewed", s.reviewed.toLocaleString(), `${s.waiting} waiting`],
    ["Liked", pct(s.liked), plural(s.done.filter((r) => r.reaction === 1).length, "clip")],
    ["SLOP", pct(s.slop), plural(s.done.filter((r) => r.reaction === -1).length, "clip")],
    ["Typically seen", pct(s.seen), "of a clip"],
    ["Typically leave at", secs(s.left), "when you don’t finish"],
  ];
  return (
    <div className="mx-auto max-w-[1080px] pb-16">
      <div className="mb-12 flex items-start gap-6 max-sm:flex-col-reverse">
      <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map(([label, value, sub]) => (
          <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 text-2xl text-ink">{value}</dd><dd className="text-xs text-muted-foreground">{sub}</dd></div>
        ))}
      </dl>
      <Button disabled={busy || !rows.some((r) => r.status === "reviewed" && !retaken.has(r.id))} {...hint("Put every short you have finished back in the feed")} onClick={() => void requeueAll()}>Requeue all</Button>
      </div>
      {s.reviewed > 0 && <LeavingChart rows={s.done} />}
      <Groups title="Agents" rows={rows} by={(r) => r.agent} />
      <Groups title="Projects" rows={rows} by={(r) => r.project || "No project"} />
      <h2 className="mb-2 text-lg font-medium text-ink">Every short</h2>
      <ul className="border-t">
        {rows.map((r) => (
            <li key={r.id} className="border-b">
              <button type="button" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)} className="flex w-full items-center gap-3 py-2 text-left">
                <ChevronRight className={cn("size-4 flex-none text-faint transition-transform", open === r.id && "rotate-90")} />
                <Thumb r={r} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-md text-ink">{r.title}{r.take > 1 && <span className="text-muted-foreground"> · Take {r.take}</span>}</span>
                  <span className="block truncate text-sm text-muted-foreground">{r.verdict}</span>
                </span>
                {r.comments.length > 0 && <span aria-label={plural(r.comments.length, "comment")} className="flex flex-none items-center gap-1 text-xs text-muted-foreground tabular-nums"><MessageSquare className="size-3" />{r.comments.length}</span>}
                {r.reaction === 1 && <Heart aria-label="Liked" className="size-4 flex-none fill-[#f33722] text-[#f33722]" />}
                {r.reaction === -1 && <span className="flex-none rounded-xs bg-ink px-1.5 py-0.5 text-xs font-semibold text-background">SLOP</span>}
                <span className="w-12 flex-none text-right text-sm tabular-nums max-sm:hidden">{finished(r) ? pct(r.seen) : ""}</span>
                <span className="w-24 flex-none truncate text-right text-xs text-muted-foreground max-sm:hidden">{r.agent}</span>
                <span className="w-9 flex-none text-right text-xs text-faint tabular-nums">{ago(r.submitted_at)}</span>
              </button>
              {open === r.id && <Detail r={r} all={rows} />}
            </li>
        ))}
      </ul>
    </div>
  );
}
