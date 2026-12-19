// What the board review adds around a published version: the approval of one exact master (Denzell's alone), the
// critiques from earlier takes with the later version that addresses each, and agents' review notes, kept apart
// from his comments.
import { useState } from "react";
import { Bot, Check, ShieldCheck, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "./ui/alert-dialog";
import { Textarea } from "./ui/textarea";
import type { Note } from "./Comments";
import { ago, playbackClock as clock } from "@/lib/format";
import { hint } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";
import { label, reviewAction, type AgentNote, type Approval, type Link, type Version } from "@/lib/review";

const word = { variant: "word", size: "word" } as const;
const date = (ms: number) => new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export type ReviewState = { versions: Version[]; notes: Note[]; agentNotes: AgentNote[]; links: Record<string, Link>; approval: Approval | null };

/** The approved master, and approving or revoking the version on screen. Only this page can approve: agents have no tool for it. */
export function ApprovalStrip({ board, current, approval, onData }: {
  board: string; current: Version; approval: Approval | null; onData: (d: Partial<ReviewState>) => void;
}) {
  const [asking, ask] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const here = approval?.version === current.version;
  async function act(action: "approve" | "revoke") {
    setBusy(true);
    try {
      const d = await reviewAction<ReviewState>(board, { action, version: current.version, note: action === "approve" ? note : undefined });
      onData(d);
      toast.success(action === "approve" ? label(current) + " approved as the master" : "Approval withdrawn");
      ask(false);
      setNote("");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs">
      {approval && (
        <span className={cn("inline-flex min-w-0 items-center gap-1.5", here ? "text-ink" : "text-muted-foreground")}
          {...hint("Approved " + date(approval.time) + " · sha256 " + approval.sha256)}>
          {approval.intact ? <ShieldCheck aria-hidden className="size-3.5 flex-none" /> : <TriangleAlert aria-hidden className="size-3.5 flex-none" />}
          <span className="truncate">
            {here ? "Approved master" : "Master: " + label(approval)}
            <span className="font-mono text-muted-foreground"> · {approval.sha256.slice(0, 8)}</span>
            {!approval.intact && " · file changed since approval"}
          </span>
        </span>
      )}
      {here ? (
        <Button {...word} className="text-xs" disabled={busy} onClick={() => act("revoke")}>Withdraw approval</Button>
      ) : (
        <Button variant="outline" size="xs" disabled={busy} onClick={() => ask(true)} {...hint("Approve this exact file as the master")}>
          <Check /> Approve {current.stage === "Final" ? "master" : "as master"}
        </Button>
      )}
      <AlertDialog open={asking} onOpenChange={ask}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lg font-medium text-ink">Approve {label(current)} as the master?</AlertDialogTitle>
            <AlertDialogDescription>
              This records the exact file published {date(current.time)} with its sha256 fingerprint.
              {current.stage !== "Final" && " It is a draft, not a final."}
              {approval && " It replaces the approval of " + label(approval) + "."} Agents can see the approval but cannot give or change it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Note (optional)" aria-label="Approval note" className="min-h-16" />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(e) => { e.preventDefault(); void act("approve"); }}>Approve</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** "Addressed in Take 3", for a comment's line. An agent's claim says so until Denzell confirms it. */
export function AddressedBadge({ link, versions }: { link?: Link; versions: Version[] }) {
  if (!link) return null;
  const v = versions.find((x) => x.version === link.version);
  const name = v ? "Take " + v.take : "version " + link.version;
  return link.by === "human"
    ? <span className="text-ink"><Check aria-hidden className="mr-0.5 inline size-3" />Addressed in {name}</span>
    : <span {...hint("Claimed by " + (link.agent || "an agent") + ", not yet confirmed")}>{link.agent || "Agent"} says {name} addresses this</span>;
}

type Critique = { id: string; version: number; at?: number; text: string; time: number; agent?: string };

/** Critiques on earlier takes, and which later version addresses each. The take on screen can be marked as the
 *  answer in one click; any later take can be chosen. */
export function Critiques({ board, current, state, onData, onSeek }: {
  onSeek?: (seconds: number) => void;
  board: string; current: Version; state: ReviewState; onData: (d: Partial<ReviewState>) => void;
}) {
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState<string>();
  const earlier: Critique[] = [
    ...state.notes.filter((n) => n.version != null && n.version < current.version).map((n) => ({ id: n.id, version: n.version!, at: n.at, text: n.text, time: n.time })),
    ...state.agentNotes.filter((n) => n.version < current.version).map((n) => ({ id: n.id, version: n.version, at: n.at, text: n.text, time: n.time, agent: n.agent })),
  ].sort((a, b) => b.version - a.version || (a.at ?? 0) - (b.at ?? 0));
  if (!earlier.length) return null;
  const decided = (c: Critique) => state.links[c.id]?.by === "human";
  const openCount = earlier.filter((c) => !decided(c)).length;
  const take = (version: number) => state.versions.find((v) => v.version === version);
  async function link(note: string, version: number | null) {
    setBusy(note);
    try {
      onData(await reviewAction<ReviewState>(board, { action: "address", note, version }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }
  return (
    <section aria-label="Critiques from earlier takes" className="mt-4 border-t pt-3 text-sm">
      <Button {...word} aria-expanded={open} onClick={() => setOpen(!open)} className="text-sm">
        Earlier critiques
        <span className="ml-1.5 text-xs text-muted-foreground tabular-nums">
          {openCount ? openCount + " open" : "all addressed"} · {earlier.length - openCount} addressed
        </span>
      </Button>
      {open && (
        <ul className="mt-1 divide-y">
          {earlier.map((c) => {
            const l = state.links[c.id];
            const later = state.versions.filter((v) => v.version > c.version).sort((a, b) => a.version - b.version);
            const from = take(c.version);
            return (
              <li key={c.id} className={cn("grid gap-x-3 gap-y-1 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center", decided(c) && "text-muted-foreground")}>
                <p className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="mr-2 font-mono text-xs text-muted-foreground tabular-nums">
                    {from ? "Take " + from.take : "v" + c.version}{c.at != null && <> · {onSeek
                      ? <button type="button" className="cursor-pointer underline" onClick={() => onSeek(c.at!)}
                          aria-label={"Seek to " + clock(c.at) + " in the current take"}>{clock(c.at)}</button>
                      : clock(c.at)}</>}
                  </span>
                  {c.agent && <span className="mr-1.5 inline-flex items-center gap-1 text-xs text-muted-foreground"><Bot aria-hidden className="size-3" />{c.agent}:</span>}
                  {c.text}
                  <span className="ml-2 text-xs text-muted-foreground">
                    {ago(c.time)} ago{l && <> · <AddressedBadge link={l} versions={state.versions} /></>}
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {(!l || l.version !== current.version || l.by !== "human") && (
                    <Button variant="outline" size="xs" disabled={busy === c.id} onClick={() => link(c.id, current.version)}
                      {...hint(l?.by === "agent" && l.version === current.version ? "Confirm the agent’s claim" : "Mark " + label(current) + " as the version that addresses this")}>
                      <Check /> {l?.by === "agent" && l.version === current.version ? "Confirm" : "Addressed here"}
                    </Button>
                  )}
                  <select aria-label={"Version that addresses: " + c.text.slice(0, 60)} disabled={busy === c.id}
                    className="max-w-[10rem] bg-background py-0.5 text-xs text-foreground"
                    value={l?.by === "human" ? String(l.version) : ""}
                    onChange={(e) => link(c.id, e.target.value ? Number(e.target.value) : null)}>
                    <option value="">{l?.by === "agent" ? "Unconfirmed" : "Open"}</option>
                    {later.map((v) => <option key={v.version} value={v.version}>Addressed in {label(v)}</option>)}
                  </select>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** An agent's thread link is shown as a link only for web and T3 thread addresses. */
const safeLink = (url: string) => /^(https?:\/\/|t3-thread:\/\/)/i.test(url);

/** Notes agents posted on this version over MCP. Shown apart from his comments, with the agent's name. */
export function AgentNotes({ notes, versions, links, onSeek }: { notes: AgentNote[]; versions: Version[]; links: Record<string, Link>; onSeek?: (t: number) => void }) {
  if (!notes.length) return null;
  return (
    <section aria-label="Agent review notes" className="mt-4 border-t pt-3 text-sm">
      <h3 className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Bot aria-hidden className="size-3.5" /> Agent notes
      </h3>
      <ul className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
        {notes.map((n) => (
          <li key={n.id} className="col-span-full grid grid-cols-subgrid items-baseline pt-2">
            {n.at != null && onSeek ? (
              <button type="button" className="text-left font-mono text-xs text-muted-foreground tabular-nums hover:text-ink hover:underline"
                {...hint("Go to this moment")} onClick={() => onSeek(n.at!)}>
                {clock(n.at)}{n.end != null && "–" + clock(n.end)}
              </button>
            ) : <span className="font-mono text-xs text-muted-foreground">{n.at != null ? clock(n.at) : ""}</span>}
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
              {n.text}
              <span className="ml-2 text-xs text-muted-foreground">
                {n.agent}{n.thread && safeLink(n.thread) && <> · <a className="hover:text-ink hover:underline" href={n.thread}>thread</a></>} · {ago(n.time)} ago
                {links[n.id] && <> · <AddressedBadge link={links[n.id]} versions={versions} /></>}
              </span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
