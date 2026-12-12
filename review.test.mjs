import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, appendFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
const dir = mkdtempSync(join(tmpdir(), "moody-review-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
const { history, scan, connect, connection, media } = await import("./capture.mjs");
const { publish, comment, review, reviewRoute, watchBoard } = await import("./review.mjs");
after(() => {
  D.db.close();
  rmSync(dir, { force: true, recursive: true });
});
function setup() {
  const b = D.createBoard(randomUUID());
  D.db
    .prepare("INSERT INTO connections(board,thread,title,provider) VALUES (?,?,?,?)")
    .run(b.id, randomUUID(), "test", "codex");
  return b;
}
const codex = {
  type: "response_item",
  timestamp: "2026-01-01T00:00:01Z",
  payload: {
    type: "custom_tool_call_output",
    output: [{ type: "input_image", image_url: "data:image/png;base64,YQ==" }],
  },
};
const fable = {
  type: "user",
  timestamp: "2026-01-01T00:00:02Z",
  message: {
    content: [
      {
        type: "tool_result",
        content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "Yg==" } }],
      },
    ],
  },
};
test("capture only tool media, dedupe, follow appends and survive incomplete lines", async () => {
  const b = setup(),
    link = connection(b.id),
    f = join(dir, "log");
  writeFileSync(
    f,
    JSON.stringify(codex) + "\n" + JSON.stringify(codex) + "\n" + JSON.stringify(fable).slice(0, 33),
  );
  await scan(link, f, "Codex");
  assert.equal(history(b.id).length, 1);
  assert.equal(history(b.id)[0].repeats, 2);
  appendFileSync(f, JSON.stringify(fable).slice(33) + "\n");
  await scan(link, f, "Fable helper");
  await scan(link, f, "Fable helper");
  const rows = history(b.id);
  assert.deepEqual(
    rows.map((r) => r.origin),
    ["Fable helper", "Codex"],
  );
  assert.equal(D.searchItems().total, 0);
  D.addToBoard(b.id, [rows[0].id]);
  assert.equal(D.searchItems().total, 1);
  connect(b.id, null);
  assert.equal(history(b.id).length, 0);
  assert.equal(D.boardItems(b.id).length, 1);
  assert.deepEqual(media({ ...fable, type: "api-request-blob" }), []);
  assert.deepEqual(media({ ...codex, type: "event_msg" }), []);
  assert.deepEqual(media({ type: "user", message: { content: fable.message.content[0].content } }), []);
});
test("a render preserves a take, a new direction needs a description, and references keep their order", async () => {
  const b = setup(),
    path = join(dir, "study.jpg");
  const item = D.upsertItem({ id: "ref", kind: "image", source: "manual", title: "Camera", path });
  writeFileSync(path, "first");
  const v1 = await publish(b.id, item);
  writeFileSync(path, "second");
  assert.equal(readFileSync(D.getItem(v1.item).path, "utf8"), "first");
  await assert.rejects(publish(b.id, item), /creative direction/);
  const final = await publish(b.id, item, "Final", "", 1);
  assert.equal(final.take, 1);
  const v2 = await publish(b.id, item, "Draft", "Restaged");
  assert.equal(v2.take, 2);
  await assert.rejects(publish(b.id, item, "Final", "", 1), /changed/);
  D.addToBoard(b.id, [item, v1.item]);
  D.updateItem(item, { flag: 1 });
  const body = {
    id: randomUUID().replaceAll("-", ""),
    ids: [v1.item, item],
    version: v2.version,
    text: "Use the camera from the right",
  };
  const seq = comment(b.id, body);
  assert.equal(comment(b.id, body), seq);
  assert.throws(() => comment(b.id, { ...body, text: "Different" }), /already/);
  const first = await watchBoard(b.id);
  assert.equal(first.comments[0].draft.path, D.getItem(v2.item).path);
  assert.deepEqual(
    first.comments[0].items.map((i) => i.id),
    body.ids,
  );
  assert.equal(first.comments[0].items[1].flag, undefined);
  assert.deepEqual((await watchBoard(b.id)).comments, first.comments);
  assert.deepEqual((await watchBoard(b.id, { after: seq })).comments, []);
  assert.equal(review(b.id).notes.length, 1);
  const other = setup();
  assert.throws(() => comment(other.id, body), /Unknown draft|already/);
  assert.throws(() => comment(other.id, { ...body, id: "a".repeat(32), version: null }), /no longer/);
  assert.throws(() => comment(b.id, { ...body, at: 2, id: "b".repeat(32) }), /Invalid playback/);
  assert.deepEqual((await watchBoard(other.id)).comments, []);
});
test("Comments work on Nightbrew without a thread. Reject cross-origin, missing headers and obsolete sends.", async () => {
  const b = D.createBoard(randomUUID());
  D.upsertItem({ id: "song", source: "manual", kind: "audio", path: "/test.mp3", title: "Mix" });
  D.addToBoard(b.id, ["song"]);
  const body = { action: "comment", id: "c".repeat(32), ids: ["song"], at: 11.8, text: "Build from silence" };
  const headers = { host: "moody.nightbrew", origin: "http://moody.nightbrew", "x-moody-review": "1" };
  const req = { method: "POST", headers };
  for (const change of [
    { origin: "http://evil.local" },
    { "x-moody-review": "" },
    { host: "outside", origin: "http://outside" },
  ])
    await assert.rejects(reviewRoute({ ...req, headers: { ...headers, ...change } }, b, body), /locally/);
  await assert.rejects(reviewRoute(req, b, { ...body, action: "send" }), /Unknown/);
  const pending = watchBoard(b.id, { waitSeconds: 2 });
  const d = await reviewRoute(req, b, body);
  assert.equal(d.notes[0].at, 11.8);
  const read = await pending;
  assert.equal(read.comments[0].items[0].path, "/test.mp3");
  assert.equal(read.comments[0].at, 11.8);
  assert.equal(d.link, null);
  assert.ok(d.lastPoll);
  await assert.rejects(watchBoard(b.id, { after: -1 }), /cursor/);
});
test("A history item can be commented on and saved elsewhere with the same id and independent board feeds", async () => {
  const b = setup(),
    other = D.createBoard(randomUUID());
  const file = join(dir, "more");
  writeFileSync(file, JSON.stringify(fable) + "\n");
  await scan(connection(b.id), file, "Fable");
  const id = history(b.id)[0].id;
  comment(b.id, { id: "d".repeat(32), ids: [id], text: "Too bright" });
  D.addToBoard(other.id, [id]);
  comment(other.id, { id: "e".repeat(32), ids: [id], text: "An example of clipping" });
  assert.equal((await watchBoard(b.id)).comments[0].text, "Too bright");
  assert.equal((await watchBoard(other.id)).comments[0].items[0].id, id);
  assert.equal(review(other.id).notes.length, 1);
  await assert.rejects(watchBoard(b.id, { thread: randomUUID() }), /already capturing/);
});

