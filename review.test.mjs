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
const { publish, feedback, review, reviewRoute, recoverSends } = await import("./review.mjs");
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
    id: randomUUID(),
    thread: connection(b.id).thread,
    ids: [v1.item, item],
    version: v2.version,
    comparison: final.version,
    text: "Use the camera from the right",
  };
  let sends = 0;
  async function send(id, msg) {
    sends++;
    assert.equal(id, body.thread);
    assert.match(msg, /Left · Take 2/);
    assert.match(msg, /Right · Take 1/);
    assert.match(msg, /2. Liked · Camera/);
  }
  await feedback(b, body, "local", send);
  await feedback(b, body, "local", send);
  assert.equal(sends, 1);
  assert.equal(review(b.id).notes[0].status, "Sent to T3");
  await assert.rejects(feedback(b, { ...body, id: randomUUID(), ids: ["outside"] }, "local", send), /no longer/);
  await assert.rejects(feedback(b, { ...body, thread: "changed" }, "local", send), /Thread changed/);
  await assert.rejects(feedback(b, { ...body, at: 20 }, "local", send), /Invalid time/);
});
test("detail timestamp stays on the viewed media and interrupted sends require inspection", async () => {
  const b = setup();
  D.upsertItem({ id: "song", source: "manual", kind: "audio", path: "/test.mp3", title: "Mix" });
  D.addToBoard(b.id, ["song"]);
  const body = {
    thread: connection(b.id).thread,
    id: randomUUID(),
    detail: "song",
    ids: ["song"],
    at: 11,
    end: 17,
    text: "Build from silence",
  };
  await feedback(b, body, "local", async (_, msg) => {
    assert.match(msg, /Viewing Mix/);
    assert.match(msg, /At 11 seconds to 17/);
  });
  D.db.prepare("UPDATE feedback SET status='Sending' WHERE id=?").run(body.id);
  recoverSends();
  assert.equal(review(b.id).notes[0].status, "Check thread");
  await assert.rejects(
    reviewRoute({ method: "POST", headers: { origin: "http://untrusted", host: "localhost" } }, b, body, 5232),
    /locally/,
  );
});
