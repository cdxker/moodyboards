// MoodyBoards storage: one SQLite file outside the repo so it survives rebuilds.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";

export const DATA_DIR = process.env.MOODY_DATA || join(homedir(), ".local/share/moodyboards");
export const THUMB_DIR = join(DATA_DIR, "thumbs");
export const EXPORT_DIR = join(DATA_DIR, "exports");
export const VOICE_DIR = join(DATA_DIR, "voice");
mkdirSync(THUMB_DIR, { recursive: true });
mkdirSync(EXPORT_DIR, { recursive: true });
mkdirSync(VOICE_DIR, { recursive: true });

export const db = new DatabaseSync(join(DATA_DIR, "moody.db"));
db.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,            -- song | video | image | poem | audio
  title TEXT NOT NULL DEFAULT '',
  path TEXT,                     -- local file (video/image/audio)
  url TEXT,                      -- where it lives (suno, poetry studio, ...)
  audio TEXT,                    -- local audio file for songs, when one exists
  thumb_url TEXT,                -- remote thumbnail (suno cover art)
  project TEXT,
  source TEXT NOT NULL,          -- music-lab | poetry | pictures | manual
  body TEXT,                     -- poem text or lyrics
  meta TEXT,                     -- JSON
  thread TEXT,                   -- the conversation that made it
  created_at INTEGER NOT NULL,   -- when the thing was made (ms)
  added_at INTEGER NOT NULL,     -- when MoodyBoards learned about it
  rating INTEGER NOT NULL DEFAULT 0,
  flag INTEGER NOT NULL DEFAULT 0,   -- 1 pick, -1 reject
  color TEXT,
  tags TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  seen INTEGER NOT NULL DEFAULT 0,
  missing INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS items_created ON items (created_at DESC);
