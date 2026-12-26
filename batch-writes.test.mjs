// Board writes that touch many rows run as one transaction: one disk sync instead of one per row, and all or nothing.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const dir = mkdtempSync(join(tmpdir(), "moody-batch-writes-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
after(() => { D.db.close(); rmSync(dir, { recursive: true, force: true }); });
for (const id of ["a", "b", "c", "bad"]) D.upsertItem({ id, kind: "image", source: "manual", title: id, path: `/${id}.png` });
const onBoard = (b) => D.boardItems(b).map((i) => i.id);
// No transaction is left open: BEGIN only succeeds outside one. Works where node:sqlite has no isTransaction.
const noOpenTransaction = () => { D.db.exec("BEGIN"); D.db.exec("ROLLBACK"); return true; };

test("board writes land as before", () => {
  const b = D.createBoard("Batch").id;
  assert.equal(D.addToBoard(b, ["a", "b", "c", "nope"]), 3);
  D.reorderBoard(b, ["c", "a", "b"]);
  assert.deepEqual(onBoard(b), ["c", "a", "b"]);
  D.removeFromBoard(b, ["a"]);
  assert.deepEqual(onBoard(b), ["c", "b"]);
  const s = D.createBoard("Inner", "", b).id;
  D.addToBoard(s, ["b"]);
  D.removeFromSubtree(b, ["b"]);
  assert.deepEqual([onBoard(b), onBoard(s)], [["c"], []]);
  assert.ok(noOpenTransaction());
});

test("a save that fails part way saves nothing", () => {
  const b = D.createBoard("Atomic").id;
  D.db.exec("CREATE TEMP TRIGGER no_bad BEFORE INSERT ON board_items WHEN NEW.item_id = 'bad' BEGIN SELECT RAISE(ABORT, 'boom'); END");
  try { assert.throws(() => D.addToBoard(b, ["a", "b", "bad"]), /boom/); } finally { D.db.exec("DROP TRIGGER no_bad"); }
  assert.deepEqual(onBoard(b), []);
  assert.ok(noOpenTransaction());
});

test("inTransaction joins one that is already open", () => {
  const b = D.createBoard("Nested").id;
  D.inTransaction(() => { D.addToBoard(b, ["a"]); D.inTransaction(() => D.addToBoard(b, ["b"])); });
  assert.deepEqual(onBoard(b), ["a", "b"]);
  assert.throws(() => D.inTransaction(() => { D.addToBoard(b, ["c"]); throw new Error("undo"); }), /undo/);
  assert.deepEqual(onBoard(b), ["a", "b"]);
});

test("a write SQLite rolls back by itself still fails cleanly", () => {
  const b = D.createBoard("Self rollback").id;
  D.db.exec("CREATE TEMP TRIGGER undo_bad BEFORE INSERT ON board_items WHEN NEW.item_id = 'bad' BEGIN SELECT RAISE(ROLLBACK, 'gone'); END");
  try { assert.throws(() => D.addToBoard(b, ["a", "bad"]), /gone/); } finally { D.db.exec("DROP TRIGGER undo_bad"); }
  assert.ok(noOpenTransaction());
  D.addToBoard(b, ["a", "b"]); // and the next write commits as usual
  assert.deepEqual(onBoard(b), ["a", "b"]);
});

test("deleting a board moves its sections up, or does nothing at all", () => {
  const top = D.createBoard("Doomed").id, kid = D.createBoard("Kept", "", top).id;
  D.addToBoard(top, ["a"]);
  D.db.exec("CREATE TEMP TRIGGER no_delete BEFORE DELETE ON boards WHEN OLD.id = '" + top + "' BEGIN SELECT RAISE(ABORT, 'boom'); END");
  try { assert.throws(() => D.deleteBoard(top), /boom/); } finally { D.db.exec("DROP TRIGGER no_delete"); }
  assert.equal(D.findBoard(kid).parent_id, top); // the section was not moved out of a board that still exists
  assert.deepEqual(onBoard(top), ["a"]);
  D.deleteBoard(top);
  assert.equal(D.findBoard(top), null);
  assert.equal(D.findBoard(kid).parent_id, null);
  assert.ok(noOpenTransaction());
});
