import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { homedir } from "node:os";
import { join, extname } from "node:path";
import { copyFile, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import * as D from "./db.mjs";
import { connect, connection, history, invalid, refresh, snapshotPath } from "./capture.mjs";

const { db } = D;
const run = promisify(execFile);
db.exec(`
 CREATE TABLE IF NOT EXISTS results (
   version INTEGER PRIMARY KEY, board TEXT REFERENCES boards(id) ON DELETE CASCADE,
   item TEXT REFERENCES items(id), stage TEXT, time INTEGER, take INTEGER, changes TEXT
 );
 CREATE TABLE IF NOT EXISTS feedback (
   id TEXT PRIMARY KEY, board TEXT REFERENCES boards(id) ON DELETE CASCADE,
   thread TEXT, time INTEGER, payload TEXT, status TEXT
 );
`);
function checkMedia(item) {
  if (!item?.path || !["image", "audio", "video"].includes(item.kind))
    throw invalid("Choose a local image, audio file or video.");
  if (!/^\.(jpg|jpeg|webp|png|gif|mp4|webm|mov|m4v|wav|mp3|m4a|flac)$/i.test(extname(item.path)))
    throw invalid("Unsupported media format.");
}
async function freeze(item) {
  checkMedia(item);
  if (item.source === "review") return item;
  const id = D.hid(randomUUID());
  const path = snapshotPath(id, extname(item.path).slice(1));
  const before = await stat(item.path);
  await copyFile(item.path, path);
  const after = await stat(item.path);
  if (before.size !== after.size || before.mtimeMs !== after.mtimeMs)
    throw invalid("File changed during copy. Try again after rendering.");
  D.upsertItem({ id, kind: item.kind, title: item.title, path, source: "review", seen: true });
  return D.getItem(id);
}
export async function publish(board, id, stage = "Draft", changes = "", sameTake = null) {
  if (!["Draft", "Final"].includes(stage)) throw invalid("Choose Draft or Final.");
  const latest = db.prepare("SELECT take,changes FROM results WHERE board=? ORDER BY version DESC").get(board);
  if (typeof changes !== "string" || changes.length > 500) throw invalid("Use a short description.");
  if (sameTake != null && latest?.take !== sameTake) throw invalid("The latest take changed. Please refresh.");
  if (latest && sameTake == null && !changes.trim())
    throw invalid("Describe the new creative direction or choose another render of the latest take.");
  const take = sameTake ?? (latest?.take || 0) + 1;
  const item = await freeze(D.getItem(id));
  const version = db
    .prepare("INSERT INTO results(board,item,stage,time,take,changes) VALUES(?,?,?,?,?,?)")
    .run(board, item.id, stage, Date.now(), take, sameTake ? latest.changes : changes.trim()).lastInsertRowid;
  return { version, stage, take, item: item.id };
}
export function recoverSends() {
  db.prepare("UPDATE feedback SET status='Check thread' WHERE status='Sending'").run();
}
export function review(board) {
  const link = connection(board);
  const versions = db
    .prepare(
      `SELECT r.version,r.stage,r.take,r.changes,r.time,i.kind,i.id,i.title FROM results r
    JOIN items i ON r.item=i.id WHERE board=? ORDER BY version DESC`,
    )
    .all(board);
  const notes = db
    .prepare("SELECT * FROM feedback WHERE board=? ORDER BY time DESC")
    .all(board)
    .map(({ payload, ...row }) => ({ ...row, ...JSON.parse(payload) }));
  return { link, versions, notes, history: history(board) };
}
export async function deliver(thread, message) {
  const bin = process.env.MOODY_T3_BIN || join(homedir(), ".t3/bin/t3");
  // T3 queues busy threads. Never interrupt a running render.
  await run(bin, ["thread", "send", "--json", thread, message], { timeout: 30000 });
}
export async function feedback(board, body, base, send = deliver) {
  const link = connection(board.id);
  if (!link || link.thread !== body.thread) throw invalid("Thread changed. Reopen feedback.");
  const { id, version, comparison, detail, at, end, ids = [], text = "" } = body;
  if (
    !Array.isArray(ids) ||
    ids.length > 100 ||
    !ids.every((x) => typeof x === "string") ||
    typeof text !== "string" ||
    text.length > 4000 ||
    !/^[a-f0-9-]{36}$/.test(id)
  )
    throw invalid("Invalid feedback. Select up to 100 items.");
  const result =
    version == null
      ? null
      : db.prepare("SELECT * FROM results WHERE board=? AND version=?").get(board.id, version);
  if (version != null && !result) throw invalid("Unknown result.");
  const right =
    comparison == null
      ? null
      : db.prepare("SELECT * FROM results WHERE board=? AND version=?").get(board.id, comparison);
  if (comparison != null && (!right || !result || right.take === result.take))
    throw invalid("Invalid comparison.");
  if (detail && (result || ids.length !== 1 || ids[0] !== detail)) throw invalid("Select one media item.");
  const cut = detail ? D.getItem(detail) : result && D.getItem(result.item);
  if (
    (at != null && (!cut || cut.kind === "image" || !Number.isFinite(at) || at < 0)) ||
    (end != null && (at == null || !Number.isFinite(end) || end <= at))
  )
    throw invalid("Invalid time range.");
  if (!text.trim() && !ids.length) throw invalid("Add a comment or select references.");
  const allowed = new Set([...D.deepItems(board.id), ...history(board.id)].map((x) => x.id));
  if (!ids.every((x) => allowed.has(x))) throw invalid("Selection no longer belongs to this board.");
  const previous = db
    .prepare("SELECT status,thread,payload FROM feedback WHERE id=? AND board=?")
    .get(id, board.id);
  if (previous && previous.thread !== body.thread) throw invalid("Thread changed. Reopen feedback.");
  if (previous && previous.status !== "Failed") return { status: previous.status };
  const refs = ids.map((x) => D.getItem(x));
  const payload = { version, comparison, detail, at, end, text, ids, flags: refs.map((it) => it.flag) };
  db.prepare(
    `INSERT INTO feedback VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
    payload=excluded.payload,status=excluded.status,time=excluded.time WHERE feedback.board=excluded.board AND feedback.thread=excluded.thread AND feedback.status='Failed'`,
  ).run(id, board.id, body.thread, Date.now(), JSON.stringify(payload), "Sending");
  if (!db.prepare("SELECT changes() n").get().n) throw invalid("Feedback already submitted.");
  const set = (status) => db.prepare("UPDATE feedback SET status=? WHERE id=?").run(status, id);
  try {
    const lines = [
      "Denzell’s feedback on " + board.name,
      base + "/#board/" + board.id,
      "For review drafts on this board, use the MoodyBoards MCP at " + base + "/mcp (add_item, then publish_result).",
    ];
    if (result)
      lines.push(
        (right ? "Left · " : "") +
          "Take " +
          result.take +
          ", result " +
          version +
          " (" +
          result.stage +
          "): " +
          cut.path,
      );
    if (right)
      lines.push(
        "Right · Take " +
          right.take +
          ", result " +
          right.version +
          " (" +
          right.stage +
          "): " +
          D.getItem(right.item).path,
      );
    if (detail) lines.push("Viewing " + cut.title + ": " + (cut.path || cut.url));
    if (at != null) {
      lines.push(
        (right ? "Left and right at " : "At ") + at + " seconds" + (end != null ? " to " + end + " seconds" : ""),
      );
      if (cut.kind === "video") {
        const frame = snapshotPath(id, "jpg");
        await run(
          "ffmpeg",
          ["-loglevel", "error", "-y", "-ss", String(at), "-i", cut.path, "-frames:v", "1", frame],
          { timeout: 15000 },
        );
        if (!(await stat(frame)).size) throw invalid("Choose a frame before the end of the video.");
        lines.push("Paused frame: " + frame);
      }
    }
    for (const [i, item] of refs.entries())
      lines.push(
        i +
          1 +
          ". " +
          ["Disliked", "Reference", "Liked"][item.flag + 1] +
          " · " +
          item.title +
          " — " +
          (item.path || item.url || base + "/#item/" + item.id),
      );
    lines.push(text.trim() || "Use these ratings and references to inform the next pass.");
    if (connection(board.id)?.thread !== body.thread) throw invalid("Thread disconnected.");
    await send(body.thread, lines.join("\n"));
    set("Sent to T3");
    return { status: "Sent to T3" };
  } catch (err) {
    const uncertain = err.killed || err.code === "ETIMEDOUT";
    set(uncertain ? "Check thread" : "Failed");
    if (err.status) throw err;
    throw invalid(
      uncertain
        ? "Timed out. Check the thread before sending again."
        : "Could not send. Check T3 and the selected media, then retry.",
    );
  }
}

export async function reviewRoute(req, board, body, port) {
  if (req.method === "GET") return review(board.id);
  const host = req.headers.host;
  const origin = req.headers.origin;
  if (
    req.method !== "POST" ||
    !/^(localhost|127\.0\.0\.1|moody\.localhost)(:\d+)?$/.test(host) ||
    !["http://" + host, "https://" + host].includes(origin) ||
    req.headers["x-moody-review"] !== "1"
  )
    throw Object.assign(new Error("Open the board locally to make changes."), { status: 403 });
  if (body.action === "connect") {
    connect(board.id, body.thread);
    void refresh(connection(board.id));
  } else if (body.action === "publish")
    await publish(board.id, body.item, body.stage, body.changes, body.sameTake);
  else if (body.action === "send") return feedback(board, body, "http://127.0.0.1:" + port);
  else throw invalid("Unknown review action.");
  return review(board.id);
}
