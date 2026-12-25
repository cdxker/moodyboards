// What agents read over MCP when they poll and nothing new has come in.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
const dir = mkdtempSync(join(tmpdir(), "moody-mcp-stop-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
const { handleMcp, addItem } = await import("./mcp.mjs");
const { comment } = await import("./review.mjs");
const S = await import("./shorts.mjs");
after(() => { D.db.close(); rmSync(dir, { force: true, recursive: true }); });

async function mcp(name, args = {}) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  const req = { method: "POST", async *[Symbol.asyncIterator]() { yield body; } };
  let out = "";
  await handleMcp(req, { writeHead() {}, end(s) { out = s; } }, { port: 0 });
  const { result } = JSON.parse(out);
  if (result.isError) throw new Error(result.content[0].text);
  return JSON.parse(result.content[0].text);
}

test("an empty watch_board answer repeats the stop rule, counting the first check", async () => {
  const board = D.createBoard("Film");
  const img = join(dir, "a.png"); writeFileSync(img, "png");
  D.addToBoard(board.id, [addItem({ path: img }).id]);
  const empty = await mcp("watch_board", { board: "Film" });
  assert.deepEqual(empty.comments, []);
  assert.match(empty.next, /three in a row/);
  assert.match(empty.next, /so did your first/);
  comment(null, { id: randomUUID().replaceAll("-", ""), ids: [D.boardItems(board.id)[0].id], text: "Darker sky" });
  const fresh = await mcp("watch_board", { board: "Film", after: empty.after });
  assert.equal(fresh.comments.length, 1);
  assert.equal(fresh.next, undefined, "new comments are work, not waiting");
});

test("an empty shorts_feedback answer says the same, and new feedback does not", async () => {
  const clip = join(dir, "c.mp4"); writeFileSync(clip, "mp4");
  const { short } = await S.submitShort(addItem({ path: clip }).id, { agent: "Claude", description: "A test clip." });
  const empty = await mcp("shorts_feedback", { agent: "Claude" });
  assert.deepEqual(empty.feedback, []);
  assert.match(empty.next, /three in a row/);
  S.react(short, -1, 1);
  const fresh = await mcp("shorts_feedback", { agent: "Claude", after: empty.after });
  assert.equal(fresh.feedback.length, 1);
  assert.equal(fresh.next, undefined);
});

test("the tool descriptions say the first check counts", async () => {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  let out = "";
  await handleMcp({ method: "POST", async *[Symbol.asyncIterator]() { yield body; } }, { writeHead() {}, end(s) { out = s; } }, { port: 0 });
  const tools = Object.fromEntries(JSON.parse(out).result.tools.map((t) => [t.name, t.description]));
  assert.match(tools.watch_board, /three polls in a row with no new comments, counting your first/);
  assert.match(tools.shorts_feedback, /three checks in a row, counting your first/);
});
