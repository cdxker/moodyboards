import { setTimeout as delay } from "node:timers/promises";
import { extname, join } from "node:path";
import { constants, copyFile, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import * as D from "./db.mjs";
import { connect, connection, history, invalid, refresh, snapshotPath, threadUrl } from "./capture.mjs";

const { db } = D;
db.exec(`
 CREATE TABLE IF NOT EXISTS comments (
   seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
   board TEXT REFERENCES boards(id) ON DELETE CASCADE, time INTEGER NOT NULL, payload TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS board_comments ON comments(board,seq);
 CREATE TABLE IF NOT EXISTS comment_receipts (
   seq INTEGER PRIMARY KEY REFERENCES comments(seq) ON DELETE CASCADE,
   fetched_at INTEGER, thread TEXT
 );
 CREATE TABLE IF NOT EXISTS feed_checks (
   board TEXT PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
   checked_at INTEGER NOT NULL
 );
 CREATE TABLE IF NOT EXISTS results (
   version INTEGER PRIMARY KEY, board TEXT REFERENCES boards(id) ON DELETE CASCADE,
   item TEXT REFERENCES items(id), stage TEXT, time INTEGER, take INTEGER, changes TEXT
 );
 CREATE TABLE IF NOT EXISTS feedback (
   id TEXT PRIMARY KEY, board TEXT REFERENCES boards(id) ON DELETE CASCADE,
   thread TEXT, time INTEGER, payload TEXT, status TEXT
 );
`);
// A comment belongs to the assets it is about, so one written in the library has no board. Only a comment on
// a draft is tied to a board. Older databases required a board on every comment: rebuild the table without
// that rule, keeping every row, every receipt, and the highest number ever given out (an agent's cursor).
if (db.prepare("PRAGMA table_info(comments)").all().find((c) => c.name === "board").notnull) {
  const last = db.prepare("SELECT seq FROM sqlite_sequence WHERE name='comments'").get()?.seq ?? 0;
  db.exec("PRAGMA foreign_keys=OFF"); // with it on, dropping the old table would delete every receipt
  try {
    db.exec(`BEGIN;
     CREATE TABLE comments_next (
       seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
       board TEXT REFERENCES boards(id) ON DELETE CASCADE, time INTEGER NOT NULL, payload TEXT NOT NULL
     );
     INSERT INTO comments_next(seq,id,board,time,payload) SELECT seq,id,board,time,payload FROM comments;
     DROP TABLE comments;
     ALTER TABLE comments_next RENAME TO comments;
     CREATE INDEX board_comments ON comments(board,seq);
     DELETE FROM sqlite_sequence WHERE name IN ('comments','comments_next');`);
    db.prepare("INSERT INTO sqlite_sequence(name,seq) VALUES ('comments',CAST(? AS INTEGER))").run(last);
    const broken = ["comments", "comment_receipts"].flatMap((t) => db.prepare(`PRAGMA foreign_key_check(${t})`).all());
    if (broken.length) throw new Error("Comments did not survive the move to asset-level comments.");
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  } finally {
    db.exec("PRAGMA foreign_keys=ON");
  }
}
// Which assets each comment is about, so an asset's comments are found wherever it is shown.
db.exec(`
 CREATE TABLE IF NOT EXISTS comment_items (
   seq INTEGER NOT NULL REFERENCES comments(seq) ON DELETE CASCADE, item TEXT NOT NULL, PRIMARY KEY(seq,item)
 ) WITHOUT ROWID;
 CREATE INDEX IF NOT EXISTS item_comments ON comment_items(item,seq);
 INSERT OR IGNORE INTO comment_items(seq,item)
   SELECT c.seq, j.value FROM comments c, json_each(c.payload,'$.ids') j;
`);
function checkMedia(item) {
  if (!item?.path || !["image", "audio", "video"].includes(item.kind))
    throw invalid("Choose a local image, audio file or video.");
  if (!/^\.(jpg|jpeg|webp|png|gif|mp4|webm|mov|m4v|wav|mp3|m4a|flac)$/i.test(extname(item.path)))
    throw invalid("Unsupported media format.");
}
export async function freeze(item) {
  // A song can have artwork in path and a separate local audio file.
  // Keep the library entry intact and publish only its playable recording.
  if (item?.kind === "song") {
    const path = [item.audio, item.path].find((p) => p && /\.(wav|mp3|m4a|flac)$/i.test(p));
    if (!path) throw invalid("Choose a song with a local audio file.");
    item = { ...item, path, kind: "audio" };
  }
  checkMedia(item);
  if (item.source === "review") return item;
  const id = D.hid(randomUUID());
  const path = snapshotPath(id, extname(item.path).slice(1));
  const before = await stat(item.path);
  await copyFile(item.path, path, constants.COPYFILE_FICLONE); // shares disk blocks where the filesystem can
  const after = await stat(item.path);
  if (before.size !== after.size || before.mtimeMs !== after.mtimeMs)
    throw invalid("File changed during copy. Try again after rendering.");
  D.upsertItem({ id, kind: item.kind, title: item.title, path, source: "review", seen: true });
  return D.getItem(id);
}
export async function publish(board, id, stage = "Draft", changes = "", sameTake = null) {
  if (!["Draft", "Final"].includes(stage)) throw invalid("Choose Draft or Final.");
  const latest = db
    .prepare("SELECT take,changes FROM results WHERE board=? ORDER BY version DESC")
    .get(board);
  if (typeof changes !== "string" || changes.length > 500) throw invalid("Use a short description.");
  if (sameTake != null && latest?.take !== sameTake)
    throw invalid("The latest take changed. Please refresh.");
  if (latest && sameTake == null && !changes.trim())
    throw invalid("Describe the new creative direction or choose another render of the latest take.");
  const take = sameTake ?? (latest?.take || 0) + 1;
  const item = await freeze(D.getItem(id));
  const version = db
    .prepare("INSERT INTO results(board,item,stage,time,take,changes) VALUES(?,?,?,?,?,?)")
    .run(board, item.id, stage, Date.now(), take, sameTake ? latest.changes : changes.trim()).lastInsertRowid;
  return { version, stage, take, item: item.id };
}
export function review(board) {
  const link = connection(board) ?? null;
  if (link) link.url = threadUrl(link.thread);
  const versions = db
    .prepare(
      `SELECT r.version,r.stage,r.take,r.changes,r.time,i.kind,i.id,i.title FROM results r
    JOIN items i ON r.item=i.id WHERE board=? ORDER BY version DESC`,
    )
    .all(board);
  // Old notes stay visible on the original assets, but are never replayed to watchers.
  const notes = db
    .prepare(
      `SELECT id,time,payload,r.seq IS NOT NULL AS tracked,r.fetched_at AS fetchedAt,r.thread AS fetchedBy
    FROM comments c LEFT JOIN comment_receipts r ON c.seq=r.seq WHERE c.board=?
    UNION ALL SELECT id,time,payload,0,NULL,NULL FROM feedback WHERE board=? ORDER BY time DESC`,
    )
    .all(board, board)
    .map(({ payload, ...row }) => ({ ...row, ...JSON.parse(payload) }));
  const lastPoll = db.prepare("SELECT checked_at FROM feed_checks WHERE board=?").get(board)?.checked_at ?? null;
  return { link, versions, notes, history: history(board), lastPoll };
}

/** The recording behind a comment he spoke (voice.mjs). */
export const voicePath = (id) => join(D.VOICE_DIR, id + ".m4a");

/** A comment on assets (board null, at least one id), or on a board's draft (board and version; ids are
 *  the references shown with it). An asset's comment is found on it everywhere it is shown.
 *  voice: only for a spoken one, its length and what was said when. */
export function comment(board, { id, ids = [], version, at, text }, voice) {
  board ??= null;
  if (
    typeof id !== "string" ||
    !/^[0-9a-f]{32}$/.test(id) ||
    typeof text !== "string" ||
    !text.trim() ||
    text.length > (voice ? 20000 : 4000) ||
    !Array.isArray(ids) ||
    ids.length > 100 ||
    !ids.every((x) => typeof x === "string") ||
    new Set(ids).size !== ids.length ||
    (version != null && !Number.isSafeInteger(version))
  )
    throw invalid("Write a comment and select up to 100 items.");
  const payload = JSON.stringify({ ids, version, at, text: text.trim(), voice });
  const prev = db.prepare("SELECT * FROM comments WHERE id=?").get(id);
  if (prev) {
    if ((prev.board ?? null) !== board || prev.payload !== payload)
      throw invalid("This comment has already been posted.");
    return prev.seq;
  }
  const result =
    version == null || !board
      ? null
      : db.prepare("SELECT item FROM results WHERE board=? AND version=?").get(board, version);
  if (version != null && !result) throw invalid("Unknown draft.");
  if (!result && !ids.length) throw invalid("Choose an item to comment on.");
  if (ids.length && board) {
    const allowed = new Set([...D.deepItems(board), ...history(board)].map((x) => x.id));
    if (!ids.every((x) => allowed.has(x))) throw invalid("Selection no longer belongs to this board.");
  } else if (!ids.every((x) => D.getItem(x))) throw invalid("That item is no longer in the library.");
  if (at != null) {
    const item = result?.item ?? (ids.length === 1 ? ids[0] : null);
    if (
      !Number.isFinite(at) ||
      at < 0 ||
      !item ||
      !["video", "audio", "song"].includes(D.getItem(item)?.kind)
    )
      throw invalid("Invalid playback position.");
  }
  const seq = db
    .prepare("INSERT INTO comments(board,id,time,payload) VALUES (?,?,?,?)")
    .run(board, id, Date.now(), payload).lastInsertRowid;
  // Pre-existing notes have no tracking record until they are actually fetched.
  db.prepare("INSERT INTO comment_receipts(seq) VALUES (?)").run(seq);
  const about = db.prepare("INSERT INTO comment_items(seq,item) VALUES (?,?)");
  for (const item of ids) about.run(seq, item);
  return seq;
}

/** Pin a comment to another moment of its clip. On a spoken one, the second of each sentence moves along with it. */
export function moveComment(id, at) {
  const row = db.prepare("SELECT seq,board,payload FROM comments WHERE id=?").get(String(id));
  const note = row && JSON.parse(row.payload);
  if (note?.at == null || !Number.isFinite(at) || at < 0) throw invalid("That comment cannot move there.");
  const item = note.ids[0] ?? db.prepare("SELECT item FROM results WHERE board=? AND version=?").get(row.board, note.version)?.item;
  const by = at - note.at, end = D.getItem(item)?.duration || Infinity;
  for (const s of note.voice?.said ?? []) s.at = Math.max(0, Math.min(end, s.at + by));
  db.prepare("UPDATE comments SET payload=? WHERE seq=?").run(JSON.stringify({ ...note, at }), row.seq);
  return note.ids;
}

/** Every comment on one asset, newest first, wherever it was written. */
export function itemNotes(item) {
  // Whether any agent will hear it: a linked board holds the asset, on itself, inside it, or in its history.
  const watched = !!db
    .prepare(
      `WITH RECURSIVE up(id) AS (SELECT board_id FROM board_items WHERE item_id=?1
        UNION SELECT b.parent_id FROM boards b JOIN up ON b.id=up.id WHERE b.parent_id IS NOT NULL)
      SELECT 1 FROM connections WHERE board IN (SELECT id FROM up)
        OR board IN (SELECT board FROM observations WHERE item=?1) LIMIT 1`,
    )
    .get(item);
  return db
    .prepare(
      `SELECT c.id,c.time,c.payload,r.seq IS NOT NULL AS tracked,r.fetched_at AS fetchedAt,r.thread AS fetchedBy,
      (SELECT provider FROM connections WHERE thread=r.thread) AS fetchedWith
    FROM comment_items ci JOIN comments c ON c.seq=ci.seq LEFT JOIN comment_receipts r ON r.seq=c.seq
    WHERE ci.item=? ORDER BY c.time DESC,c.seq DESC`,
    )
    .all(item)
    .map(({ payload, ...row }) => ({ ...row, watched, ...JSON.parse(payload) }));
}
/** How many comments each commented asset has. */
export const commentCounts = () =>
  Object.fromEntries(
    db.prepare("SELECT item,count(*) n FROM comment_items GROUP BY item").all().map((r) => [r.item, r.n]),
  );

/** What an agent gets with a spoken comment: the recording, and for a clip the second each sentence was said over. */
export const spoken = (id, voice) => voice && {
  recording: voicePath(id),
  said: voice.said?.length > 1 ? voice.said.map((s) => ({ at_second: Math.round(s.at * 10) / 10, text: s.text })) : undefined,
};

function asset(id) {
  const it = D.getItem(id);
  if (!it) return { id, missing: true };
  return { id, title: it.title, kind: it.kind, path: it.path || it.audio, url: it.url };
}

/** Remember that a reader has these comments, so the page can say so. */
export function markFetched(seqs, thread = null, at = Date.now()) {
  const receipt = db.prepare(`INSERT INTO comment_receipts(seq,fetched_at,thread) VALUES (?,?,?)
    ON CONFLICT(seq) DO UPDATE SET fetched_at=excluded.fetched_at,thread=excluded.thread
    WHERE fetched_at IS NULL OR (thread IS NULL AND excluded.thread IS NOT NULL)`);
  for (const seq of seqs) receipt.run(seq, at, thread);
}

// Independent readers keep their own cursors. Reading never consumes another agent's comments.
export async function watchBoard(board, { after = 0, waitSeconds = 0, thread } = {}) {
  if (
    !Number.isSafeInteger(after) ||
    after < 0 ||
    !Number.isInteger(waitSeconds) ||
    waitSeconds < 0 ||
    waitSeconds > 25
  )
    throw invalid("Use a non-negative cursor and a wait of 0 to 25 seconds.");
  if (thread !== undefined) {
    const c = connection(board);
    if (!thread || typeof thread !== "string")
      throw invalid("Provide the current thread ID for media capture.");
    if (!c) {
      connect(board, thread);
      void refresh(connection(board));
    } else if (c.thread !== thread)
      throw invalid("Another agent is already capturing media here. Omit thread to read comments only.");
  }
  db.prepare(`INSERT INTO feed_checks(board,checked_at) VALUES (?,?)
    ON CONFLICT(board) DO UPDATE SET checked_at=excluded.checked_at`).run(board, Date.now());
  const until = Date.now() + waitSeconds * 1000;
  // A board hears the comments written on it, and every comment on an asset it holds (on it, on a board inside
  // it, or in its history), wherever that comment was written. A draft's comment stays with its own board.
  const query = db.prepare(
    `WITH RECURSIVE inside(id) AS (SELECT ?1 UNION ALL SELECT b.id FROM boards b JOIN inside ON b.parent_id=inside.id)
    SELECT seq,id,time,payload FROM comments c WHERE seq>?2 AND (board=?1 OR (
      json_extract(payload,'$.version') IS NULL AND EXISTS (SELECT 1 FROM comment_items ci WHERE ci.seq=c.seq AND (
        ci.item IN (SELECT item_id FROM board_items WHERE board_id IN (SELECT id FROM inside))
        OR ci.item IN (SELECT item FROM observations WHERE board=?1)))))
    ORDER BY seq LIMIT 50`,
  );
  let rows;
  do {
    rows = query.all(board, after);
    if (rows.length || Date.now() >= until) break;
    await delay(400);
  } while (true);
  const comments = rows.map(({ seq, id, time, payload }) => {
    const { ids, version, at, text, voice } = JSON.parse(payload);
    const draft =
      version == null
        ? null
        : db.prepare("SELECT item,take,stage FROM results WHERE board=? AND version=?").get(board, version);
    return {
      seq,
      id,
      time,
      text,
      at,
      ...spoken(id, voice),
      draft: draft ? { ...asset(draft.item), version, take: draft.take, stage: draft.stage } : undefined,
      items: ids.map(asset),
    };
  });
  // Only mark rows in this response. A high cursor or empty check proves nothing
  // about earlier comments. Unidentified readers must not be attributed to a thread.
  const checked = Date.now();
  markFetched(comments.map((c) => c.seq), thread, checked);
  return { board, comments, after: comments.at(-1)?.seq ?? after };
}

// The names MoodyBoards answers to: this machine, the tailnet, and moody.cdxker.com (a tunnel behind a Cloudflare login).
const HOSTS = /^(localhost|127\.0\.0\.1|moody\.(localhost|nightbrew|cdxker\.com))(:\d+)?$/;
const sameOrigin = (req) => ["http://" + req.headers.host, "https://" + req.headers.host].includes(req.headers.origin);

// Every request: addressed to one of our names (so a rebound DNS name can't reach 127.0.0.1), and, when a browser
// says which page sent it, sent by our own page. Agents and scripts send no Origin and are let through.
export function trusted(req) {
  return HOSTS.test(req.headers.host || "") && (req.headers.origin === undefined || sameOrigin(req));
}

// Only the page itself, opened on this machine, the tailnet or moody.cdxker.com, may post.
export function local(req) {
  if (
    req.method !== "POST" ||
    !HOSTS.test(req.headers.host || "") ||
    !sameOrigin(req) ||
    req.headers["x-moody-review"] !== "1"
  )
    throw Object.assign(new Error("Open MoodyBoards locally to make changes."), { status: 403 });
}
/** Comments on assets. GET with an item: its comments. GET without: how many each asset has. POST: a new one. */
export function commentsRoute(req, item, body) {
  if (req.method === "GET") return item ? { notes: itemNotes(item) } : { counts: commentCounts() };
  local(req);
  comment(null, body);
  return { counts: commentCounts(), notes: body.ids.length === 1 ? itemNotes(body.ids[0]) : [] };
}
export async function reviewRoute(req, board, body) {
  if (req.method === "GET") return review(board.id);
  local(req);
  if (body.action === "connect") {
    connect(board.id, body.thread);
    void refresh(connection(board.id));
  } else if (body.action === "publish")
    await publish(board.id, body.item, body.stage, body.changes, body.sameTake);
  else if (body.action === "comment") comment(board.id, body);
  else throw invalid("Unknown review action.");
  return review(board.id);
}

// The board player opens the latest version. Only offer that version for review.
// Roll saves in nested sections up to one entry per project and local calendar day.
export function journal() {
  return db.prepare(`
    WITH RECURSIVE tree(root,id) AS (
      SELECT id,id FROM boards WHERE parent_id IS NULL
      UNION ALL SELECT tree.root,b.id FROM boards b JOIN tree ON b.parent_id=tree.id
    ), events AS (
      SELECT board,item,time,stage,changes,version,1 AS total FROM results
      WHERE version IN (SELECT max(version) FROM results GROUP BY board)
      UNION ALL
      SELECT tree.root,bi.item_id,max(bi.added_at), 'Saved','',NULL,count(DISTINCT bi.item_id)
      FROM tree JOIN board_items bi ON bi.board_id=tree.id
      JOIN items i ON i.id=bi.item_id AND i.flag>=0 AND i.missing=0
      GROUP BY tree.root,date(bi.added_at/1000,'unixepoch','localtime')
    )
    SELECT e.*,b.name,i.kind,i.title FROM events e JOIN boards b ON b.id=e.board JOIN items i ON i.id=e.item
    ORDER BY e.time DESC, e.board LIMIT 100
  `).all();
}
