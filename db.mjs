// MoodyBoards storage: one SQLite file outside the repo so it survives rebuilds.
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";

export const DATA_DIR = process.env.MOODY_DATA || join(homedir(), ".local/share/moodyboards");
export const THUMB_DIR = join(DATA_DIR, "thumbs");
export const EXPORT_DIR = join(DATA_DIR, "exports");
mkdirSync(THUMB_DIR, { recursive: true });
mkdirSync(EXPORT_DIR, { recursive: true });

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
  const where = ["missing = 0"], p = {};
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
  const order = { new: "created_at DESC", old: "created_at ASC", rating: "rating DESC, created_at DESC", added: "added_at DESC", random: "random()" }[q.sort] || "created_at DESC";
  const limit = Math.min(Number(q.limit) || 200, 2000), offset = Number(q.offset) || 0;
  const sql = `FROM items WHERE ${where.join(" AND ")}`;
  const total = db.prepare(`SELECT count(*) n ${sql}`).get(p).n;
  const rows = db.prepare(`SELECT id, kind, title, path, url, audio, thumb_url, project, source, created_at, rating, flag, color, tags, seen, thread, substr(body, 1, 400) AS body,
    (SELECT group_concat(board_id) FROM board_items WHERE item_id = items.id) AS board_ids ${sql} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`).all(p);
  return { total, items: rows.map((r) => ({ ...r, tags: r.tags ? r.tags.split(",") : [], board_ids: r.board_ids ? r.board_ids.split(",") : [] })) };
}

export function facets() {
  return {
    kinds: db.prepare("SELECT kind, count(*) n FROM items WHERE missing = 0 AND flag >= 0 GROUP BY kind").all(),
    projects: db.prepare("SELECT project, count(*) n FROM items WHERE missing = 0 AND project IS NOT NULL GROUP BY project ORDER BY max(created_at) DESC").all(),
    tags: db.prepare("WITH RECURSIVE split(tag, rest) AS (SELECT '', tags || ',' FROM items WHERE tags != '' UNION ALL SELECT substr(rest, 0, instr(rest, ',')), substr(rest, instr(rest, ',') + 1) FROM split WHERE rest != '') SELECT tag, count(*) n FROM split WHERE tag != '' GROUP BY tag ORDER BY n DESC LIMIT 60").all(),
    unseen: db.prepare("SELECT count(*) n FROM items WHERE missing = 0 AND seen = 0").get().n,
    picks: db.prepare("SELECT count(*) n FROM items WHERE missing = 0 AND flag = 1").get().n,
    total: db.prepare("SELECT count(*) n FROM items WHERE missing = 0").get().n,
  };
}

// Boards (Midjourney-style moodboards, Lightroom-style collections).
export function listBoards() {
  return db.prepare(`SELECT b.*, (SELECT count(*) FROM board_items WHERE board_id = b.id) AS count,
    COALESCE(b.cover, (SELECT item_id FROM board_items WHERE board_id = b.id ORDER BY position LIMIT 1)) AS cover_id
    FROM boards b ORDER BY b.updated_at DESC`).all();
}
export function findBoard(ref) {
  if (!ref) return null;
  return db.prepare("SELECT * FROM boards WHERE id = ? OR lower(name) = lower(?)").get(ref, ref) || null;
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

export function createBoard(name, description = "") {
  const existing = findBoard(name);
  if (existing) return existing;
  const id = hid("board:" + name + ":" + Date.now()), now = Date.now();
  db.prepare("INSERT INTO boards (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run(id, name, description, now, now);
  return findBoard(id);
}
export function updateBoard(id, patch) {
  const b = findBoard(id); if (!b) return null;
  db.prepare("UPDATE boards SET name = ?, description = ?, cover = ?, updated_at = ? WHERE id = ?")
    .run(patch.name ?? b.name, patch.description ?? b.description, patch.cover !== undefined ? patch.cover : b.cover, Date.now(), b.id);
  return findBoard(b.id);
}
export function deleteBoard(id) {
  db.prepare("DELETE FROM board_items WHERE board_id = ?").run(id);
  db.prepare("DELETE FROM boards WHERE id = ?").run(id);
}
export function addToBoard(boardId, itemIds, caption = "") {
  const max = db.prepare("SELECT coalesce(max(position), 0) m FROM board_items WHERE board_id = ?").get(boardId).m;
  const ins = db.prepare("INSERT OR IGNORE INTO board_items (board_id, item_id, position, caption, added_at) VALUES (?, ?, ?, ?, ?)");
  let n = 0;
  itemIds.forEach((iid, i) => { if (getItem(iid)) n += Number(ins.run(boardId, iid, max + i + 1, caption, Date.now()).changes); });
  db.prepare("UPDATE boards SET updated_at = ? WHERE id = ?").run(Date.now(), boardId);
  return n;
}
export function removeFromBoard(boardId, itemIds) {
  const del = db.prepare("DELETE FROM board_items WHERE board_id = ? AND item_id = ?");
  itemIds.forEach((iid) => del.run(boardId, iid));
  db.prepare("UPDATE boards SET updated_at = ? WHERE id = ?").run(Date.now(), boardId);
}
export function reorderBoard(boardId, itemIds) {
  const up = db.prepare("UPDATE board_items SET position = ? WHERE board_id = ? AND item_id = ?");
  itemIds.forEach((iid, i) => up.run(i + 1, boardId, iid));
}
export function setCaption(boardId, itemId, caption) {
  db.prepare("UPDATE board_items SET caption = ? WHERE board_id = ? AND item_id = ?").run(caption, boardId, itemId);
}
export function boardItems(boardId) {
  return db.prepare(`SELECT i.*, bi.caption, bi.position FROM board_items bi JOIN items i ON i.id = bi.item_id
    WHERE bi.board_id = ? ORDER BY bi.position`).all(boardId).map((r) => ({ ...r, meta: r.meta ? JSON.parse(r.meta) : null, tags: r.tags ? r.tags.split(",") : [] }));
}
