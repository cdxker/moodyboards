import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, appendFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes, randomUUID } from "node:crypto";
const dir = mkdtempSync(join(tmpdir(), "moody-review-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
const { history, scan, connect, connection, media } = await import("./capture.mjs");
const { journal, publish, comment, commentCounts, commentsRoute, itemNotes, review, reviewRoute, watchBoard } =
  await import("./review.mjs");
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
test("a picture on one line of many chunks, and an unfinished one after it, are each read whole", async () => {
  const b = setup(),
    link = connection(b.id),
    f = join(dir, "long-log");
  const line = (bytes) =>
    JSON.stringify({ ...codex, payload: { ...codex.payload, output: [{ type: "input_image", image_url: "data:image/png;base64," + bytes.toString("base64") }] } });
  const one = randomBytes(1_500_000), two = randomBytes(1_200_000), second = line(two);
  writeFileSync(f, line(one) + "\n" + second.slice(0, 1_100_000)); // reads in 512 KB chunks: both lines span several
  await scan(link, f, "Codex");
  const saved = () => history(b.id).map((r) => readFileSync(D.getItem(r.id).path));
  assert.deepEqual(saved(), [one]);
  appendFileSync(f, second.slice(1_100_000) + "\n");
  await scan(link, f, "Codex");
  assert.deepEqual(saved().sort(Buffer.compare), [one, two].sort(Buffer.compare));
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
    { host: "moody.cdxker.com", origin: "https://evil.example" },
    { host: "moody.cdxker.com.evil.example", origin: "https://moody.cdxker.com.evil.example" },
  ])
    await assert.rejects(reviewRoute({ ...req, headers: { ...headers, ...change } }, b, body), /locally/);
  await assert.rejects(reviewRoute(req, b, { ...body, action: "send" }), /Unknown/);
  const outside = { ...headers, host: "moody.cdxker.com", origin: "https://moody.cdxker.com" };
  await assert.rejects(reviewRoute({ ...req, headers: outside }, b, { ...body, action: "send" }), /Unknown/); // let in, as the tunnel is behind a login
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
test("A history item can be commented on and saved elsewhere with the same id, and both boards hear about it", async () => {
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
  // The comment is on the asset: each board that holds it hears both, and the asset lists both.
  assert.deepEqual((await watchBoard(b.id)).comments.map((c) => c.text), ["Too bright", "An example of clipping"]);
  assert.deepEqual((await watchBoard(other.id)).comments.map((c) => c.text), ["Too bright", "An example of clipping"]);
  assert.deepEqual(itemNotes(id).map((n) => n.text), ["An example of clipping", "Too bright"]);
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

test("A comment written in the library lands on the asset and reaches every board that holds it", async () => {
  const project = setup(),
    section = D.createBoard(randomUUID(), "", project.id),
    elsewhere = setup();
  const pic = D.upsertItem({ id: "lib-pic", kind: "image", source: "manual", title: "Street", path: "/street.jpg" });
  const loose = D.upsertItem({ id: "lib-loose", kind: "image", source: "manual", title: "Loose", path: "/loose.jpg" });
  const clip = D.upsertItem({ id: "lib-clip", kind: "video", source: "manual", title: "Walk", path: "/walk.mp4" });
  D.addToBoard(section.id, [pic]);
  const uid = () => randomUUID().replaceAll("-", "");
  const body = { id: uid(), ids: [pic], text: "The red is doing all the work" };
  const seq = comment(null, body);
  assert.equal(comment(null, body), seq); // a retry is the same comment
  assert.throws(() => comment(section.id, body), /already/);
  assert.throws(() => comment(null, { id: uid(), ids: [], text: "About nothing" }), /Choose an item/);
  assert.throws(() => comment(null, { id: uid(), ids: ["no-such-item"], text: "Gone" }), /no longer in the library/);
  assert.throws(() => comment(null, { id: uid(), ids: [pic], version: 1, text: "A draft" }), /Unknown draft/);
  assert.throws(() => comment(null, { id: uid(), ids: [pic], at: 3, text: "A picture has no time" }), /playback/);
  comment(null, { id: uid(), ids: [clip], at: 4.5, text: "Cut here" });
  comment(null, { id: uid(), ids: [loose], text: "On no board" });
  comment(null, { id: uid(), ids: [pic, loose], text: "These two" });

  assert.deepEqual(itemNotes(pic).map((n) => n.text), ["These two", "The red is doing all the work"]);
  assert.equal(itemNotes(clip)[0].at, 4.5);
  assert.ok(itemNotes(pic)[1].tracked);
  assert.deepEqual(
    [pic, loose, clip].map((id) => commentCounts()[id]),
    [2, 2, 1],
  );
  // The section holds the picture, so it and the project above it hear its comments. Another board does not.
  const heard = async (board) => (await watchBoard(board, { after: seq - 1 })).comments.map((c) => c.text);
  assert.deepEqual(await heard(section.id), ["The red is doing all the work", "These two"]);
  assert.deepEqual(await heard(project.id), ["The red is doing all the work", "These two"]);
  assert.deepEqual(await heard(elsewhere.id), []);
  assert.equal((await watchBoard(section.id, { after: seq - 1 })).comments[1].items.length, 2);
  // Reading marks what was read. A comment on an asset no board holds waits until a board takes the asset in.
  const onLoose = () => itemNotes(loose).find((n) => n.text === "On no board");
  assert.ok(itemNotes(pic)[1].fetchedAt);
  assert.equal(onLoose().fetchedAt, null);
  D.addToBoard(elsewhere.id, [loose]);
  assert.deepEqual(await heard(elsewhere.id), ["On no board", "These two"]);
  assert.ok(onLoose().fetchedAt);
  // A draft's comment stays with its own board even when it shows an asset another board holds.
  const path = join(dir, "lib-draft.mp4");
  writeFileSync(path, "draft");
  D.upsertItem({ id: "lib-draft", kind: "video", source: "manual", title: "Cut", path });
  const draft = await publish(project.id, "lib-draft");
  D.addToBoard(section.id, [loose]); // both the project and the other board now hold it
  comment(project.id, { id: uid(), ids: [loose], version: draft.version, text: "Like this one" });
  assert.ok(!(await heard(elsewhere.id)).includes("Like this one"));
  assert.ok((await heard(project.id)).includes("Like this one"));
});
test("The page posts an asset's comment from this machine only, and gets the counts and the asset's comments back", () => {
  D.upsertItem({ id: "route-pic", kind: "image", source: "manual", title: "Poster", path: "/poster.jpg" });
  const headers = { host: "moody.localhost", origin: "http://moody.localhost", "x-moody-review": "1" };
  const body = { id: "f".repeat(32), ids: ["route-pic"], text: "More grain" };
  for (const change of [{ origin: "http://evil.local" }, { "x-moody-review": "" }])
    assert.throws(() => commentsRoute({ method: "POST", headers: { ...headers, ...change } }, null, body), /locally/);
  assert.equal(commentsRoute({ method: "GET", headers }, null, {}).counts["route-pic"], undefined);
  const posted = commentsRoute({ method: "POST", headers }, null, body);
  assert.equal(posted.counts["route-pic"], 1);
  assert.equal(posted.notes[0].text, "More grain");
  assert.deepEqual(commentsRoute({ method: "GET", headers }, "route-pic", {}).notes, posted.notes);
});
test("journal groups nested saves by day and shows only the playable latest result", async () => {
  const root = setup();
  const child = D.createBoard("Studies", "", root.id);
  const path = join(dir, "journal.jpg");
  writeFileSync(path, "journal");
  const ids = ["sun", "rain", "fog"].map(id => D.upsertItem({ id, kind: "image", source: "manual", title: id, path }));
  D.addToBoard(root.id, [ids[0]]);
  D.addToBoard(child.id, ids);
  D.db.prepare("UPDATE board_items SET added_at=added_at-172800000 WHERE item_id=?").run(ids[2]);
  await publish(root.id, ids[0]);
  const latest = await publish(root.id, ids[1], "Final", "Rain");
  const rows = journal().filter(row => row.board === root.id);
  assert.deepEqual(rows.filter(r => r.stage === "Saved").map(r => r.total), [2, 1]);
  assert.deepEqual(rows.filter(r => r.version).map(r => [r.version, r.item, r.stage, r.changes]),
    [[latest.version, latest.item, "Final", "Rain"]]);
  assert.ok(!journal().some(r => r.board === child.id));
});

test("Deleting a board keeps the comments about its assets, on the assets and on other boards", async () => {
  const b = setup(),
    other = setup();
  const pic = D.upsertItem({ id: "del-pic", kind: "image", source: "manual", title: "Plate", path: "/plate.jpg" });
  D.addToBoard(b.id, [pic]);
  D.addToBoard(other.id, [pic]);
  comment(b.id, { id: randomUUID().replaceAll("-", ""), ids: [pic], text: "Keep this plate" });
  D.deleteBoard(b.id);
  assert.deepEqual(itemNotes(pic).map((n) => n.text), ["Keep this plate"]);
  assert.equal(commentCounts()[pic], 1);
  assert.deepEqual((await watchBoard(other.id)).comments.map((c) => c.text), ["Keep this plate"]);
});
