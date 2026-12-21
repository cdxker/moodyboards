// Shorts: a finite queue of clips agents submit and Denzell scrolls through. How he reacts is the feedback: how long
// he watches, the second he scrolls away, Like and SLOP. Agents read it back and make the next take from that alone.
//
// Comments are the library's own (review.mjs): one written here is on the piece, pinned to its moment, and shows
// wherever the piece does. Shorts only passes them along with the rest of the feedback.
//
// A short waits until he scrolls past it, likes it or calls it slop. Closing the tab halfway says nothing about the
// clip, so it keeps waiting. Each submission plays its own frozen copy, so feedback always matches what he saw.
import { extname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import * as D from "./db.mjs";
import { invalid } from "./capture.mjs";
import { freeze, local, markFetched, spoken } from "./review.mjs";

const { db } = D;
db.exec(`
 CREATE TABLE IF NOT EXISTS shorts (
   id INTEGER PRIMARY KEY AUTOINCREMENT,
   item TEXT NOT NULL,                 -- the piece in the library
   media TEXT NOT NULL,                -- the frozen copy that plays (a poem plays its library item)
   title TEXT NOT NULL, agent TEXT NOT NULL, project TEXT, thread TEXT, note TEXT NOT NULL DEFAULT '', -- note: the description he reads under it
   revises INTEGER REFERENCES shorts(id), take INTEGER NOT NULL,
   submitted_at INTEGER NOT NULL,
   status TEXT NOT NULL DEFAULT 'waiting',   -- waiting | reviewed | replaced (a newer take arrived first)
   reaction INTEGER NOT NULL DEFAULT 0,      -- 1 like, -1 slop
   reaction_at REAL,                         -- seconds into the clip
   feedback_seq INTEGER                      -- rises with each new reaction or finished viewing: the agents' cursor
 );
 CREATE INDEX IF NOT EXISTS shorts_status ON shorts(status, id);
 CREATE TABLE IF NOT EXISTS short_views (
   id TEXT PRIMARY KEY, short INTEGER NOT NULL REFERENCES shorts(id) ON DELETE CASCADE,
   n INTEGER NOT NULL,                 -- update number, so a late request never overwrites a newer one
   started_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
   duration REAL,                      -- seconds; null for an image or poem
   watch_ms INTEGER NOT NULL, sound_ms INTEGER NOT NULL,
   loops INTEGER NOT NULL,             -- times it played to the end
   pauses INTEGER NOT NULL,
   seconds TEXT NOT NULL,              -- JSON: milliseconds watched in each second of the clip
   exit TEXT,                          -- next | prev | auto | slop | left; null while he is on it
   exit_at REAL, failed INTEGER NOT NULL DEFAULT 0
 );
 CREATE INDEX IF NOT EXISTS short_views_short ON short_views(short, started_at);
`);

const EXITS = ["next", "prev", "auto", "slop", "left"];
const SETTLES = new Set(["next", "auto", "slop"]);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const row = (id) => db.prepare("SELECT * FROM shorts WHERE id=?").get(Number(id));
const get = (id) => {
  const s = row(id);
  if (!s) throw Object.assign(new Error("No such short."), { status: 404 });
  return s;
};
export const waitingCount = () => db.prepare("SELECT count(*) n FROM shorts WHERE status='waiting'").get().n;
const bump = (id) => db.prepare("UPDATE shorts SET feedback_seq=(SELECT coalesce(max(feedback_seq),0)+1 FROM shorts) WHERE id=?").run(id);

/** Put a library item in the queue. A new take of something still waiting takes its place. */
export async function submitShort(itemId, { title, agent, project, thread, description, note = description, revises } = {}) {
  const item = D.getItem(itemId);
  if (!item) throw invalid("No such item.");
  if (typeof agent !== "string" || !agent.trim()) throw invalid("Say which agent is submitting.");
  if (typeof note !== "string" || !note.trim() || note.length > 500) throw invalid("Describe it in a sentence or two, under 500 characters. He reads it under the clip.");
  if (item.kind === "poem" ? !item.body : !["video", "image", "audio"].includes(item.kind))
    throw invalid("Submit a local video, image or audio file, or a poem.");
  let prev = revises != null ? get(revises) : db.prepare("SELECT * FROM shorts WHERE item=? ORDER BY id DESC LIMIT 1").get(item.id);
  // Follow the chain to its latest take, so naming an old one still adds to the end.
  for (let next; prev && (next = db.prepare("SELECT * FROM shorts WHERE revises=? ORDER BY id DESC LIMIT 1").get(prev.id)); ) prev = next;
  const media = item.kind === "poem" ? item : await freeze(item);
  const id = Number(db.prepare(`INSERT INTO shorts(item,media,title,agent,project,thread,note,revises,take,submitted_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(item.id, media.id, title || item.title || "Untitled", agent.trim(), project || item.project || null,
    thread || null, note.trim(), prev?.id ?? null, (prev?.take ?? 0) + 1, Date.now()).lastInsertRowid);
  // Only a take he never got to is replaced. One he had finished and requeued goes back to finished, keeping its verdict.
  if (prev) db.prepare(`UPDATE shorts SET status=CASE WHEN reaction!=0 OR EXISTS (SELECT 1 FROM short_views v
    WHERE v.short=shorts.id AND v.failed=0 AND v.exit IN ('next','auto','slop')) THEN 'reviewed' ELSE 'replaced' END
    WHERE id=? AND status='waiting'`).run(prev.id);
  return { short: id, take: row(id).take, revises: prev?.id, waiting_ahead: waitingCount() - 1 };
}

/** What is left to watch, oldest first. */
export const queue = () => db.prepare(`SELECT s.id,s.item,s.media,s.title,s.agent,s.project,s.note,s.take,s.reaction,i.kind,
  CASE WHEN i.kind='poem' THEN i.body END AS body, i.path, lib.w, lib.h
  FROM shorts s JOIN items i ON i.id=s.media LEFT JOIN items lib ON lib.id=s.item WHERE s.status='waiting' ORDER BY s.id`).all()
  .map(({ path, ...s }) => ({ ...s, ext: path && extname(path) })); // ext: what a download is called

/** Put everything he has finished back in line, keeping his reactions, comments and viewings. Only a piece's latest take
 *  comes back. Answers with the ids. Given those ids, it takes the ones still waiting out again. */
export function requeue(undo) {
  if (undo) {
    if (!Array.isArray(undo) || !undo.every(Number.isSafeInteger)) throw invalid("Those are not shorts.");
    db.prepare("UPDATE shorts SET status='reviewed' WHERE status='waiting' AND id IN (SELECT value FROM json_each(?))").run(JSON.stringify(undo));
    return [];
  }
  return db.prepare(`UPDATE shorts SET status='waiting' WHERE status='reviewed'
    AND NOT EXISTS (SELECT 1 FROM shorts n WHERE n.revises=shorts.id) RETURNING id`).all().map((s) => s.id);
}

export function react(id, reaction, at) {
  const s = get(id);
  if (![1, 0, -1].includes(reaction)) throw invalid("Like, slop or neither.");
  db.prepare("UPDATE shorts SET reaction=?,reaction_at=?,status=CASE WHEN ?!=0 THEN 'reviewed' ELSE status END WHERE id=?")
    .run(reaction, reaction && Number.isFinite(at) ? at : null, reaction, s.id);
  // A like here is the same like as everywhere else. SLOP stays in Shorts, because a dislike would hide the piece.
  if (reaction === 1) D.updateItem(s.item, { flag: 1 });
  else if (s.reaction === 1) D.updateItem(s.item, { flag: 0 });
  bump(s.id);
}

export function recordView(id, v) {
  const s = get(id);
  const num = (x) => Number.isFinite(x) && x >= 0;
  if (typeof v.id !== "string" || !/^[0-9a-f-]{32,36}$/.test(v.id) || ![v.n, v.startedAt, v.watchMs, v.soundMs, v.loops, v.pauses].every(num)
    || !Array.isArray(v.seconds) || v.seconds.length > 7200 || !v.seconds.every((x) => x === null || num(x))
    || (v.exit != null && !EXITS.includes(v.exit)) || (v.duration != null && !num(v.duration)) || (v.exitAt != null && !num(v.exitAt)))
    throw invalid("That is not a viewing.");
  const before = db.prepare("SELECT short,exit FROM short_views WHERE id=?").get(v.id);
  if (before && before.short !== s.id) throw invalid("That viewing belongs to another short.");
  const { changes } = db.prepare(`INSERT INTO short_views(id,short,n,started_at,updated_at,duration,watch_ms,sound_ms,loops,pauses,seconds,exit,exit_at,failed)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET n=excluded.n,updated_at=excluded.updated_at,duration=excluded.duration,
    watch_ms=excluded.watch_ms,sound_ms=excluded.sound_ms,loops=excluded.loops,pauses=excluded.pauses,seconds=excluded.seconds,
    exit=excluded.exit,exit_at=excluded.exit_at,failed=excluded.failed WHERE excluded.n>short_views.n`)
    .run(v.id, s.id, v.n, v.startedAt, Date.now(), v.duration ?? null, Math.round(v.watchMs), Math.round(v.soundMs), v.loops, v.pauses,
      JSON.stringify(v.seconds.map((x) => Math.round(x || 0))), v.exit ?? null, v.exitAt ?? null, v.failed ? 1 : 0);
  if (!Number(changes) || !v.exit || before?.exit === v.exit) return;
  if (SETTLES.has(v.exit)) db.prepare("UPDATE shorts SET status='reviewed' WHERE id=? AND status='waiting'").run(s.id);
  if (row(s.id).status === "reviewed") bump(s.id);
}

/** What he wrote about this take: comments on the piece from when it was submitted until the next take of it was. */
const takeComments = (s) => db.prepare(`SELECT c.seq,c.id,c.time,c.payload
  FROM comment_items ci JOIN comments c ON c.seq=ci.seq WHERE ci.item=?1 AND c.time>=?2
  AND c.time<coalesce((SELECT min(submitted_at) FROM shorts WHERE item=?1 AND id>?3),9e15) ORDER BY c.seq`).all(s.item, s.submitted_at, s.id)
  .map(({ payload, ...c }) => { const { text, at, voice } = JSON.parse(payload); return { ...c, text, at: at ?? null, voice }; });
/** A comment was posted: the agent that submitted the piece has something new to read, even before he is done with it. */
export function commented(items) {
  for (const item of items) {
    const s = db.prepare("SELECT id FROM shorts WHERE item=? ORDER BY id DESC LIMIT 1").get(item);
    if (s) bump(s.id);
  }
}

/** One short with everything measured about it, and a line that says it in words. */
function report(s) {
  const views = db.prepare("SELECT * FROM short_views WHERE short=? ORDER BY started_at").all(s.id)
    .map(({ seconds, ...v }) => ({ ...v, seconds: JSON.parse(seconds) }));
  const media = D.getItem(s.media), kind = media?.kind;
  const ok = views.filter((v) => !v.failed);
  const duration = ok.find((v) => v.duration)?.duration ?? null;
  const n = duration ? Math.max(1, Math.ceil(duration)) : 0;
  const seconds = Array.from({ length: n }, (_, i) => ok.reduce((t, v) => t + (v.seconds[i] || 0), 0));
  const watch = ok.reduce((t, v) => t + v.watch_ms, 0) / 1000;
  const loops = ok.reduce((t, v) => t + v.loops, 0);
  // Share of the clip he has seen. A second counts once a fifth of it has played (the last one may be shorter).
  const seen = !duration ? null : loops ? 1 : Math.min(1, seconds.filter((ms) => ms >= 200).length / n);
  // The first time he moved on is the verdict. Coming back later is recorded, but he already knew the clip.
  const left = ok.find((v) => SETTLES.has(v.exit));
  // Waiting once more after he had finished it: what he did then still counts.
  const again = s.status === "waiting" && (s.reaction !== 0 || views.some((v) => SETTLES.has(v.exit)));
  const exitAt = left && duration && !loops ? Math.min(left.exit_at ?? 0, duration) : null;
  let verdict;
  if (s.status === "replaced") verdict = "Replaced by a newer take before he saw it";
  else if (!views.length && s.status === "waiting") verdict = "Waiting";
  else if (views.length && !ok.length) verdict = "It would not play";
  else {
    const how = !duration ? `looked for ${watch < 10 ? watch.toFixed(1) : Math.round(watch)}s`
      : loops > 1 ? `played it through ${loops} times` : loops ? "watched to the end"
      : exitAt != null ? `left at ${clock(exitAt)} of ${clock(duration)}` : `watched ${watch.toFixed(1)}s of ${clock(duration)}`;
    const say = [s.reaction === 1 ? "Liked" : s.reaction === -1 ? "SLOP" : "", how].filter(Boolean).join(", ");
    verdict = say[0].toUpperCase() + say.slice(1) + (again ? ". Waiting again" : s.status === "waiting" ? ", then closed the page. Still waiting" : "");
  }
  return { ...s, kind, ext: media?.path && extname(media.path), again, duration, watch, seen, loops, exitAt, seconds, verdict, comments: takeComments(s), views: views.map(({ seconds: _, ...v }) => v) };
}
export const analytics = () => db.prepare("SELECT * FROM shorts ORDER BY id DESC LIMIT 1000").all().map(report);

const round = (x) => (x == null ? undefined : Math.round(x * 10) / 10);
/** The same report, trimmed to what an agent needs to make the next take. */
function forAgent(r) {
  const most = Math.max(0, ...r.seconds);
  const again = r.seconds.flatMap((ms, i) => (r.loops + 1 < most / 1000 && ms === most ? [i] : []));
  return {
    short: r.id, title: r.title, take: r.take, revises: r.revises ?? undefined, agent: r.agent, project: r.project ?? undefined, thread: r.thread ?? undefined,
    description: r.note || undefined, item: r.item, status: r.status, verdict: r.verdict,
    reaction: r.reaction === 1 ? "like" : r.reaction === -1 ? "slop" : null, reacted_at_second: round(r.reaction_at),
    left_at_second: round(r.exitAt), duration_seconds: round(r.duration), watched_seconds: round(r.watch),
    share_seen: r.seen == null ? undefined : Math.round(r.seen * 100) / 100, plays_to_end: r.loops, viewings: r.views.length,
    pauses: r.views.reduce((t, v) => t + v.pauses, 0), sound_on: r.views.some((v) => v.sound_ms > 0),
    comments: r.comments.length ? r.comments.map((c) => ({ text: c.text, at_second: round(c.at), ...spoken(c.id, c.voice) })) : undefined,
    most_rewatched_seconds: again.length ? again : undefined,
  };
}

export async function shortsFeedback({ short, agent, project, thread, after = 0, waitSeconds = 0 } = {}) {
  if (!Number.isSafeInteger(after) || after < 0 || !Number.isInteger(waitSeconds) || waitSeconds < 0 || waitSeconds > 25)
    throw invalid("Use a non-negative cursor and a wait of 0 to 25 seconds.");
  const where = [], p = [];
  for (const [col, v] of [["id", short], ["agent", agent], ["project", project], ["thread", thread]]) if (v != null) { where.push(`${col}=?`); p.push(v); }
  const mine = where.length ? " AND " + where.join(" AND ") : "";
  const until = Date.now() + waitSeconds * 1000;
  let rows;
  while (true) {
    rows = db.prepare(`SELECT * FROM shorts WHERE feedback_seq>?${mine} ORDER BY feedback_seq LIMIT 50`).all(after, ...p);
    if (rows.length || Date.now() >= until) break;
    await delay(400);
  }
  const reports = rows.map(report);
  markFetched(reports.flatMap((r) => r.comments.map((c) => c.seq)));
  return {
    feedback: reports.map(forAgent), after: rows.at(-1)?.feedback_seq ?? after,
    still_waiting: db.prepare(`SELECT id AS short,title FROM shorts WHERE status='waiting'${mine} ORDER BY id LIMIT 100`).all(...p),
  };
}

/** /api/shorts. Agents read and submit; only the page itself may record a reaction or a viewing. */
export async function shortsRoute(req, [id, action], q, body, file) {
  if (req.method === "GET") {
    if (!id) return queue();
    if (id === "analytics") return analytics();
    if (id === "feedback") return shortsFeedback({ ...q, short: q.short && Number(q.short), after: Number(q.after ?? 0), waitSeconds: Number(q.waitSeconds ?? 0) });
  }
  if (req.method === "POST" && id === "requeue") {
    local(req);
    return { ids: requeue(body.undo), waiting: waitingCount() };
  }
  if (req.method === "POST" && !id) return submitShort(body.id || file({ ...body, description: undefined, note: undefined }).id, body);
  if (action === "reaction" || action === "view") {
    local(req);
    if (action === "view") recordView(id, body); else react(id, body.reaction, body.at);
    return { waiting: waitingCount() };
  }
  throw Object.assign(new Error("unknown route"), { status: 404 });
}
