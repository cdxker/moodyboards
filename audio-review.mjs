// Audio review on a board's published versions: a waveform for each take, a comparison between two takes (from the
// optional `signal` command, or an estimate made here when it is missing), which later version addresses each
// critique, Denzell's approval of one exact master, and review notes agents write, kept apart from his comments.
//
// Signal is a separate, optional program. MoodyBoards runs `signal compare --json -- <A> <B>` with execFile (no
// shell), reads JSON from stdout and falls back to its own estimate whenever the command is absent or unusable.
import { spawn, execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { accessSync, constants, createReadStream, statSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";
import * as D from "./db.mjs";
import { invalid } from "./capture.mjs";
import { local, review, reviewRoute } from "./review.mjs";

const { db } = D;
db.exec(`
 CREATE TABLE IF NOT EXISTS agent_notes (
   seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
   board TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE, version INTEGER NOT NULL,
   at REAL, until REAL, text TEXT NOT NULL, agent TEXT NOT NULL, thread TEXT, time INTEGER NOT NULL
 );
 CREATE INDEX IF NOT EXISTS board_agent_notes ON agent_notes(board,version,seq);
 CREATE TABLE IF NOT EXISTS critique_links (
   note TEXT PRIMARY KEY, board TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
   version INTEGER NOT NULL, by TEXT NOT NULL, agent TEXT, time INTEGER NOT NULL
 );
 CREATE TABLE IF NOT EXISTS approvals (
   seq INTEGER PRIMARY KEY AUTOINCREMENT, board TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
   version INTEGER NOT NULL, item TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL, mtime REAL NOT NULL,
   note TEXT, time INTEGER NOT NULL, revoked_at INTEGER
 );
 CREATE TABLE IF NOT EXISTS waveforms (item TEXT PRIMARY KEY, stamp TEXT NOT NULL, data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS comparisons (a TEXT NOT NULL, b TEXT NOT NULL, stamp TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(a,b));
`);

const HEX32 = /^[0-9a-f]{32}$/;
const newId = () => randomUUID().replaceAll("-", "");
const stampOf = (path) => {
  const s = statSync(path);
  return s.size + ":" + s.mtimeMs;
};
const versionRow = (board, version) =>
  Number.isSafeInteger(version)
    ? db.prepare("SELECT r.version,r.take,r.stage,r.time,r.item,i.kind,i.path,i.title FROM results r JOIN items i ON i.id=r.item WHERE r.board=? AND r.version=?").get(board, version)
    : undefined;

// ---------- Waveforms ----------

const RATE = 11025; // enough for a picture and a loudness estimate
const FINE = 50; // peaks per second before they are thinned for the picture
const WINDOW = 0.2; // seconds per loudness window, for the estimate
const FLOOR = -90;
const db10 = (power) => (power > 1e-9 ? Math.max(FLOOR, 10 * Math.log10(power)) : FLOOR);
const round = (n, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

/** Peaks for drawing and loudness windows for comparing, from mono float samples at RATE, delivered in chunks. */
export function analyser() {
  const per = Math.round(RATE / FINE), perWindow = Math.round(RATE * WINDOW);
  const fine = [], windows = [];
  let peak = 0, inFine = 0, power = 0, inWindow = 0, total = 0;
  return {
    push(samples) {
      for (const x of samples) {
        const a = Math.abs(x);
        if (a > peak) peak = a;
        power += x * x;
        total++;
        if (++inFine === per) { fine.push(peak); peak = 0; inFine = 0; }
        if (++inWindow === perWindow) { windows.push(power / perWindow); power = 0; inWindow = 0; }
      }
    },
    done(buckets = 1200) {
      if (inFine) fine.push(peak);
      if (inWindow) windows.push(power / inWindow);
      const n = Math.min(buckets, fine.length);
      const peaks = Array.from({ length: n }, (_, i) => {
        let m = 0;
        for (let j = Math.floor((i * fine.length) / n); j < Math.floor(((i + 1) * fine.length) / n); j++) m = Math.max(m, fine[j]);
        return round(Math.min(1, m));
      });
      return { duration: round(total / RATE), peaks, window: WINDOW, levels: windows.map((p) => round(db10(p), 1)), loudness: round(loudness(windows), 2) };
    },
  };
}
/** Mean power of the windows that are not near silence, in dBFS: a plain, gated loudness estimate. */
function loudness(windows) {
  const loud = windows.filter((p) => db10(p) > -60);
  const use = loud.length ? loud : windows;
  return use.length ? db10(use.reduce((s, p) => s + p, 0) / use.length) : FLOOR;
}

const pendingWaves = new Map();
/** The waveform of an audio or video item, made once with ffmpeg and kept in SQLite. */
export async function waveform(id) {
  const it = D.getItem(id);
  if (!it || !["audio", "video"].includes(it.kind) || !it.path) throw invalid("Choose an audio or video file.");
  let stamp;
  try { stamp = stampOf(it.path); } catch { throw Object.assign(new Error("The file is missing."), { status: 404 }); }
  const cached = db.prepare("SELECT data FROM waveforms WHERE item=? AND stamp=?").get(id, stamp);
  if (cached) return JSON.parse(cached.data);
  if (!pendingWaves.has(id))
    pendingWaves.set(id, decode(it.path).then((wave) => {
      db.prepare("INSERT INTO waveforms(item,stamp,data) VALUES (?,?,?) ON CONFLICT(item) DO UPDATE SET stamp=excluded.stamp,data=excluded.data")
        .run(id, stamp, JSON.stringify(wave));
      return wave;
    }).finally(() => pendingWaves.delete(id)));
  return pendingWaves.get(id);
}
function decode(path) {
  return new Promise((ok, bad) => {
    const ff = spawn("ffmpeg", ["-v", "error", "-nostdin", "-i", path, "-vn", "-ac", "1", "-ar", String(RATE), "-f", "f32le", "pipe:1"], { stdio: ["ignore", "pipe", "pipe"] });
    const a = analyser();
    let rest = Buffer.alloc(0), err = "";
    const timer = setTimeout(() => ff.kill("SIGKILL"), 120000);
    ff.stdout.on("data", (chunk) => {
      const buf = rest.length ? Buffer.concat([rest, chunk]) : chunk;
      const whole = buf.length - (buf.length % 4);
      a.push(new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + whole)));
      rest = buf.subarray(whole);
    });
    ff.stderr.on("data", (c) => { if (err.length < 2000) err += c; });
    ff.on("error", (e) => { clearTimeout(timer); bad(Object.assign(new Error(e.code === "ENOENT" ? "ffmpeg is not installed, so there is no waveform." : e.message), { status: 503 })); });
    ff.on("close", (code) => {
      clearTimeout(timer);
      const wave = a.done();
      if (code !== 0 || !wave.peaks.length) bad(Object.assign(new Error("Couldn’t read the sound in this file." + (err ? " " + err.trim().split("\n")[0] : "")), { status: 422 }));
      else ok(wave);
    });
  });
}

// ---------- Comparing two takes ----------

/** Where `signal` is: MOODY_SIGNAL_BIN (an absolute path, or "off"), else `signal` on PATH. */
export function signalCommand(env = process.env) {
  const set = env.MOODY_SIGNAL_BIN;
  if (set === "off" || set === "0") return null;
  const executable = (p) => { try { accessSync(p, constants.X_OK); return statSync(p).isFile(); } catch { return false; } };
  if (set) return isAbsolute(set) && executable(set) ? set : null;
  for (const dir of (env.PATH || "").split(delimiter)) if (dir && isAbsolute(dir) && executable(join(dir, "signal"))) return join(dir, "signal");
  return null;
}

/** Signal's answer, checked. Extra fields are allowed and passed through under `signal`. Throws on anything else. */
export function parseSignal(stdout) {
  let j;
  try { j = JSON.parse(stdout); } catch { throw new Error("Signal did not print JSON."); }
  const num = (n) => typeof n === "number" && Number.isFinite(n);
  if (!j || j.version !== 1 || !num(j.durationA) || !num(j.durationB) || !num(j.gainDbB) || !Array.isArray(j.changes) || j.durationA < 0 || j.durationB < 0)
    throw new Error("Signal answered in a shape MoodyBoards does not read (expected version 1).");
  const longest = Math.max(j.durationA, j.durationB);
  const changes = j.changes
    .filter((c) => c && num(c.start) && num(c.end) && c.end > c.start)
    .map((c) => ({ start: round(Math.max(0, c.start)), end: round(Math.min(longest || c.end, c.end)) }))
    .filter((c) => c.end > c.start)
    .sort((a, b) => a.start - b.start)
    .slice(0, 500);
  return { durationA: round(j.durationA), durationB: round(j.durationB), gainDbB: round(j.gainDbB, 2), changes };
}

/** Run `signal compare --json -- A B` without a shell. Paths go through as single arguments, whatever they contain. */
export function runSignal(bin, a, b, { timeout = 180000 } = {}) {
  if (!isAbsolute(a) || !isAbsolute(b)) return Promise.reject(new Error("Signal needs absolute paths."));
  return new Promise((ok, bad) => {
    execFile(bin, ["compare", "--json", "--", a, b], { timeout, maxBuffer: 4 << 20, shell: false, windowsHide: true, encoding: "utf8" }, (e, stdout, stderr) => {
      if (e) {
        const why = e.code === "ENOENT" ? "Signal is not installed." : e.killed ? "Signal took too long." : (String(stderr || "").trim().split("\n")[0] || "Signal could not compare these files.");
        return bad(Object.assign(new Error(why), { missing: e.code === "ENOENT" }));
      }
      try { ok(parseSignal(stdout)); } catch (err) { bad(err); }
    });
  });
}

/** A comparison made here from two waveforms: loudness difference and the stretches where the level differs
 *  after matching. Rougher than Signal: it reads level only and assumes the takes line up in time. */
export function estimateCompare(wa, wb, { threshold = 3, gap = 0.6, shortest = 0.4 } = {}) {
  const gainDbB = round(wa.loudness - wb.loudness, 2);
  const w = wa.window;
  const n = Math.min(wa.levels.length, wb.levels.length);
  const changes = [];
  for (let i = 0; i < n; i++) {
    const a = Math.max(-60, wa.levels[i]), b = Math.max(-60, wb.levels[i] + gainDbB);
    if (Math.abs(a - b) < threshold || (a <= -60 && b <= -60)) continue;
    const start = round(i * w), end = round((i + 1) * w);
    const last = changes.at(-1);
    if (last && start - last.end <= gap) last.end = end;
    else changes.push({ start, end });
  }
  const shorter = Math.min(wa.duration, wb.duration), longer = Math.max(wa.duration, wb.duration);
  if (longer - shorter > 0.5) {
    const last = changes.at(-1);
    if (last && shorter - last.end <= gap) last.end = round(longer);
    else changes.push({ start: round(shorter), end: round(longer) });
  }
  return { durationA: wa.duration, durationB: wb.duration, gainDbB, changes: changes.filter((c) => c.end - c.start >= shortest) };
}

const pendingCompare = new Map();
/** Compare two audio items: Signal when it is there and works, otherwise the estimate. Kept per pair of files. */
export async function compare(aId, bId, { env = process.env } = {}) {
  const items = [D.getItem(aId), D.getItem(bId)];
  if (items.some((it) => !it || !["audio", "video"].includes(it.kind) || !it.path)) throw invalid("Choose two audio files to compare.");
  // Only published versions (frozen snapshots) are compared, so a page or agent cannot point Signal at any file.
  if (items.some((it) => it.source !== "review")) throw invalid("Compare published versions of a board.");
  let stamp;
  try { stamp = items.map((it) => stampOf(it.path)).join("|"); } catch { throw Object.assign(new Error("A file is missing."), { status: 404 }); }
  const bin = signalCommand(env);
  const key = aId + "|" + bId + "|" + stamp + "|" + (bin || "");
  const cached = db.prepare("SELECT data FROM comparisons WHERE a=? AND b=? AND stamp=?").get(aId, bId, stamp + "|" + (bin || ""));
  if (cached) return JSON.parse(cached.data);
  if (!pendingCompare.has(key))
    pendingCompare.set(key, (async () => {
      let result, signal;
      if (bin) {
        try {
          result = { source: "signal", ...(await runSignal(bin, items[0].path, items[1].path)) };
          signal = { available: true };
        } catch (e) {
          signal = { available: !e.missing, error: e.message };
        }
      } else signal = { available: false };
      if (!result) result = { source: "estimate", ...estimateCompare(await waveform(aId), await waveform(bId)) };
      const out = { a: aId, b: bId, ...result, signal };
      // A failed Signal run is not kept, so the next look tries again.
      if (!signal.error)
        db.prepare("INSERT INTO comparisons(a,b,stamp,data) VALUES (?,?,?,?) ON CONFLICT(a,b) DO UPDATE SET stamp=excluded.stamp,data=excluded.data")
          .run(aId, bId, stamp + "|" + (bin || ""), JSON.stringify(out));
      return out;
    })().finally(() => pendingCompare.delete(key)));
  return pendingCompare.get(key);
}

// ---------- Agent review notes ----------

/** A timestamped review note from an agent on one published version. It is never one of Denzell's comments: it
 *  does not reach watch_board, comment counts or Shorts, and it cannot approve anything. */
export function postAgentNote(board, { id, version, at, end, text, agent, thread } = {}) {
  const v = version == null
    ? db.prepare("SELECT version FROM results WHERE board=? ORDER BY version DESC").get(board)?.version
    : version;
  const row = versionRow(board, v);
  if (!row) throw invalid(version == null ? "This board has no published version yet." : "Unknown version on this board.");
  if (typeof agent !== "string" || !agent.trim() || agent.length > 40) throw invalid("Say which agent you are (agent, up to 40 characters).");
  if (typeof text !== "string" || !text.trim() || text.length > 4000) throw invalid("Write a review note of up to 4000 characters.");
  if (thread != null && (typeof thread !== "string" || thread.length > 300)) throw invalid("Use a short thread link.");
  if (id != null && (typeof id !== "string" || !HEX32.test(id))) throw invalid("Use a 32-character hex id, or leave it out.");
  const timed = ["audio", "video"].includes(row.kind);
  for (const t of [at, end]) if (t != null && (!timed || typeof t !== "number" || !Number.isFinite(t) || t < 0 || t > 86400)) throw invalid("Invalid playback position.");
  if (end != null && (at == null || end <= at)) throw invalid("end must come after at.");
  id ??= newId();
  const prev = db.prepare("SELECT * FROM agent_notes WHERE id=?").get(id);
  if (prev) {
    if (prev.board !== board || prev.text !== text.trim()) throw invalid("This note has already been posted.");
    return shapeAgentNote(prev);
  }
  if (db.prepare("SELECT count(*) n FROM agent_notes WHERE board=? AND version=?").get(board, v).n >= 500) throw invalid("This version already has 500 agent notes.");
  db.prepare("INSERT INTO agent_notes(id,board,version,at,until,text,agent,thread,time) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(id, board, v, at ?? null, end ?? null, text.trim(), agent.trim(), thread ?? null, Date.now());
  return shapeAgentNote(db.prepare("SELECT * FROM agent_notes WHERE id=?").get(id));
}
const shapeAgentNote = (r) => ({ id: r.id, version: r.version, at: r.at ?? undefined, end: r.until ?? undefined, text: r.text, agent: r.agent, thread: r.thread ?? undefined, time: r.time, author: "agent" });
export const agentNotes = (board) => db.prepare("SELECT * FROM agent_notes WHERE board=? ORDER BY time DESC,seq DESC").all(board).map(shapeAgentNote);

// ---------- Which later version addresses a critique ----------

/** A critique on this board: one of Denzell's comments on a draft, or an agent's note. */
function critique(board, note) {
  if (typeof note !== "string" || !HEX32.test(note)) return null;
  const human = db.prepare("SELECT payload FROM comments WHERE id=? AND board=?").get(note, board);
  if (human) {
    const { version } = JSON.parse(human.payload);
    return version == null ? null : { version, author: "human" };
  }
  const agent = db.prepare("SELECT version FROM agent_notes WHERE id=? AND board=?").get(note, board);
  return agent ? { version: agent.version, author: "agent" } : null;
}

/** Record that `version` addresses the critique `note`, or clear it with version null.
 *  Denzell (by "human") can set, change, confirm or clear any link. An agent can claim a version only where he has
 *  not decided, and clear only its own claims. */
export function address(board, note, version, { by = "human", agent = null } = {}) {
  if (!["human", "agent"].includes(by)) throw invalid("Unknown author.");
  if (by === "agent" && (typeof agent !== "string" || !agent.trim() || agent.length > 40)) throw invalid("Say which agent you are.");
  const c = critique(board, note);
  if (!c) throw invalid("That critique is not on a draft of this board.");
  const prev = db.prepare("SELECT * FROM critique_links WHERE note=?").get(note);
  if (by === "agent" && prev?.by === "human") throw invalid("Denzell has already decided which version addresses this.");
  if (by === "agent" && version == null && prev && prev.agent !== agent.trim()) throw invalid("Only the agent that made a claim can withdraw it.");
  if (version == null) {
    db.prepare("DELETE FROM critique_links WHERE note=?").run(note);
    return null;
  }
  const v = versionRow(board, version);
  if (!v) throw invalid("Unknown version on this board.");
  if (v.version <= c.version) throw invalid("Choose a version published after the one this critique is about.");
  db.prepare(`INSERT INTO critique_links(note,board,version,by,agent,time) VALUES (?,?,?,?,?,?)
    ON CONFLICT(note) DO UPDATE SET version=excluded.version,by=excluded.by,agent=excluded.agent,time=excluded.time`)
    .run(note, board, v.version, by, by === "agent" ? agent.trim() : null, Date.now());
  return links(board)[note];
}
export const links = (board) =>
  Object.fromEntries(db.prepare("SELECT * FROM critique_links WHERE board=?").all(board)
    .map((r) => [r.note, { version: r.version, by: r.by, agent: r.agent ?? undefined, time: r.time }]));

// ---------- Approving one exact master ----------

function sha256(path) {
  return new Promise((ok, bad) => {
    const h = createHash("sha256");
    createReadStream(path).on("error", bad).on("data", (c) => h.update(c)).on("end", () => ok(h.digest("hex")));
  });
}
/** Denzell approves one published version as the master. Only the page can call this (see boardReviewRoute); no
 *  agent tool reaches it. The approval names the frozen file and its sha256, and replaces any earlier approval. */
export async function approve(board, version, note = "") {
  const v = versionRow(board, version);
  if (!v) throw invalid("Choose a published version of this board.");
  if (typeof note !== "string" || note.length > 500) throw invalid("Use a short note.");
  let s;
  try { s = statSync(v.path); } catch { throw invalid("The published file is missing."); }
  const hash = await sha256(v.path);
  const now = Date.now();
  db.exec("BEGIN");
  try {
    db.prepare("UPDATE approvals SET revoked_at=? WHERE board=? AND revoked_at IS NULL").run(now, board);
    db.prepare("INSERT INTO approvals(board,version,item,sha256,size,mtime,note,time) VALUES (?,?,?,?,?,?,?,?)")
      .run(board, v.version, v.item, hash, s.size, s.mtimeMs, note.trim() || null, now);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return approval(board);
}
export function revoke(board, version) {
  const r = db.prepare("UPDATE approvals SET revoked_at=? WHERE board=? AND version=? AND revoked_at IS NULL").run(Date.now(), board, version);
  if (!r.changes) throw invalid("That version is not the approved master.");
  return approval(board);
}
/** The approved master, if any, and whether its file is still the one that was approved (same size and time). */
export function approval(board) {
  const r = db.prepare("SELECT a.*,r.take,r.stage FROM approvals a JOIN results r ON r.board=a.board AND r.version=a.version WHERE a.board=? AND a.revoked_at IS NULL ORDER BY a.seq DESC").get(board);
  if (!r) return null;
  let intact = false;
  try { const path = D.getItem(r.item)?.path; const s = statSync(path); intact = s.size === r.size && s.mtimeMs === r.mtime; } catch {}
  return { version: r.version, take: r.take, stage: r.stage, item: r.item, sha256: r.sha256, size: r.size, note: r.note ?? undefined, time: r.time, by: "human", intact };
}

// ---------- What the page and agents see ----------

/** The review extras for a board, added to review(board). */
export function reviewExtras(board) {
  return { agentNotes: agentNotes(board), links: links(board), approval: approval(board), signal: { available: !!signalCommand() } };
}
export const fullReview = (board) => ({ ...review(board), ...reviewExtras(board) });

/** The whole review state for an agent: versions, his critiques and what addresses them, agent notes, the approval. */
export function reviewState(board) {
  const r = fullReview(board);
  const kept = db.prepare("SELECT version,item FROM results WHERE board=?").all(board);
  const paths = new Map(kept.map((k) => [k.version, D.getItem(k.item)?.path]));
  return {
    board,
    versions: r.versions.map((v) => ({ version: v.version, take: v.take, stage: v.stage, kind: v.kind, changes: v.changes || undefined, time: new Date(v.time).toISOString(), path: paths.get(v.version), approved: r.approval?.version === v.version || undefined })),
    approval: r.approval,
    critiques: r.notes.filter((n) => n.version != null).map((n) => ({ id: n.id, version: n.version, at: n.at, text: n.text, time: new Date(n.time).toISOString(), author: "human", addressedBy: r.links[n.id] })),
    agentNotes: r.agentNotes.map((n) => ({ ...n, time: new Date(n.time).toISOString(), addressedBy: r.links[n.id] })),
    signal: r.signal,
  };
}

/** The board's review route with the audio review actions. Approving and changing links need the page itself. */
export async function boardReviewRoute(req, board, body) {
  const actions = { approve: 1, revoke: 1, address: 1 };
  if (req.method === "GET") return fullReview(board.id);
  if (!actions[body.action]) {
    await reviewRoute(req, board, body);
    return fullReview(board.id);
  }
  local(req);
  if (body.action === "approve") await approve(board.id, body.version, body.note ?? "");
  else if (body.action === "revoke") revoke(board.id, body.version);
  else address(board.id, body.note, body.version ?? null, { by: "human" });
  return fullReview(board.id);
}
