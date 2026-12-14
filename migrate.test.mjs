// Comments used to require a board. Opening an older database rebuilds the table so a comment can belong to an
// asset alone: every comment, receipt and cursor number must come through.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const dir = mkdtempSync(join(tmpdir(), "moody-migrate-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
const board = D.createBoard("Old board");
D.upsertItem({ id: "old-pic", kind: "image", source: "manual", title: "Old", path: "/old.jpg" });
D.addToBoard(board.id, ["old-pic"]);
D.db.exec(`
 CREATE TABLE comments (
   seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
   board TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE, time INTEGER NOT NULL, payload TEXT NOT NULL
 );
 CREATE INDEX board_comments ON comments(board,seq);
 CREATE TABLE comment_receipts (
   seq INTEGER PRIMARY KEY REFERENCES comments(seq) ON DELETE CASCADE,
   fetched_at INTEGER, thread TEXT
 );
`);
const add = D.db.prepare("INSERT INTO comments(id,board,time,payload) VALUES (?,?,?,?)");
add.run("a".repeat(32), board.id, 1000, JSON.stringify({ ids: ["old-pic"], text: "First" }));
add.run("b".repeat(32), board.id, 2000, JSON.stringify({ ids: [], version: 7, at: 3.5, text: "On a draft" }));
add.run("c".repeat(32), board.id, 3000, JSON.stringify({ ids: ["old-pic"], text: "Removed later" }));
D.db.exec(`INSERT INTO comment_receipts(seq,fetched_at,thread) VALUES (1,1500,'thread-1'),(2,NULL,NULL),(3,NULL,NULL);
  DELETE FROM comments WHERE seq=3;`); // number 3 was given out once, so it must never be given out again
const { comment, itemNotes, review, watchBoard } = await import("./review.mjs");
after(() => {
  D.db.close();
  rmSync(dir, { force: true, recursive: true });
});
test("an older database keeps its comments, receipts and cursor when comments move to assets", async () => {
  const all = D.db.prepare("SELECT seq,id,board,time FROM comments ORDER BY seq").all().map((r) => ({ ...r }));
  assert.deepEqual(all, [
    { seq: 1, id: "a".repeat(32), board: board.id, time: 1000 },
    { seq: 2, id: "b".repeat(32), board: board.id, time: 2000 },
  ]);
  assert.equal(D.db.prepare("PRAGMA table_info(comments)").all().find((c) => c.name === "board").notnull, 0);
  assert.deepEqual(
    D.db.prepare("SELECT seq,fetched_at,thread FROM comment_receipts ORDER BY seq").all().map((r) => ({ ...r })),
    [
      { seq: 1, fetched_at: 1500, thread: "thread-1" },
      { seq: 2, fetched_at: null, thread: null },
    ],
  );
  assert.deepEqual(D.db.prepare("PRAGMA foreign_keys").get().foreign_keys, 1);
  // The old comment is found on its asset, and the board still lists and feeds both.
  assert.equal(itemNotes("old-pic")[0].text, "First");
  assert.equal(itemNotes("old-pic")[0].fetchedAt, 1500);
  assert.equal(review(board.id).notes.length, 2);
  assert.deepEqual((await watchBoard(board.id)).comments.map((c) => c.seq), [1, 2]);
  // A new comment takes a number above every number ever used, so no agent's cursor skips it.
  const seq = comment(null, { id: "d".repeat(32), ids: ["old-pic"], text: "After the move" });
  assert.equal(seq, 4);
  assert.deepEqual((await watchBoard(board.id, { after: 3 })).comments.map((c) => c.text), ["After the move"]);
  // Deleting a comment still takes its receipt and its asset links with it.
  D.db.prepare("DELETE FROM comments WHERE seq=1").run();
  assert.equal(D.db.prepare("SELECT count(*) n FROM comment_receipts WHERE seq=1").get().n, 0);
  assert.equal(itemNotes("old-pic").length, 1);
});
