// MoodyBoards: a Lightroom-style library and Midjourney-style moodboards for everything Denzell makes.
// One process serves the page (/), the JSON API (/api), local media (/file, /thumb), print pages for the
// reMarkable (/print) and an MCP endpoint for agents (/mcp). Node standard library only.
// The page is the React app in web/, built to web/dist (cd web && npm run build).
import { startCapture } from "./capture.mjs";
import { journal, commentsRoute, local, moveComment, trusted, voicePath, watchBoard } from "./review.mjs";
import { boardReviewRoute, compare, waveform } from "./audio-review.mjs";
import http from "node:http";
import { createReadStream, existsSync, statSync, readFileSync } from "node:fs";
import { join, extname, resolve, basename } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import * as D from "./db.mjs";
import { reindex } from "./indexer.mjs";
import { addItem, handleMcp } from "./mcp.mjs";
import { commented, shortsRoute } from "./shorts.mjs";
import { voiceRoute } from "./voice.mjs";
import { renderPrint, exportBoard } from "./print.mjs";
import { renderEmail } from "./mail.mjs";

const run = promisify(execFile);
const PORT = Number(process.env.PORT || 5230);
const PUBLIC = resolve(process.env.MOODY_WEB || join(import.meta.dirname, "web", "dist"));
const APP = join(PUBLIC, "index.html");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".mp4": "video/mp4",
  ".mov": "video/quicktime", ".webm": "video/webm", ".m4v": "video/mp4", ".mp3": "audio/mpeg", ".wav": "audio/wav",
  ".m4a": "audio/mp4", ".flac": "audio/flac", ".pdf": "application/pdf", ".json": "application/json" };

const json = (res, code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const readBody = (req) => new Promise((ok, bad) => {
  let s = ""; req.on("data", (c) => { s += c; if (s.length > 5e6) req.destroy(); });
  req.on("end", () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { bad(e); } });
});