test("Video timestamps stay with the chosen take or individual board clip", async () => {
  const b = setup();
  const path = join(dir, "clip.mp4");
  writeFileSync(path, "clip");
  const clip = D.upsertItem({ id: "clip", kind: "video", source: "manual", title: "Study", path });
  D.addToBoard(b.id, [clip]);
  const draft = await publish(b.id, clip);
  const note = { id: randomUUID().replaceAll("-", ""), version: draft.version, at: 15.25, text: "Hold" };
  comment(b.id, note);
  await publish(b.id, clip, "Draft", "Another edit");
  comment(b.id, { id: randomUUID().replaceAll("-", ""), ids: [clip], at: 0, text: "Start here" });
  const { comments } = await watchBoard(b.id);
  assert.equal(comments[0].at, 15.25);
  assert.equal(comments[0].draft.id, draft.item);
  assert.equal(comments[1].at, 0);
  assert.equal(comments[1].items[0].id, clip);
  assert.equal(review(b.id).notes.find((n) => n.id === note.id).version, draft.version);
});

test("Only returned comments get receipts, and anonymous reads do not identify a thread", async () => {
  const b = setup(), thread = connection(b.id).thread;
  const clip = D.upsertItem({ id: "receipt-clip", source: "manual", kind: "video", path: "/r.mp4" });
  D.addToBoard(b.id, [clip]);
  const post = (text) => comment(b.id, { id: randomUUID().replaceAll("-", ""), ids: [clip], text });
  const first = post("one");
  post("two");
  const note = (text) => review(b.id).notes.find((n) => n.text === text);
  assert.ok(note("one").tracked);
  await watchBoard(b.id, { after: first });
  assert.equal(note("one").fetchedAt, null);
  assert.ok(note("two").fetchedAt);
  assert.equal(note("two").fetchedBy, null);
  await watchBoard(b.id, { thread });
  assert.equal(note("one").fetchedBy, thread);
  assert.equal(note("two").fetchedBy, thread);
  await watchBoard(b.id);
  assert.equal(note("two").fetchedBy, thread);
  post("three");
  assert.equal(note("three").fetchedAt, null);
  assert.ok(review(b.id).lastPoll);
});
