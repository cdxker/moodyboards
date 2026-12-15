// A storyboard is a board that holds exactly the panels it was last saved with, in order, each with its title, note,
// act and seconds. "New" is worked out against the storyboard before it, not sent by the agent.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const dir = mkdtempSync(join(tmpdir(), "moody-storyboard-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
after(() => { D.db.close(); rmSync(dir, { recursive: true, force: true }); });
for (const id of ["a", "b", "c", "d", "sheet"]) D.upsertItem({ id, kind: "image", source: "manual", title: "Frame " + id, path: `/${id}.png` });

test("saving makes the board a storyboard with its panels in order", () => {
  const sb = D.saveStoryboard("Film / Storyboard 01", [
    { id: "a", title: "The climb", note: "Hand over hand.", seconds: 4, act: "1  The climb" },
    { id: "b", title: "The hop", note: "Cut.", seconds: 1 },
  ], { description: "First pass" });
  assert.equal(sb.kind, "storyboard");
  assert.equal(sb.description, "First pass");
  assert.deepEqual([sb.panels, sb.seconds, sb.prev, sb.fresh], [2, 5, null, []]);
  const items = D.boardItems(sb.id);
  assert.deepEqual(items.map((i) => [i.id, i.panel, i.caption, i.act, i.seconds]), [["a", "The climb", "Hand over hand.", "1 The climb", 4], ["b", "The hop", "Cut.", "", 1]]);
  assert.equal(D.findBoard("Film / Storyboard 01").id, sb.id);
  assert.equal(D.listBoards().find((b) => b.id === sb.id).kind, "storyboard");
});

test("saving again replaces the list and keeps when a frame was first saved", () => {
  const id = D.findBoard("Film / Storyboard 01").id;
  D.addToBoard(id, ["sheet"]); // a hand-drawn contact sheet someone filed on it
  const first = D.db.prepare("SELECT added_at FROM board_items WHERE board_id = ? AND item_id = 'a'").get(id).added_at;
  D.db.prepare("UPDATE board_items SET added_at = 1000 WHERE board_id = ? AND item_id = 'a'").run(id);
  D.saveStoryboard(id, [{ id: "b", title: "The hop" }, { id: "a", title: "The climb", seconds: "3" }]);
  assert.deepEqual(D.boardItems(id).map((i) => [i.id, i.seconds]), [["b", null], ["a", 3]]);
  assert.equal(D.db.prepare("SELECT added_at FROM board_items WHERE board_id = ? AND item_id = 'a'").get(id).added_at, 1000);
  assert.ok(first > 1000);
  assert.ok(D.getItem("sheet"), "the frame itself stays in the library");
});

test("new is every frame the storyboard before it did not use", () => {
  const two = D.saveStoryboard("Film / Storyboard 02", [{ id: "a" }, { id: "c" }, { id: "d", seconds: 2 }]);
  assert.equal(two.prev.name, "Storyboard 01");
  assert.deepEqual(two.fresh, ["c", "d"]);
  assert.deepEqual(D.storyboardInfo(D.findBoard("Film / Storyboard 01").id).fresh, []);
  assert.equal(D.storyboardInfo(D.findBoard("Film").id), null);
});

test("bad lists are refused and change nothing", () => {
  const id = D.findBoard("Film / Storyboard 02").id;
  assert.throws(() => D.saveStoryboard(id, []), /panels required/);
  assert.throws(() => D.saveStoryboard(id, [{ id: "a" }, { id: "nope" }]), /no such item: nope/);
  assert.throws(() => D.saveStoryboard(id, [{ id: "a" }, { id: "a" }]), /only one panel/);
  assert.equal(D.boardItems(id).length, 3);
});

test("a board can be turned into a storyboard and back", () => {
  const b = D.createBoard("Loose frames");
  assert.equal(D.updateBoard(b.id, { kind: "storyboard" }).kind, "storyboard");
  assert.equal(D.updateBoard(b.id, { name: "Loose" }).kind, "storyboard");
  assert.equal(D.updateBoard(b.id, { kind: "" }).kind, "");
});

test("a gallery with items is not replaced by a storyboard save", () => {
  const sec = D.ensureBoard("Show / Storyboard");
  D.addToBoard(sec.id, ["a", "b"], "a caption");
  assert.throws(() => D.saveStoryboard("Show / Storyboard", [{ id: "c" }]), /is a gallery with 2 items/);
  assert.deepEqual(D.boardItems(sec.id).map((i) => [i.id, i.caption]), [["a", "a caption"], ["b", "a caption"]]);
  assert.equal(D.findBoard(sec.id).kind, "");
  D.updateBoard(sec.id, { kind: "storyboard" }); // "Show as a storyboard" in the board menu
  assert.deepEqual(D.boardItems(D.saveStoryboard(sec.id, [{ id: "c" }]).id).map((i) => i.id), ["c"]);
});

test("an empty board can become a storyboard by saving", () => {
  const empty = D.createBoard("Empty frames");
  assert.equal(D.saveStoryboard(empty.id, [{ id: "a" }]).kind, "storyboard");
});