// Media (/file, /thumb, /audio, /exports) is cached for an hour. The built app's /assets/* have content hashes in
// their names, so they are cached for good; its HTML pages are revalidated on every load so a new build shows up right away.
// A player drops its request when you scroll on, so the file is closed along with it.
function stream(res, p, range) {
  const file = createReadStream(p, range);
  res.on("close", () => file.destroy());
  file.on("error", () => res.destroy());
  file.pipe(res);
}
// Every file says which version it is, so a revisit after the hour asks "still this one?" and gets a 304 with no body
// instead of the whole file again. The ETag is strong: inode, size, and mtime and ctime to the nanosecond. ctime moves on
// every write and every utimes, so an edit in place that keeps the size and puts the mtime back still changes the tag.
// Last-Modified is the later of the two, to the second. A file changed in the last second has no validators at all: a
// coarse filesystem clock could give two quick edits the same times. A range is cached like the whole file, and If-Range
// resumes it only for the same ETag; a date can't tell two versions within a second apart, so it gets the whole file.
function validate(req, res, st, cache) {
  res.setHeader("cache-control", cache);
  const changed = st.ctimeNs > st.mtimeNs ? st.ctimeNs : st.mtimeNs, settled = Date.now() - Number(changed / 1000000n) > 1000;
  const tag = settled && `"${[st.ino, st.size, st.mtimeNs, st.ctimeNs].map((n) => n.toString(36)).join("-")}"`;
  const second = Number(changed / 1000000000n) * 1000;
  if (tag) { res.setHeader("etag", tag); res.setHeader("last-modified", new Date(second).toUTCString()); }
  if (req.headers["if-range"] && req.headers["if-range"] !== tag) delete req.headers.range;
  if (!tag || (req.method !== "GET" && req.method !== "HEAD")) return false;
  const match = req.headers["if-none-match"], since = Date.parse(req.headers["if-modified-since"] || "");
  const fresh = match ? match.split(",").some((t) => t.trim() === "*" || t.trim().replace(/^W\//, "") === tag) : since >= second;
  if (!fresh) return false;
  res.writeHead(304);
  res.end();
  return true;
}
function sendFile(req, res, p, cache = "max-age=3600") {
  if (!p || !existsSync(p)) { res.writeHead(404); return res.end(); }
  const st = statSync(p, { bigint: true }), size = Number(st.size), type = MIME[extname(p).toLowerCase()] || "application/octet-stream";
  if (validate(req, res, st, cache)) return;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (m && (m[1] || m[2])) {
    // A file rendered over in place can be shorter (or empty) than the player last saw, so clamp the end and answer
    // a range that starts past it with 416; otherwise the stream throws after the headers and the player hangs.
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || (!m[1] && !Number(m[2]))) { res.writeHead(416, { "content-range": `bytes */${size}`, "accept-ranges": "bytes", "cache-control": "no-store" }); return res.end(); }
    res.writeHead(206, { "content-type": type, "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes", "content-length": end - start + 1 });
    return stream(res, p, { start, end });
  }
  res.writeHead(200, { "content-type": type, "content-length": size, "accept-ranges": "bytes", "cache-control": cache });
  stream(res, p);
}

// Thumbnails are made on first request with ffmpeg and cached by item id.
// Left to itself, ffmpeg decodes with a thread per core, each holding its own frames: about 500 MB for one 4K frame.
// Two decoder threads give the same picture, byte for byte, in about the same time with a third of the memory. At most
// FRAMES run at once, shared by the gallery and the background backfill, so a batch of new 4K renders cannot stack up.
// A tile on screen goes ahead of the backfill, and of tiles asked for before it (likely scrolled past by now).
const FRAMES = 4;
let framing = 0;
const queue = []; // waiting jobs' starters, each marked with its item id
async function framed(id, work, background) {
  if (framing < FRAMES) framing++;
  else await new Promise((go) => { go.id = id; background ? queue.push(go) : queue.unshift(go); }); // a finishing job hands its place straight over
  try { return await work(); } finally { const next = queue.shift(); if (next) next(); else framing--; }
}
const hurry = (id) => { const i = queue.findIndex((go) => go.id === id); if (i > 0) queue.unshift(...queue.splice(i, 1)); };
const pending = new Map();
async function thumb(item, background = false) {
  const out = join(D.THUMB_DIR, item.id + ".jpg");
  if (existsSync(out)) return out;
  if (!item.path || !existsSync(item.path)) return null;
  if (!pending.has(item.id)) {
    const args = item.kind === "video"
      ? ["-y", "-loglevel", "error", "-threads", "2", "-ss", "1.5", "-i", item.path, "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "4", out]
      : ["-y", "-loglevel", "error", "-threads", "2", "-i", item.path, "-frames:v", "1", "-vf", "scale='min(640,iw)':-2", "-q:v", "4", out];
    pending.set(item.id, framed(item.id, () => run("ffmpeg", args, { timeout: 30000 }).catch(() =>
      item.kind === "video" ? run("ffmpeg", ["-y", "-loglevel", "error", "-threads", "2", "-i", item.path, "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "4", out], { timeout: 30000 }) : null
    ), background).catch(() => null).finally(() => pending.delete(item.id)));
  } else if (!background) hurry(item.id); // the backfill had it in line; a tile wants it now
  await pending.get(item.id);
  return existsSync(out) ? out : null;
}
// Width, height and a ~16px blurred preview of a thumbnail, stored on the item for the gallery layout.
function jpegSize(buf) {
  for (let i = 2; i + 9 < buf.length;) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if ((m >= 0xc0 && m <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}
async function shape(item, file) {
  try {
    const size = jpegSize(readFileSync(file)); if (!size) return;
    const { stdout } = await run("ffmpeg", ["-loglevel", "error", "-i", file, "-vf", "scale=16:-2:flags=area", "-q:v", "5", "-f", "mjpeg", "pipe:1"], { encoding: "buffer", timeout: 10000 });
    D.setThumbMeta(item.id, size.w, size.h, "data:image/jpeg;base64," + stdout.toString("base64"));
    item.w = size.w;
  } catch {}
}
// On start and after each rescan: make missing thumbnails and shapes in the background, a few at a time.
let shaping = false;
async function backfillShapes() {
  if (shaping) return; shaping = true;
  let n = 0;
  try {
    for (let batch; (batch = D.itemsMissingShape(24)).length;) {
      await Promise.all(batch.map(async (it) => { const f = await thumb(it, true); f ? await shape(it, f) : null; if (it.w == null) D.setThumbMeta(it.id, 0, 0, null); })); // 0 = no picture, don't retry
      n += batch.length;
    }
  } finally { shaping = false; if (n) console.log(`shapes: ${n} thumbnails measured`); }
}

// The React app's page. Without a build there is nothing to serve, so say how to make one.
function sendApp(req, res) {
  if (!existsSync(APP)) {
    res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
    return res.end("MoodyBoards has no built page yet. Run: cd web && npm install && npm run build\n");
  }
  sendFile(req, res, APP, "no-cache");
}

async function api(req, res, url) {
  const parts = url.pathname.split("/").filter(Boolean).slice(1); // after "api"
  const q = Object.fromEntries(url.searchParams);
  if (req.method === "POST" && parts.join("/") === "comments/voice") { // sound, not JSON
    const { item, answer } = await voiceRoute(req);
    commented([item]);
    return json(res, 200, answer);
  }
  const body = ["POST", "PATCH", "PUT", "DELETE"].includes(req.method) ? await readBody(req) : {};
  const [a, b, c] = parts;
  if (a === "journal" && !b && req.method === "GET") return json(res, 200, journal());
  if (a === "shorts") return json(res, 200, await shortsRoute(req, parts.slice(1), q, body, addItem));
  if (a === "items" && !b && req.method === "GET") return json(res, 200, D.searchItems(q));
  if (a === "items" && b === "seen" && req.method === "POST") { // mark a batch as seen (Inbox)
    const up = D.db.prepare("UPDATE items SET seen = 1 WHERE id = ?"); D.inTransaction(() => (body.ids || []).forEach((id) => up.run(id)));
    return json(res, 200, { ok: true });
  }
  // Comments belong to the asset: /api/items/<id>/comments lists one asset's, /api/comments counts them all and takes new ones.
  if (a === "items" && b && c === "comments" && req.method === "GET") return json(res, 200, commentsRoute(req, b, body));
  if (a === "comments" && b === "move" && req.method === "POST") {
    local(req);
    commented(moveComment(body.id, body.at));
    return json(res, 200, { ok: true });
  }
  if (a === "comments" && !b && ["GET", "POST"].includes(req.method)) {
    const out = commentsRoute(req, null, body);
    if (req.method === "POST") commented(body.ids);
    return json(res, 200, out);
  }
  // Audio review: a file's waveform, and how two takes differ (Signal when installed, else an estimate).
  if (a === "items" && b && c === "waveform" && req.method === "GET") return json(res, 200, await waveform(b));
  if (a === "compare" && !b && req.method === "GET") return json(res, 200, await compare(String(q.a || ""), String(q.b || "")));
  if (a === "items" && b && req.method === "GET") { const it = D.getItem(b); return it ? json(res, 200, it) : json(res, 404, { error: "not found" }); }
  if (a === "items" && b && req.method === "PATCH") return json(res, 200, D.updateItem(b, body));
  if (a === "facets") return json(res, 200, D.facets());
  if (a === "selections" && !b && req.method === "POST") { const s = D.createSelection(body.ids); return json(res, 201, { id: s.id, count: s.items.length }); }
  if (a === "selections" && b && req.method === "GET") { const s = D.getSelection(b); return s ? json(res, 200, s) : json(res, 404, { error: "no such selection" }); }
  if (a === "timeline") {
    const rows = D.db.prepare(`SELECT strftime('%Y-%W', created_at / 1000, 'unixepoch', 'localtime') wk, min(created_at) start, kind, count(*) n
      FROM items WHERE missing = 0 AND source != 'review' AND flag >= 0 GROUP BY wk, kind ORDER BY wk DESC`).all();
    return json(res, 200, rows);
  }
  if (a === "reindex" && req.method === "POST") { const r = reindex(() => {}); rescanned = true; backfillShapes(); return json(res, 200, r); }
  if (a === "boards" && !b && req.method === "GET") return json(res, 200, D.listBoards());
  if (a === "boards" && !b && req.method === "POST") return json(res, 201, D.createBoard(body.name, body.description, body.parent || null));
  if (a === "boards" && b) {
    const board = D.findBoard(decodeURIComponent(b));
    if (!board) return json(res, 404, { error: "no such board" });
    if (c === "comments" && req.method === "GET") return json(res, 200, await watchBoard(board.id, { after: Number(q.after ?? 0), waitSeconds: Number(q.waitSeconds ?? 0) }));
    if (c === "review") return json(res, 200, await boardReviewRoute(req, board, body));
    if (!c && req.method === "GET") { // ?deep=1: also the items on every board inside it
      const boards = D.listBoards(), meta = boards.find((x) => x.id === board.id);
      return json(res, 200, { ...meta, items: q.deep ? D.deepItems(board.id, { boards }) : D.boardItems(board.id), storyboard: D.storyboardInfo(board.id) });
    }
    if (!c && req.method === "PATCH") {
      if ("parent" in body || "position" in body) D.moveBoard(board.id, "parent" in body ? body.parent : board.parent_id, body.position);
      return json(res, 200, D.updateBoard(board.id, body));
    }
    if (!c && req.method === "DELETE") { D.deleteBoard(board.id); return json(res, 200, { ok: true }); }
    if (c === "storyboard" && req.method === "PUT") return json(res, 200, D.saveStoryboard(board.id, body.panels, { description: body.description }));
    if (c === "items" && req.method === "POST") return json(res, 200, { added: D.addToBoard(board.id, body.ids || [], body.caption || "") });
    if (c === "items" && req.method === "DELETE") { (body.deep ? D.removeFromSubtree : D.removeFromBoard)(board.id, body.ids || []); return json(res, 200, { ok: true }); }
    if (c === "order" && req.method === "PUT") { D.reorderBoard(board.id, body.ids || []); return json(res, 200, { ok: true }); }
    if (c === "caption" && req.method === "PUT") { D.setCaption(board.id, body.id, body.caption || ""); return json(res, 200, { ok: true }); }
    if (c === "export" && req.method === "POST") return json(res, 200, await exportBoard(board.id, { send: !!body.send, port: PORT }));
  }
  json(res, 404, { error: "unknown route" });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (!trusted(req)) { res.writeHead(403, { "content-type": "text/plain" }); return res.end("Open MoodyBoards at moody.localhost.\n"); }
  try {
    if (url.pathname === "/mcp") return await handleMcp(req, res, { port: PORT });
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    const [, head, id] = url.pathname.split("/");
    if (head === "file" || head === "audio") {
      const it = D.getItem(id);
      return sendFile(req, res, head === "audio" ? it?.audio : it?.path);
    }
    if (head === "voice") return sendFile(req, res, /^[0-9a-f]{32}$/.test(id) ? voicePath(id) : null);
    if (head === "thumb") {
      const it = D.getItem(id);
      if (!it) { res.writeHead(404); return res.end(); }
      if (it.thumb_url && !it.path) { res.writeHead(302, { location: it.thumb_url }); return res.end(); }
      // Audio and emails without a cover have no picture to pull a frame from; skip ffmpeg.
      if (it.kind === "audio" || it.kind === "email") { res.writeHead(404); return res.end(); }
      const file = await thumb(it);
      if (file && it.w == null) shape(it, file); // measured in the background; the next page load lays it out exactly
      return sendFile(req, res, file);
    }
    if (head === "email") {
      const html = renderEmail(id);
      res.writeHead(html ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
      return res.end(html || "<h1>No such email</h1>");
    }
    if (head === "s" && id) { // a selection link: the gallery for people, a plain list for agents and curl
      const s = D.getSelection(id);
      if (!s) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("No such selection\n"); }
      if (!(req.headers.accept || "").includes("text/html")) {
        const base = `http://${req.headers.host || "moody.localhost"}`;
        const lines = s.items.map((it, i) => `${i + 1}. ${it.title || "Untitled"} (${it.kind}${it.project ? ", " + it.project : ""})\n   ${it.path || it.url || ""}\n   image: ${base}/file/${it.id}`);
        res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
        return res.end(`MoodyBoards selection ${s.id}: ${s.items.length} items Denzell picked as examples he likes.\n\n${lines.join("\n")}\n`);
      }
      return sendApp(req, res);
    }
    if (head === "print") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(renderPrint(decodeURIComponent(id))); }
    if (head === "exports") return sendFile(req, res, join(D.EXPORT_DIR, basename(decodeURIComponent(id))));
    const p = resolve(PUBLIC, "." + url.pathname);
    if (!p.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
    if (!extname(p)) return sendApp(req, res);
    sendFile(req, res, p, url.pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, e.status || 500, { error: String(e.message || e) });
  }
});

// The library is already in the database, so after a restart the first page is served from it straight away. The
// startup rescan only picks up what changed while the server was down, and nothing answers while it runs, so it waits
// until no request has come in for 3 s (at most 60 s) rather than holding up the page a browser or the phone is
// loading. It is skipped if a rescan was asked for in the meantime (/api/reindex), and a failure is logged while the
// stored library keeps being served. A first install has nothing to show yet: it is scanned before anything is
// answered, and a failure there stops the server, as it always has.
const QUIET_MS = 3000, BOOT_SCAN_MAX_MS = 60000;
let lastRequest = performance.now(), rescanned = false;
server.on("request", () => { lastRequest = performance.now(); });
function whenQuiet(fn, start = performance.now()) {
  const now = performance.now(), wait = Math.min(lastRequest + QUIET_MS, start + BOOT_SCAN_MAX_MS) - now;
  if (wait <= 0) return fn();
  setTimeout(() => whenQuiet(fn, start), wait);
}
function startupRescan() {
  if (rescanned) return;
  try { reindex(); backfillShapes(); } catch (e) { console.error("startup rescan failed:", e); }
}
server.listen(PORT, "127.0.0.1", () => {
  console.log(`MoodyBoards on http://127.0.0.1:${server.address().port}`);
  startCapture();
  if (process.env.MOODY_SKIP_INDEX === "1") return;
  if (D.db.prepare("SELECT 1 FROM items LIMIT 1").get()) { lastRequest = performance.now(); whenQuiet(startupRescan); }
  else { reindex(); backfillShapes(); }
  setInterval(() => { try { reindex(() => {}); backfillShapes(); } catch (e) { console.error(e); } }, 15 * 60 * 1000);
});
