// A board request builds the board tree once and hands it to deepItems. The items must be exactly what deepItems
// finds when it builds the tree itself.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const dir = mkdtempSync(join(tmpdir(), "moody-board-tree-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
after(() => { D.db.close(); rmSync(dir, { recursive: true, force: true }); });
for (const id of ["a", "b", "c", "d"]) D.upsertItem({ id, kind: "image", source: "manual", title: id, path: `/${id}.png` });
const film = D.ensureBoard("Film / Characters / Siren");
D.addToBoard(D.findBoard("Film").id, ["a"]);
D.addToBoard(D.findBoard("Film / Characters").id, ["b", "c"]);
D.addToBoard(film.id, ["c", "d"]);

test("deepItems with a tree it was given matches the tree it builds", () => {
  const boards = D.listBoards(), root = D.findBoard("Film").id;
  for (const unique of [false, true]) assert.deepEqual(D.deepItems(root, { unique, boards }), D.deepItems(root, { unique }));
  assert.deepEqual(D.subtree(root, boards).map((b) => b.name), ["Film", "Characters", "Siren"]);
  assert.deepEqual(D.deepItems(root).map((i) => i.id), ["a", "b", "c", "c", "d"]);
  assert.deepEqual(D.deepItems(root, { unique: true, boards }).find((i) => i.id === "c").in_boards.length, 2);
});
