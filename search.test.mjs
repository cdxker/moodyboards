// search_items and the library list each item with the boards that hold it, for the page of results only.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const dir = mkdtempSync(join(tmpdir(), "moody-search-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
after(() => { D.db.close(); rmSync(dir, { recursive: true, force: true }); });
for (let i = 0; i < 6; i++)
  D.upsertItem({ id: "v" + i, kind: i % 2 ? "video" : "image", source: "manual", title: "Cut " + i, path: `/${i}.mp4`, created_at: 1000 + i });
const [a, b, c] = ["Alpha", "Beta", "Gamma"].map((n) => D.createBoard(n));

test("a filtered page lists every board that holds each item, in board order, and no others", () => {
  D.addToBoard(c.id, ["v1", "v3"]);
  D.addToBoard(a.id, ["v1"]);
  D.addToBoard(b.id, ["v1", "v2"]);
  const r = D.searchItems({ kind: "video" });
  assert.equal(r.total, 3);
  assert.deepEqual(r.items.map((i) => i.id), ["v5", "v3", "v1"]);
  assert.deepEqual(r.items.map((i) => i.board_ids), [[], [c.id], [a.id, b.id, c.id].sort()]);
});

test("paging and sorting keep each row's boards with it", () => {
  const page = D.searchItems({ sort: "old", limit: 2, offset: 1 });
  assert.deepEqual(page.items.map((i) => [i.id, i.board_ids]), [["v1", [a.id, b.id, c.id].sort()], ["v2", [b.id]]]);
  assert.deepEqual(D.searchItems({ kind: "image", query: "nothing like this" }).items, []);
});
