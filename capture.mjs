// Only tool-returned media from explicitly linked T3 threads. Never import prompts,
// transcript text, provider request blobs or arbitrary paths found in output.
import { DatabaseSync } from "node:sqlite";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import * as D from "./db.mjs";

const { db } = D;
const home = homedir();
const t3 = process.env.MOODY_T3_DATA || join(home, ".t3/userdata");
const codex = process.env.CODEX_HOME || join(home, ".codex");
const claude = process.env.CLAUDE_CONFIG_DIR || join(home, ".claude");
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
export const invalid = (msg) => Object.assign(new Error(msg), { status: 400 });
db.exec(`
 CREATE TABLE IF NOT EXISTS connections (
   board TEXT PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
   thread TEXT NOT NULL, title TEXT NOT NULL, provider TEXT, error TEXT
 );
 CREATE TABLE IF NOT EXISTS capture_offsets (
   board TEXT REFERENCES connections(board) ON DELETE CASCADE,
   file TEXT, inode TEXT, pos INTEGER, PRIMARY KEY(board,file)
 );
 CREATE TABLE IF NOT EXISTS observations (
   board TEXT REFERENCES connections(board) ON DELETE CASCADE,
   item TEXT REFERENCES items(id), time INTEGER, origin TEXT, batch TEXT,
   PRIMARY KEY(board,item,batch)
 );
 CREATE INDEX IF NOT EXISTS captured_time ON observations(board,time);
`);
function query(file, sql, ...params) {
  const conn = new DatabaseSync(file, { readOnly: true });
  try {
    return conn.prepare(sql).all(...params);
  } finally {
    conn.close();
  }
}
const state = (sql, ...args) => query(join(t3, "statev2.sqlite"), sql, ...args);
export function threadUrl(id) {
  try {
    const env = readFileSync(join(t3, "environment-id"), "utf8").trim();
    return uuid.test(env) && uuid.test(id) ? `t3-thread://v2/${env}/${id}` : null;
  } catch {
    return null;
  }
}
export function connect(board, value) {
  if (value === null) {
    db.prepare("DELETE FROM connections WHERE board=?").run(board);
    return;
  }
  const link = String(value).trim().replace(/\/$/, "");
  const id = link.split("/").pop();
  if (!uuid.test(id)) throw invalid("Paste a T3 thread link or ID.");
  const env = readFileSync(join(t3, "environment-id"), "utf8").trim();
  if (link !== id && ![`t3-thread://v2/${env}/${id}`, `https://app.t3.codes/threads/${env}/${id}`].includes(link))
    throw invalid("Use a thread on this machine.");
  const [thread] = state(
    "SELECT title,default_provider,json_extract(payload_json,'$.modelSelection.model') model FROM orchestration_v2_projection_threads WHERE thread_id=? AND deleted_at IS NULL",
    id,
  );
  if (!thread) throw invalid("Thread not found on this machine.");
  if (connection(board)) throw invalid("Disconnect the existing thread first.");
  db.prepare("INSERT INTO connections(board,thread,title,provider) VALUES (?,?,?,?)").run(
    board,
    id,
    thread.title,
    thread.model?.includes("fable") ? "Fable" : thread.default_provider,
  );
}
export const connection = (board) => db.prepare("SELECT * FROM connections WHERE board=?").get(board);
function sources(thread) {
  const files = [];
  const rows = state(
    `SELECT provider,json_extract(payload_json,'$.nativeThreadRef.nativeId') id
    FROM orchestration_v2_projection_provider_threads WHERE thread_id=?`,
    thread,
  );
  for (const { provider, id } of rows) {
    if (!uuid.test(id)) continue;
    if (provider === "codex") {
      const paths = query(
        join(codex, "state_5.sqlite"),
        `WITH RECURSIVE family(id) AS
        (SELECT ? UNION SELECT child_thread_id FROM thread_spawn_edges JOIN family ON parent_thread_id=family.id)
        SELECT id,rollout_path FROM threads JOIN family USING(id)`,
        id,
      );
      for (const row of paths)
        if (existsSync(row.rollout_path)) files.push([row.rollout_path, row.id === id ? "Codex" : "Codex helper"]);
    } else if (provider === "claudeAgent" || provider === "claude") {
      const projects = join(claude, "projects");
      for (const folder of readdirSync(projects)) {
        const base = join(projects, folder, id);
        if (existsSync(base + ".jsonl")) files.push([base + ".jsonl", "Claude"]);
        const subs = join(base, "subagents");
        if (existsSync(subs))
          for (const file of readdirSync(subs))
            if (/^agent-[\w-]+\.jsonl$/.test(file)) files.push([join(subs, file), "Claude helper"]);
      }
    }
  }
  return files;
}

