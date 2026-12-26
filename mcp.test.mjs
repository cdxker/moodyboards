import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const dir = mkdtempSync(join(tmpdir(), "moody-mcp-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
const { handleMcp } = await import("./mcp.mjs");
after(() => { D.db.close(); rmSync(dir, { force: true, recursive: true }); });

async function call(name, args = {}) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  const req = { method: "POST", async *[Symbol.asyncIterator]() { yield body; } };
  let out = "";
  await handleMcp(req, { writeHead() {}, end(s) { out = s; } }, { port: 0 });
  return JSON.parse(out).result.content[0].text;
}

test("tool results are compact JSON with the same value", async () => {
  const project = D.createBoard("Out of This Skin", "A film");
  const section = D.createBoard("Siren", "", project.id);
  const id = D.upsertItem({ id: "mcp-poem", kind: "poem", source: "manual", title: "Night tide", body: "line one\nline two", created_at: 1 });
  D.addToBoard(section.id, [id]);
  for (const [name, args] of [["list_boards"], ["search_items", { query: "tide" }], ["get_board", { board: "Out of This Skin", deep: true }], ["get_item", { id }]]) {
    const text = await call(name, args);
    const value = JSON.parse(text);
    assert.equal(text, JSON.stringify(value), name);
    assert.ok(!text.includes("\n"), name); // a newline inside a string is escaped, so none is left in the text
  }
  const boards = JSON.parse(await call("list_boards"));
  assert.deepEqual(boards.map((b) => b.path), ["Out of This Skin", "Out of This Skin / Siren"]);
  assert.equal(JSON.parse(await call("get_item", { id })).body, "line one\nline two");
});
