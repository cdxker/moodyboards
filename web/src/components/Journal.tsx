import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { api, thumbUrl } from "@/lib/api";
import { prefs } from "@/lib/store";

interface Entry {
  board: string;
  name: string;
  time: number;
  item: string;
  kind: string;
  title: string;
  stage: "Saved" | "Draft" | "Final";
  version: number | null;
  changes: string;
  total: number;
}

function JournalRow({ entry }: { entry: Entry }) {
  const { board, name, item, kind, stage, total, version, changes, title } = entry;
  const href = "#board/" + board;
  const key = "seenDraft:" + board;
  const [seen, setSeen] = useState(() => prefs.get<number | null>(key, null) === version);
  const [failed, setFailed] = useState(false);
  const pending = stage === "Draft" && !seen;
  const note = stage === "Saved"
    ? total === 1 ? `Saved ${title || "one item"}.` : `Saved ${total.toLocaleString()} items.`
    : changes || (stage === "Final" ? "Final version published." : "A new draft is ready to review.");
  const date = new Date(entry.time);
  return (
    <article className="grid items-start gap-3 @lg:grid-cols-[38%_1fr] @lg:gap-x-5 @3xl:grid-cols-[68px_36%_1fr] @3xl:gap-x-8">
      <time className="text-xs text-muted-foreground tabular-nums @lg:col-span-2 @3xl:col-span-1" dateTime={date.toISOString()}>
        {date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
      </time>
      <a href={href} aria-label={`View ${name}`} className="grid aspect-[1.8] place-items-center overflow-hidden rounded-sm bg-muted text-sm text-muted-foreground">
        {failed || ["audio", "poem", "email"].includes(kind)
          ? <span className="line-clamp-3 px-4">{title || kind}</span>
          : <img loading="lazy" className="size-full object-cover" src={thumbUrl(item)} alt="" onError={() => setFailed(true)} />}
      </a>
      <div className="min-w-0 self-center wrap-anywhere">
        <h3 className="mb-2 text-xl leading-tight tracking-tight @3xl:text-2xl"><a href={href} className="hover:underline">{name}</a></h3>
        <p className="max-w-[44ch] text-sm leading-relaxed text-muted-foreground">{stage === "Final" && changes && "Final · "}{note}</p>
        <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
          <a href={href} className={`inline-flex items-center gap-2 ${pending ? "rounded-full bg-ink px-4 py-2 text-background" : "hover:underline"}`}>
            {pending ? "Review" : "View board"} <ArrowRight className="size-4" />
          </a>
          {stage === "Draft" && <button className="text-muted-foreground hover:underline" onClick={() => {
            prefs.set(key, seen ? null : version);
            setSeen(!seen);
          }}>{seen ? "Mark unseen" : "Mark as seen"}</button>}
        </div>
      </div>
    </article>
  );
}

export function Journal() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let disposed = false, loading = false;
    async function load() {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const data = await api<Entry[]>("/journal");
        if (!disposed) { setEntries(data); setFailed(false); }
      } catch {
        if (!disposed) setFailed(true);
      } finally {
        loading = false;
      }
    }
    void load();
    const timer = window.setInterval(load, 60000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", load);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [retry]);

  const today = new Date(), yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const groups = new Map<string, Entry[]>();
  for (const entry of entries ?? []) {
    const day = new Date(entry.time).toDateString();
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day)!.push(entry);
  }
  return (
    <div className="@container mx-auto max-w-[1080px] pb-16 md:px-6 md:pt-4">
      <h1 className="mb-10 text-4xl tracking-tighter md:text-[43px]">Studio journal</h1>
      {failed && <p role="alert">Couldn’t refresh the journal. <button className="underline" onClick={() => setRetry(n => n + 1)}>Try again</button></p>}
      {!entries && !failed && <p role="status">Loading journal…</p>}
      {entries?.length === 0 && <p>Save something to a <a className="underline" href="#boards">moodboard</a> to start your journal.</p>}
      {Array.from(groups, ([day, rows]) => {
        const date = new Date(rows[0].time);
        const label = day === today.toDateString() ? "Today" : day === yesterday.toDateString() ? "Yesterday" : date.toLocaleDateString([], { weekday: "long" });
        return <section key={day} className="mb-11">
          <h2 className="mb-5 flex items-center gap-3 font-medium after:h-px after:flex-1 after:bg-border">
            {label}<span className="text-xs font-normal text-muted-foreground">{date.toLocaleDateString([], { month: "short", day: "numeric", year: date.getFullYear() !== today.getFullYear() ? "numeric" : undefined })}</span>
          </h2>
          <div className="space-y-7">{rows.map(entry => <JournalRow key={entry.board + ":" + (entry.version ?? entry.item)} entry={entry} />)}</div>
        </section>;
      })}
    </div>
  );
}