export function media(event) {
  const p = event.payload;
  const blocks =
    event.type === "response_item" && ["custom_tool_call_output", "function_call_output"].includes(p?.type)
      ? p.output
      : event.type === "user" && Array.isArray(event.message?.content)
        ? event.message.content.flatMap((b) =>
            b.type === "tool_result" && Array.isArray(b.content) ? b.content : [],
          )
        : [];
  const out = [];
  if (!Array.isArray(blocks)) return out;
  for (const b of blocks) {
    if (b?.type === "input_image" && typeof b.image_url === "string") out.push(b.image_url);
    if (["image", "audio", "video"].includes(b?.type) && b.source?.type === "base64")
      out.push("data:" + b.source.media_type + ";base64," + b.source.data);
    if (b?.type === "input_audio" && b.input_audio?.data)
      out.push("data:audio/" + b.input_audio.format + ";base64," + b.input_audio.data);
  }
  return out;
}
const formats = new Map(
  Object.entries({
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "audio/wav": "wav",
    "audio/mp3": "mp3",
    "audio/mpeg": "mp3",
    "video/mp4": "mp4",
    "video/webm": "webm",
  }),
);
const vault = join(D.DATA_DIR, "review");
mkdirSync(vault, { recursive: true });
export function snapshotPath(id, ext) {
  return join(vault, id + "." + ext);
}
function record(board, thread, url, time, origin, batch) {
  const mime = /^data:([^;,]+);base64,/.exec(url)?.[1];
  const ext = formats.get(mime);
  if (!ext) return;
  const bytes = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
  if (!bytes.length) return;
  const hash = createHash("sha256").update(bytes).digest("hex");
  const id = D.hid([board, thread, hash].join(":"));
  const path = snapshotPath(hash, ext);
  if (!existsSync(path)) writeFileSync(path, bytes, { mode: 0o600 });
  const title =
    origin +
    " · " +
    new Date(time).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
    });
  if (!D.getItem(id))
    D.upsertItem({ id, kind: mime.split("/")[0], path, title, source: "review", created_at: time, seen: true });
  db.prepare("INSERT OR IGNORE INTO observations VALUES (?,?,?,?,?)").run(board, id, time, origin, batch);
}

// Stop at the last newline. A writer can still be appending a large base64 block.
export async function scan({ board, thread }, file, origin) {
  const { size, ino } = statSync(file);
  const saved = db.prepare("SELECT * FROM capture_offsets WHERE board=? AND file=?").get(board, file);
  let pos = saved?.inode === String(ino) && saved.pos <= size ? saved.pos : 0;
  if (size === pos) return;
  // The unfinished line so far, in pieces: a base64 image can be one line of many chunks, and joining it again on every
  // chunk would copy it over and over.
  let tail = [];
  for await (const chunk of createReadStream(file, {
    start: pos,
    end: size - 1,
    encoding: "utf8",
    highWaterMark: 512 * 1024,
  })) {
    if (connection(board)?.thread !== thread) return;
    const lines = chunk.split("\n");
    if (lines.length === 1) {
      tail.push(chunk);
      continue;
    }
    lines[0] = tail.join("") + lines[0];
    tail = [lines.pop()];
    for (const line of lines) {
      pos += Buffer.byteLength(line) + 1;
      if (!line.includes("base64")) continue;
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        continue;
      }
      const time = Date.parse(event.timestamp);
      if (!Number.isFinite(time)) continue;
      for (const url of media(event))
        record(
          board,
          thread,
          url,
          time,
          connection(board).provider === "Fable" ? origin.replace("Claude", "Fable") : origin,
          D.hid(file + ":" + pos),
        );
    }
    if (lines.length)
      db.prepare("INSERT OR REPLACE INTO capture_offsets VALUES (?,?,?,?)").run(board, file, String(ino), pos);
  }
}
const running = new Set();
export async function refresh(c) {
  if (!c || running.has(c.board)) return;
  running.add(c.board);
  let error = null;
  try {
    const files = sources(c.thread);
    if (!files.length) error = "Waiting for a local Codex or Claude session.";
    for (const [path, label] of files) await scan(c, path, label);
  } catch (e) {
    console.warn("Media capture:", e.message);
    error = "Capture paused. Check local session access.";
  } finally {
    db.prepare("UPDATE connections SET error=? WHERE board=? AND thread=?").run(error, c.board, c.thread);
    running.delete(c.board);
  }
}
export function startCapture() {
  const tick = () => db.prepare("SELECT * FROM connections").all().forEach(refresh);
  tick();
  setInterval(tick, 8000).unref();
}
export function history(board) {
  return db
    .prepare(
      `SELECT i.id,i.kind,i.title,i.flag,i.w,i.h,i.duration,i.tags,i.note, o.origin,o.batch,
    min(o.time) created_at, count(*) repeats FROM observations o JOIN items i ON o.item=i.id
    WHERE o.board=? GROUP BY o.item ORDER BY created_at DESC,min(o.rowid)`,
    )
    .all(board)
    .map((i) => ({ ...i, tags: i.tags.split(",").filter(Boolean) }));
}