CREATE INDEX IF NOT EXISTS items_kind ON items (kind);
CREATE TABLE IF NOT EXISTS boards (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  cover TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS board_items (
  board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  position REAL NOT NULL,
  caption TEXT NOT NULL DEFAULT '',
  added_at INTEGER NOT NULL,
  PRIMARY KEY (board_id, item_id)
);
CREATE TABLE IF NOT EXISTS selections (
  id TEXT PRIMARY KEY,
  ids TEXT NOT NULL,          -- JSON array of item ids, in the order they were picked
  created_at INTEGER NOT NULL
);
PRAGMA foreign_keys = ON;
`);

// Thumbnail shape and a tiny blurred preview, so the gallery can lay a tile out at its final size before the
// picture arrives (w, h = thumbnail pixels; lqip = ~16px-wide JPEG data URI). A video also has its length in seconds
// (duration, 0 when there is none to read) and the mtime of the file that was read (duration_mtime).
const itemCols = db.prepare("PRAGMA table_info(items)").all().map((c) => c.name);
for (const [c, t] of [["w", "INTEGER"], ["h", "INTEGER"], ["lqip", "TEXT"], ["duration", "REAL"], ["duration_mtime", "INTEGER"]]) if (!itemCols.includes(c)) db.exec(`ALTER TABLE items ADD COLUMN ${c} ${t}`);
export function setThumbMeta(id, w, h, lqip) { db.prepare("UPDATE items SET w = ?, h = ?, lqip = ? WHERE id = ?").run(w, h, lqip, id); }
export function itemsMissingShape(limit = 50) {
  return db.prepare(`SELECT * FROM items WHERE missing = 0 AND w IS NULL AND path IS NOT NULL AND kind IN ('image', 'video', 'song')
    ORDER BY created_at DESC LIMIT ?`).all(limit);
}

// Boards nest: a project board holds section boards, which can hold more. parent_id NULL = top level.
const boardCols = db.prepare("PRAGMA table_info(boards)").all().map((c) => c.name);
if (!boardCols.includes("parent_id")) db.exec("ALTER TABLE boards ADD COLUMN parent_id TEXT");
if (!boardCols.includes("position")) db.exec("ALTER TABLE boards ADD COLUMN position REAL NOT NULL DEFAULT 0");
// Old names a board answered to before a rename, so scripts and agents that file by name keep landing on it.
if (!boardCols.includes("aliases")) db.exec("ALTER TABLE boards ADD COLUMN aliases TEXT NOT NULL DEFAULT '[]'");

// A storyboard is a board whose items are panels in order (kind = 'storyboard'). A panel is the frame plus what its
// author wrote for it: a short title (panel), a note (caption), an act, and rough seconds.
if (!boardCols.includes("kind")) db.exec("ALTER TABLE boards ADD COLUMN kind TEXT NOT NULL DEFAULT ''");
const panelCols = db.prepare("PRAGMA table_info(board_items)").all().map((c) => c.name);
for (const [c, t] of [["panel", "TEXT NOT NULL DEFAULT ''"], ["act", "TEXT NOT NULL DEFAULT ''"], ["seconds", "REAL"]]) if (!panelCols.includes(c)) db.exec(`ALTER TABLE board_items ADD COLUMN ${c} ${t}`);

// Run fn as one transaction: a single commit (one disk sync) instead of one per row, and all or nothing.
// Called inside an open transaction, fn simply joins it. depth also covers Node versions whose node:sqlite has no
// isTransaction (before 22.16).
let depth = 0;
export function inTransaction(fn) {
  if (depth || db.isTransaction) return fn();
  db.exec("BEGIN");
  depth++;
  try { const out = fn(); db.exec("COMMIT"); return out; }
  catch (e) { try { db.exec("ROLLBACK"); } catch {} throw e; } // SQLite may have rolled it back already
  finally { depth--; }
}

// A mistake in the request (400), not a server fault.
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

export const hid = (s) => createHash("sha1").update(s).digest("hex").slice(0, 16);

const USER_FIELDS = ["rating", "flag", "color", "tags", "note", "seen"];

// Insert or refresh an item from a scanner. Never touches what the person set.
const upsertStmt = db.prepare(`
INSERT INTO items (id, kind, title, path, url, audio, thumb_url, project, source, body, meta, thread, created_at, added_at, seen)
VALUES (:id, :kind, :title, :path, :url, :audio, :thumb_url, :project, :source, :body, :meta, :thread, :created_at, :added_at, :seen)
ON CONFLICT(id) DO UPDATE SET
  kind=excluded.kind, title=excluded.title, path=excluded.path, url=excluded.url, audio=excluded.audio,
  thumb_url=excluded.thumb_url, project=excluded.project, body=excluded.body, meta=excluded.meta,
  thread=COALESCE(items.thread, excluded.thread), created_at=excluded.created_at, missing=0
`);
export function upsertItem(it) {
  const row = {
    id: it.id, kind: it.kind, title: it.title || "", path: it.path ?? null, url: it.url ?? null,
    audio: it.audio ?? null, thumb_url: it.thumb_url ?? null, project: it.project ?? null,
    source: it.source, body: it.body ?? null, meta: it.meta ? JSON.stringify(it.meta) : null,
    thread: it.thread ?? null, created_at: Math.round(it.created_at || Date.now()),
    added_at: Date.now(), seen: it.seen ? 1 : 0,
  };
  upsertStmt.run(row);
  return row.id;
}

export function getItem(id) {
  const r = db.prepare("SELECT * FROM items WHERE id = ?").get(id);
  return r ? decorate(r) : null;
}

export function decorate(r) {
  return {
    ...r,
    meta: r.meta ? JSON.parse(r.meta) : null,
    tags: r.tags ? r.tags.split(",").filter(Boolean) : [],
    boards: db.prepare("SELECT b.id, b.name FROM board_items bi JOIN boards b ON b.id = bi.board_id WHERE bi.item_id = ?").all(r.id),
  };
}

export function updateItem(id, patch) {
  const sets = [], vals = {};
  for (const k of [...USER_FIELDS, "title", "thread"]) {
    if (patch[k] === undefined) continue;
    let v = patch[k];
    if (k === "tags") v = (Array.isArray(v) ? v : String(v).split(",")).map((t) => t.trim().toLowerCase()).filter(Boolean).join(",");
    if (k === "rating") v = Math.max(0, Math.min(5, Number(v) | 0));
    if (k === "flag") v = Math.max(-1, Math.min(1, Number(v) | 0));
    sets.push(`${k} = :${k}`); vals[k] = v;
  }
  if (!sets.length) return getItem(id);
  db.prepare(`UPDATE items SET ${sets.join(", ")} WHERE id = :id`).run({ ...vals, id });
  return getItem(id);
}

// Lightroom-style filter query.
export function searchItems(q = {}) {
  const where = ["missing = 0", "source != 'review'"], p = {};
  if (q.kind) { where.push(`kind IN (${String(q.kind).split(",").map((k, i) => { p["k" + i] = k; return ":k" + i; }).join(",")})`); }
  if (q.project) { where.push("project = :project"); p.project = q.project; }
  if (q.min_rating) { where.push("rating >= :mr"); p.mr = Number(q.min_rating); }
  if (q.flag !== undefined && q.flag !== "" && q.flag !== null) { where.push("flag = :flag"); p.flag = Number(q.flag); }
  else if (!q.include_rejects) where.push("flag >= 0");
  if (q.color) { where.push("color = :color"); p.color = q.color; }
  if (q.unseen) where.push("seen = 0");
  if (q.tag) { where.push("(',' || tags || ',') LIKE :tag"); p.tag = `%,${q.tag},%`; }
  if (q.board) { where.push("id IN (SELECT item_id FROM board_items WHERE board_id = :board)"); p.board = q.board; }
  if (q.since) { where.push("created_at >= :since"); p.since = Number(q.since); }
  if (q.until) { where.push("created_at < :until"); p.until = Number(q.until); }
  if (q.query) {
    const terms = String(q.query).toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
    terms.forEach((t, i) => {
      where.push(`lower(title || ' ' || coalesce(project,'') || ' ' || coalesce(body,'') || ' ' || tags || ' ' || note || ' ' || coalesce(path,'') || ' ' || coalesce(meta,'')) LIKE :t${i}`);
      p["t" + i] = `%${t}%`;
    });
  }
  // Shuffle is a fixed permutation per seed ((rowid * a + b) mod a prime), so it can page like any other order.
  const seed = Math.abs(Number(q.seed) || 1), A = 1103 + (seed * 7919) % 99991, B = (seed * 104729) % 1000003;
  const order = { new: "created_at DESC", old: "created_at ASC", rating: "rating DESC, created_at DESC", added: "added_at DESC",
    random: `((rowid * ${A} + ${B}) % 1000003), rowid` }[q.sort] || "created_at DESC";
  const limit = Math.min(Number(q.limit) || 200, 2000), offset = Number(q.offset) || 0;
  const sql = `FROM items WHERE ${where.join(" AND ")}`;
  const total = db.prepare(`SELECT count(*) n ${sql}`).get(p).n;
  const rows = db.prepare(`SELECT id, kind, title, path, url, audio, thumb_url, project, source, created_at, rating, flag, color, tags, seen, thread, w, h, lqip, duration, substr(body, 1, 400) AS body
    ${sql} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`).all(p);
  // The boards holding each item, looked up for this page only. As a column of the query above it ran before the
  // sort, scanning board_items (which has no item index) once per match, so a kind filter took about a second.
  const held = new Map(rows.map((r) => [r.id, []]));
  if (rows.length) for (const { item_id, board_id } of db.prepare("SELECT item_id, board_id FROM board_items WHERE item_id IN (SELECT value FROM json_each(?)) ORDER BY board_id").all(JSON.stringify([...held.keys()])))
    held.get(item_id).push(board_id);
  return { total, items: rows.map((r) => ({ ...r, tags: r.tags ? r.tags.split(",") : [], board_ids: held.get(r.id) })) };
}

export function facets() {
  return {
    kinds: db.prepare("SELECT kind, count(*) n FROM items WHERE missing = 0 AND source != 'review' AND flag >= 0 GROUP BY kind").all(),
    projects: db.prepare("SELECT project, count(*) n FROM items WHERE missing = 0 AND source != 'review' AND project IS NOT NULL GROUP BY project ORDER BY max(created_at) DESC").all(),
    tags: db.prepare("WITH RECURSIVE split(tag, rest) AS (SELECT '', tags || ',' FROM items WHERE source != 'review' AND tags != '' UNION ALL SELECT substr(rest, 0, instr(rest, ',')), substr(rest, instr(rest, ',') + 1) FROM split WHERE rest != '') SELECT tag, count(*) n FROM split WHERE tag != '' GROUP BY tag ORDER BY n DESC LIMIT 60").all(),
    unseen: db.prepare("SELECT count(*) n FROM items WHERE missing = 0 AND source != 'review' AND seen = 0").get().n,
    picks: db.prepare("SELECT count(*) n FROM items WHERE missing = 0 AND source != 'review' AND flag = 1").get().n,
    total: db.prepare("SELECT count(*) n FROM items WHERE missing = 0 AND source != 'review'").get().n,
  };
}

// Boards (Midjourney-style moodboards, Lightroom-style collections).
// Every board, parents before children, siblings by position. count = items saved directly on the board;
// total = distinct items on it and every board inside it; path = the names of the boards above it.
export function listBoards() {
  const rows = db.prepare(`SELECT b.*, (SELECT count(*) FROM board_items WHERE board_id = b.id) AS count,
    COALESCE(b.cover, (SELECT item_id FROM board_items WHERE board_id = b.id ORDER BY position LIMIT 1)) AS cover_id
    FROM boards b ORDER BY b.position, b.created_at`).all();
  const byId = new Map(rows.map((b) => [b.id, b]));
  for (const b of rows) if (b.parent_id && !byId.has(b.parent_id)) b.parent_id = null; // orphan → top level
  const out = [];
  const walk = (parent, depth, path) => {
    for (const b of rows.filter((x) => (x.parent_id || null) === parent)) {
      b.depth = depth; b.path = path;
      b.children = rows.filter((x) => x.parent_id === b.id).map((x) => x.id);
      out.push(b); walk(b.id, depth + 1, [...path, b.name]);
    }
  };
  walk(null, 0, []);
  const totals = db.prepare(`WITH RECURSIVE t(root, id) AS (SELECT id, id FROM boards UNION ALL SELECT t.root, b.id FROM boards b JOIN t ON b.parent_id = t.id)
    SELECT t.root, count(DISTINCT bi.item_id) n FROM t JOIN board_items bi ON bi.board_id = t.id GROUP BY t.root`).all();
  const tot = new Map(totals.map((x) => [x.root, x.n]));
  for (const b of out) { b.total = tot.get(b.id) || 0; if (!b.cover_id) b.cover_id = descendantCover(b.id); }
  return out;
}
function descendantCover(id) {
  return db.prepare(`WITH RECURSIVE t(id) AS (SELECT id FROM boards WHERE parent_id = ? UNION ALL SELECT b.id FROM boards b JOIN t ON b.parent_id = t.id)
    SELECT bi.item_id FROM board_items bi JOIN t ON t.id = bi.board_id ORDER BY bi.position LIMIT 1`).get(id)?.item_id || null;
}
// The board and every board inside it, in tree order. Pass all (listBoards()) when you already have it: building
// the tree reads every board and board_items row, so one request should build it once.
export function subtree(id, all = listBoards()) {
  const out = [];
  const walk = (bid) => { const b = all.find((x) => x.id === bid); if (!b) return; out.push(b); b.children.forEach(walk); };
  walk(id);
  return out;
}
// A path is board names joined by " / " (spaces around the slash), e.g. "Out of This Skin / Characters / Siren".
// A bare "/" stays part of a name ("AC/DC refs").
const PATH_SEP = /\s+\/\s+/;
const ALIAS = "EXISTS (SELECT 1 FROM json_each(boards.aliases) WHERE lower(value) = lower(?))";
// One step down: a board under parent (null = top level) called name, or that used to be called name.
const childNamed = (parent, name) => db.prepare(`SELECT * FROM boards WHERE parent_id IS ? AND (lower(name) = lower(?) OR ${ALIAS}) ORDER BY lower(name) = lower(?) DESC`).get(parent, name, name, name);
// ref = an id, a name, an old name (alias), or a path. A plain name prefers a top-level board, then an old name,
// then a section, but only if exactly one section anywhere has that name ("Theme" in two projects is ambiguous).
export function findBoard(ref) {
  if (!ref) return null;
  ref = String(ref).trim();
  const hit = db.prepare("SELECT * FROM boards WHERE id = ?").get(ref) || childNamed(null, ref)
    || db.prepare(`SELECT * FROM boards WHERE ${ALIAS}`).get(ref);
  if (hit) return hit;
  if (PATH_SEP.test(ref)) {
    const [first, ...rest] = ref.split(PATH_SEP).filter(Boolean);
    let cur = findBoard(first);
    for (const name of rest) { if (!cur) return null; cur = childNamed(cur.id, name); }
    return cur || null;
  }
  const nested = db.prepare("SELECT * FROM boards WHERE lower(name) = lower(?)").all(ref);
  return nested.length === 1 ? nested[0] : null;
}
// Find a board by id, name or path, creating any missing boards along a "Project / Section / Board" path.
export function ensureBoard(ref, description = "") {
  const found = findBoard(ref); if (found) return found;
  const names = String(ref).split(PATH_SEP).map((x) => x.trim()).filter(Boolean);
  let cur = null;
  names.forEach((name, i) => { cur = createBoard(name, i === names.length - 1 ? description : "", cur?.id ?? null); });
  return cur;
}
// Selections: a short link to a handful of items, for showing an agent examples. Not a board.
export function createSelection(ids) {
  const clean = [...new Set((ids || []).map(String))].filter((id) => getItem(id)).slice(0, 500);
  if (!clean.length) throw new Error("no items");
  const id = hid("sel:" + clean.join(",")).slice(0, 8); // the same images always give the same link
  db.prepare("INSERT OR IGNORE INTO selections (id, ids, created_at) VALUES (?, ?, ?)").run(id, JSON.stringify(clean), Date.now());
  return getSelection(id);
}
export function getSelection(id) {
  const r = db.prepare("SELECT * FROM selections WHERE id = ?").get(String(id || "").replace(/^.*\/s\//, "").replace(/[^0-9a-f]/g, ""));
  if (!r) return null;
  return { id: r.id, created_at: r.created_at, items: JSON.parse(r.ids).map(getItem).filter(Boolean) };
}

// With a parent, the name only has to be unique inside that parent ("Drummer" can live in two projects).
export function createBoard(name, description = "", parent = null) {
  name = String(name || "").trim(); if (!name) throw bad("name required");
  const p = parent ? findBoard(parent) : null;
  if (parent && !p) throw bad("no such parent board");
  if (!p && PATH_SEP.test(name)) return ensureBoard(name, description); // "Project / Section" given as a name
  // Only boards at the same level count as taken: a new top-level "Storyboard" is not Out of This Skin's section.
  const existing = childNamed(p?.id ?? null, name) || (!p && db.prepare(`SELECT * FROM boards WHERE ${ALIAS}`).get(name));
  if (existing) return existing;
  const id = hid("board:" + name + ":" + Date.now() + Math.random()), now = Date.now();
  const pos = db.prepare("SELECT coalesce(max(position), 0) + 1 m FROM boards WHERE parent_id IS ?").get(p?.id ?? null).m;
  db.prepare("INSERT INTO boards (id, name, description, parent_id, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, name, description, p?.id ?? null, pos, now, now);
  return findBoard(id);
}
// Put a board inside another (or at the top level with parent null). position = index among the new siblings.
export function moveBoard(id, parent, position) { return inTransaction(() => moveBoardNow(id, parent, position)); }
function moveBoardNow(id, parent, position) {
  const b = findBoard(id); if (!b) throw bad("no such board");
  const p = parent ? findBoard(parent) : null;
  if (parent && !p) throw bad("no such parent board");
  if (p && subtree(b.id).some((x) => x.id === p.id)) throw bad("a board cannot go inside itself");
  const sibs = db.prepare("SELECT id FROM boards WHERE parent_id IS ? AND id != ? ORDER BY position, created_at").all(p?.id ?? null, b.id).map((x) => x.id);
  const at = position == null ? sibs.length : Math.max(0, Math.min(sibs.length, Number(position)));
  sibs.splice(at, 0, b.id);
  const up = db.prepare("UPDATE boards SET position = ? WHERE id = ?");
  sibs.forEach((sid, i) => up.run(i + 1, sid));
  db.prepare("UPDATE boards SET parent_id = ?, updated_at = ? WHERE id = ?").run(p?.id ?? null, Date.now(), b.id);
  return findBoard(b.id);
}
export function updateBoard(id, patch) {
  const b = findBoard(id); if (!b) return null;
  if (patch.name && patch.name !== b.name) {
    const al = new Set(JSON.parse(b.aliases || "[]")); al.add(b.name); al.delete(patch.name);
    db.prepare("UPDATE boards SET aliases = ? WHERE id = ?").run(JSON.stringify([...al]), b.id);
  }
  const kind = patch.kind === undefined ? b.kind : patch.kind === "storyboard" ? "storyboard" : "";
  db.prepare("UPDATE boards SET name = ?, description = ?, cover = ?, kind = ?, updated_at = ? WHERE id = ?")
    .run(patch.name ?? b.name, patch.description ?? b.description, patch.cover !== undefined ? patch.cover : b.cover, kind, Date.now(), b.id);
  return findBoard(b.id);
}
// Deleting a board keeps the boards inside it: they move up to its parent.
export function deleteBoard(id) { inTransaction(() => deleteBoardNow(id)); }
function deleteBoardNow(id) {
  const b = findBoard(id); if (!b) return;
  // its sections take its place among its siblings, in their own order
  const at = db.prepare("SELECT id FROM boards WHERE parent_id IS ? ORDER BY position, created_at").all(b.parent_id ?? null).findIndex((x) => x.id === b.id);
  db.prepare("SELECT id FROM boards WHERE parent_id = ? ORDER BY position, created_at").all(b.id).forEach((c, i) => moveBoard(c.id, b.parent_id ?? null, at + 1 + i));
  // A comment about assets belongs to them (review.mjs), so it outlives the board it was written on. Without this,
  // the comments table's ON DELETE CASCADE would take it off every asset and every other board too.
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'comment_items'").get())
    db.prepare("UPDATE comments SET board = NULL WHERE board = ? AND seq IN (SELECT seq FROM comment_items)").run(b.id);
  db.prepare("DELETE FROM board_items WHERE board_id = ?").run(id);
  db.prepare("DELETE FROM boards WHERE id = ?").run(id);
}
export function addToBoard(boardId, itemIds, caption = "") {
  const max = db.prepare("SELECT coalesce(max(position), 0) m FROM board_items WHERE board_id = ?").get(boardId).m;
  const ins = db.prepare("INSERT OR IGNORE INTO board_items (board_id, item_id, position, caption, added_at) VALUES (?, ?, ?, ?, ?)");
  const promote = db.prepare("UPDATE items SET source='saved-review' WHERE id=? AND source='review'");
  return inTransaction(() => {
    let n = 0;
    itemIds.forEach((iid, i) => { if (getItem(iid)) { promote.run(iid); n += Number(ins.run(boardId, iid, max + i + 1, caption, Date.now()).changes); } });
    db.prepare("UPDATE boards SET updated_at = ? WHERE id = ?").run(Date.now(), boardId);
    return n;
  });
}
export function removeFromBoard(boardId, itemIds) {
  const del = db.prepare("DELETE FROM board_items WHERE board_id = ? AND item_id = ?");
  inTransaction(() => {
    itemIds.forEach((iid) => del.run(boardId, iid));
    db.prepare("UPDATE boards SET updated_at = ? WHERE id = ?").run(Date.now(), boardId);
  });
}
export function reorderBoard(boardId, itemIds) {
  const up = db.prepare("UPDATE board_items SET position = ? WHERE board_id = ? AND item_id = ?");
  inTransaction(() => itemIds.forEach((iid, i) => up.run(i + 1, boardId, iid)));
}
export function setCaption(boardId, itemId, caption) {
  db.prepare("UPDATE board_items SET caption = ? WHERE board_id = ? AND item_id = ?").run(caption, boardId, itemId);
}
export function boardItems(boardId) {
  return db.prepare(`SELECT i.*, bi.caption, bi.position, bi.panel, bi.act, bi.seconds FROM board_items bi JOIN items i ON i.id = bi.item_id
    WHERE bi.board_id = ? ORDER BY bi.position`).all(boardId).map((r) => ({ ...r, section: boardId, meta: r.meta ? JSON.parse(r.meta) : null, tags: r.tags ? r.tags.split(",") : [] }));
}
// Items on the board and on every board inside it, in tree order. section = the board it was found on.
// An item saved in two sections appears once per section (a project reads like its sections); every copy lists
// all the boards in this subtree that hold it (in_boards). With unique=true, each item appears once. boards = listBoards(), if the caller has it.
export function deepItems(boardId, { unique = false, boards } = {}) {
  const out = [], where = new Map();
  for (const b of subtree(boardId, boards)) for (const it of boardItems(b.id)) {
    if (!where.has(it.id)) where.set(it.id, []);
    if (unique && where.get(it.id).length) { where.get(it.id).push(b.id); continue; }
    where.get(it.id).push(b.id); out.push(it);
  }
  for (const it of out) it.in_boards = where.get(it.id);
  return out;
}
// ---------- storyboards ----------
// Save a storyboard: the board becomes exactly these panels, in this order. panels = [{ id, title, note, seconds, act }].
// The frames themselves are untouched, and a frame the board already held keeps the day it was first saved there.
export function saveStoryboard(ref, panels, { description, parent } = {}) {
  if (!Array.isArray(panels) || !panels.length) throw bad("panels required: [{ id, title, note, seconds, act }]");
  const ids = panels.map((p) => String(p?.id || ""));
  const missing = ids.filter((id) => !getItem(id));
  if (missing.length) throw bad("no such item: " + missing.join(", "));
  if (new Set(ids).size !== ids.length) throw bad("a frame can be only one panel of a storyboard");
  const b = findBoard(ref) || (parent ? createBoard(ref, description || "", parent) : ensureBoard(ref, description || ""));
  const had = new Map(db.prepare("SELECT item_id, added_at FROM board_items WHERE board_id = ?").all(b.id).map((r) => [r.item_id, r.added_at]));
  // Saving replaces the whole list, so it only does that to a storyboard (or an empty board). A gallery that already
  // holds items ("Out of This Skin / Storyboard" filled by add_to_board, or a board a bare name happened to match)
  // would lose its membership and captions; it has to be shown as a storyboard first.
  if (b.kind !== "storyboard" && had.size) {
    throw bad(`"${b.name}" is a gallery with ${had.size} item${had.size === 1 ? "" : "s"}, and saving a storyboard would replace them. Use a new name (e.g. "Storyboard 03"), or turn it into a storyboard first with "Show as a storyboard"`);
  }
  const now = Date.now(), text = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
  db.exec("BEGIN");
  try {
    db.prepare("UPDATE boards SET kind = 'storyboard', description = ?, updated_at = ? WHERE id = ?").run(description ?? b.description, now, b.id);
    db.prepare("DELETE FROM board_items WHERE board_id = ?").run(b.id);
    const ins = db.prepare("INSERT INTO board_items (board_id, item_id, position, caption, panel, act, seconds, added_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    const promote = db.prepare("UPDATE items SET source='saved-review' WHERE id=? AND source='review'");
    panels.forEach((p, i) => {
      const secs = Number(p.seconds);
      promote.run(ids[i]);
      ins.run(b.id, ids[i], i + 1, text(p.note), text(p.title), text(p.act), Number.isFinite(secs) && secs > 0 ? secs : null, had.get(ids[i]) ?? now);
    });
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  return { ...findBoard(b.id), ...storyboardInfo(b.id) };
}
// What a storyboard adds to its board: its rough length, the draft before it (the storyboard just above it among its
// siblings), and which of its frames that draft did not use. Null for any other board.
export function storyboardInfo(boardId) {
  const b = db.prepare("SELECT * FROM boards WHERE id = ?").get(boardId);
  if (!b || b.kind !== "storyboard") return null;
  const sibs = db.prepare("SELECT id, name FROM boards WHERE parent_id IS ? AND kind = 'storyboard' ORDER BY position, created_at").all(b.parent_id ?? null);
  const prev = sibs[sibs.findIndex((x) => x.id === b.id) - 1] || null;
  const rows = db.prepare("SELECT item_id, seconds FROM board_items WHERE board_id = ? ORDER BY position").all(b.id);
  const before = prev ? new Set(db.prepare("SELECT item_id FROM board_items WHERE board_id = ?").all(prev.id).map((r) => r.item_id)) : null;
  return { panels: rows.length, seconds: rows.reduce((a, r) => a + (r.seconds || 0), 0), prev, fresh: before ? rows.filter((r) => !before.has(r.item_id)).map((r) => r.item_id) : [] };
}

export function removeFromSubtree(boardId, itemIds) {
  inTransaction(() => { for (const b of subtree(boardId)) removeFromBoard(b.id, itemIds); });
}
