import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { Readable } from "node:stream";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
const dir = mkdtempSync(join(tmpdir(), "moody-shorts-"));
process.env.MOODY_DATA = dir;
// Stands in for Whisper: prints whatever heard.json holds.
process.env.MOODY_TRANSCRIBE = join(dir, "whisper");
writeFileSync(join(dir, "whisper"), `#!/bin/sh\ncat "${dir}/heard.json"\n`);
chmodSync(join(dir, "whisper"), 0o755);
const D = await import("./db.mjs");
const { addItem } = await import("./mcp.mjs");
const { comment, itemNotes, moveComment, publish, voicePath } = await import("./review.mjs");
const S = await import("./shorts.mjs");
const { voiceRoute } = await import("./voice.mjs");
after(() => { D.db.close(); rmSync(dir, { force: true, recursive: true }); });

let files = 0;
const clip = (text = "v") => { const p = join(dir, `clip${++files}.mp4`); writeFileSync(p, text); return p; };
const submit = (path, o = {}) => S.submitShort(addItem({ path }).id, { agent: "Grok", description: "A test clip.", ...o });
const view = (o = {}) => ({ id: randomUUID(), n: 1, startedAt: Date.now(), duration: 10, watchMs: 3000, soundMs: 0, loops: 0, pauses: 0, seconds: [1000, 1000, 1000], exit: "next", exitAt: 3, ...o });
const feedback = async (short) => (await S.shortsFeedback({ short })).feedback[0];

test("scrolling on finishes a short and says where he left", async () => {
  const { short } = await submit(clip());
  assert.equal(S.queue().length, 1);
  S.recordView(short, view());
  assert.equal(S.queue().length, 0);
  const f = await feedback(short);
  assert.equal(f.left_at_second, 3);
  assert.equal(f.share_seen, 0.3);
  assert.equal(f.verdict, "Left at 0:03 of 0:10");
});
test("closing the page or scrolling back keeps it waiting, and a late update cannot undo a newer one", async () => {
  const { short } = await submit(clip()), v = view({ n: 2, exit: "left" });
  S.recordView(short, v);
  S.recordView(short, { ...v, n: 1, watchMs: 1, exit: "next" });
  S.recordView(short, view({ exit: "prev" }));
  assert.ok(S.queue().some((s) => s.id === short));
  S.recordView(short, { ...v, n: 3, exit: "next" });
  assert.ok(!S.queue().some((s) => s.id === short));
});
test("a like reaches the library, SLOP does not, and each comes back once per cursor", async () => {
  const a = await submit(clip()), b = await submit(clip());
  const { after } = await S.shortsFeedback({});
  S.react(a.short, 1, 2);
  S.react(b.short, -1, 1);
  const item = (s) => D.getItem(S.analytics().find((x) => x.id === s).item);
  assert.equal(item(a.short).flag, 1);
  assert.equal(item(b.short).flag, 0);
  const next = await S.shortsFeedback({ after });
  assert.deepEqual(next.feedback.map((f) => f.reaction), ["like", "slop"]);
  assert.equal((await S.shortsFeedback({ after: next.after })).feedback.length, 0);
  S.react(a.short, 0);
  assert.equal(item(a.short).flag, 0);
});
test("a new take replaces an unseen one, follows the chain, and the clip he saw stays frozen", async () => {
  const p = clip("one"), first = await submit(p);
  writeFileSync(p, "two");
  const second = await submit(p);
  assert.deepEqual([second.take, second.revises], [2, first.short]);
  const all = S.analytics(), old = all.find((x) => x.id === first.short);
  assert.equal(old.status, "replaced");
  assert.equal(readFileSync(D.getItem(old.media).path, "utf8"), "one");
  S.recordView(second.short, view({ loops: 2 }));
  const third = await submit(clip(), { revises: first.short });
  assert.deepEqual([third.take, third.revises], [3, second.short]);
  assert.equal((await feedback(second.short)).verdict, "Played it through 2 times");
});
test("a clip that will not play is not a rejection", async () => {
  const { short } = await submit(clip());
  S.recordView(short, view({ failed: true, watchMs: 0, seconds: [], duration: null }));
  assert.equal((await feedback(short)).verdict, "It would not play");
});
test("bad submissions, viewings and reactions from outside the page are refused", async () => {
  const { short } = await submit(clip());
  await assert.rejects(submit(clip(), { agent: "" }), /which agent/);
  await assert.rejects(submit(clip(), { description: " " }), /Describe it/);
  await assert.rejects(submit(clip(), { revises: 9999 }), /No such short/);
  assert.throws(() => S.recordView(short, view({ exit: "bored" })), /not a viewing/);
  await assert.rejects(S.shortsRoute({ method: "POST", headers: { host: "moody.localhost" } }, [String(short), "reaction"], {}, { reaction: 1 }), /locally/);
});
test("a comment reaches the agent with its second, before the short is finished, and stays with its take", async () => {
  const p = clip(), { short } = await submit(p), item = S.analytics().find((x) => x.id === short).item;
  const { after } = await S.shortsFeedback({});
  comment(null, { id: randomUUID().replaceAll("-", ""), ids: [item], text: "Hold this shot longer", at: 4.2 });
  S.commented([item]);
  const { feedback } = await S.shortsFeedback({ after });
  assert.deepEqual(feedback.map((f) => [f.short, f.status, f.comments]), [[short, "waiting", [{ text: "Hold this shot longer", at_second: 4.2 }]]]);
  assert.ok(itemNotes(item)[0].fetchedAt, "the page can say an agent has read it");
  await new Promise((r) => setTimeout(r, 5));
  const next = await submit(p);
  assert.equal(S.analytics().find((x) => x.id === next.short).comments.length, 0);
  assert.equal(S.analytics().find((x) => x.id === short).comments.length, 1);
});

test("a voice note is a comment, each sentence with the second it was said over, and a retry posts it once", async () => {
  const { short } = await submit(clip()), item = S.analytics().find((x) => x.id === short).item, id = randomUUID().replaceAll("-", "");
  const wav = join(dir, "said.wav");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=d=4", wav]);
  const post = async (fields = {}, headers = {}) => {
    const form = new FormData();
    for (const [k, v] of Object.entries({ id, item, at: "7", track: "[[0,7],[2,9],[3,0.5]]", sound: new Blob([readFileSync(wav)]), ...fields })) form.set(k, v);
    const r = new Request("http://moody.localhost", { method: "POST", body: form });
    return voiceRoute(Object.assign(Readable.from([Buffer.from(await r.arrayBuffer())]), { method: "POST",
      headers: { host: "moody.localhost", origin: "http://moody.localhost", "x-moody-review": "1", "content-type": r.headers.get("content-type"), ...headers } }));
  };
  writeFileSync(join(dir, "heard.json"), '[[0.2,"Hold this."],[3.1,"The start is slow."]]');
  await Promise.all([post(), post()]);
  await post();
  S.commented([item]);
  assert.equal(itemNotes(item).length, 1);
  const [c] = (await feedback(short)).comments;
  assert.equal(c.text, "Hold this. The start is slow.");
  assert.equal(c.at_second, 7);
  assert.deepEqual(c.said, [{ at_second: 7, text: "Hold this." }, { at_second: 0.5, text: "The start is slow." }]);
  assert.ok(existsSync(c.recording));

  const next = randomUUID().replaceAll("-", "");
  await assert.rejects(post({ id: next, sound: new Blob(["no"]) }), /would not open/);
  await assert.rejects(post({ id: next, sound: "no" }), /not a voice note/);
  await assert.rejects(post({ id: next }, { origin: "http://elsewhere" }), /locally/);
  // Refused once written down (a still has no playback position): no recording is left behind for it.
  writeFileSync(join(dir, "still.png"), "png");
  const still = addItem({ path: join(dir, "still.png") }).id;
  await assert.rejects(post({ id: next, item: still }), /playback position/);
  assert.ok(!existsSync(voicePath(next)));
  for (const result of ["null", '[[0,"  "]]', "broken", JSON.stringify([[0, "x".repeat(20001)]])]) {
    const id = randomUUID().replaceAll("-", "");
    writeFileSync(join(dir, "heard.json"), result);
    await post({ id });
    await post({ id }); // a lost response must not post a second copy
    const notes = itemNotes(item).filter(n => n.id === id);
    assert.equal(notes.length, 1);
    assert.match(notes[0].text, /Listen to the recording/);
    assert.equal(notes[0].voice.seconds, 4);
    assert.ok(existsSync(voicePath(id)));
  }
});

test("requeue brings back the latest take of everything he finished, keeps what he did, and can be undone", async () => {
  const p = clip(), old = await submit(p);
  S.recordView(old.short, view());
  const last = await submit(p), seen = await submit(clip());
  S.react(last.short, 1, 2);
  S.recordView(seen.short, view());
  const ids = S.requeue(), waiting = () => new Set(S.queue().map((s) => s.id));
  assert.ok(ids.includes(last.short) && ids.includes(seen.short) && !ids.includes(old.short));
  assert.ok(waiting().has(last.short) && waiting().has(seen.short));
  assert.equal(S.queue().find((s) => s.id === last.short).ext, ".mp4");
  const r = S.analytics().find((x) => x.id === seen.short);
  assert.deepEqual([r.again, r.verdict], [true, "Left at 0:03 of 0:10. Waiting again"]);
  assert.equal(S.analytics().find((x) => x.id === last.short).reaction, 1);
  S.requeue([seen.short]);
  assert.ok(!waiting().has(seen.short) && waiting().has(last.short));
  S.recordView(last.short, view());
  assert.ok(!waiting().has(last.short), "scrolling past it finishes it again");
  await assert.rejects(S.shortsRoute({ method: "POST", headers: { host: "moody.localhost" } }, ["requeue"], {}, {}), /locally/);
});
test("a new take of a requeued short he already finished keeps what he did", async () => {
  const first = await submit(clip());
  S.react(first.short, 1, 2);
  S.recordView(first.short, view());
  S.requeue();
  await submit(clip(), { revises: first.short });
  const f = await feedback(first.short);
  assert.deepEqual([f.status, f.verdict, f.reaction], ["reviewed", "Liked, left at 0:03 of 0:10", "like"]);
  assert.ok(!S.queue().some((s) => s.id === first.short), "only the new take waits");
});
test("moving a spoken comment moves each of its sentences, and the agent hears of it", async () => {
  const { short } = await submit(clip()), item = S.analytics().find((x) => x.id === short).item, id = randomUUID().replaceAll("-", "");
  comment(null, { id, ids: [item], at: 5, text: "One. Two." }, { seconds: 4, said: [{ at: 5, text: "One." }, { at: 1, text: "Two." }] });
  const { after } = await S.shortsFeedback({});
  S.commented(moveComment(id, 3));
  const [f] = (await S.shortsFeedback({ after })).feedback;
  assert.deepEqual([f.comments[0].at_second, f.comments[0].said.map((s) => s.at_second)], [3, [3, 0]]);
  assert.equal(itemNotes(item)[0].at, 3);
  assert.throws(() => moveComment(id, -1), /cannot move/);
  assert.throws(() => moveComment("nope", 1), /cannot move/);
});
test("a voice note on a board's draft belongs to the draft", async () => {
  const board = D.createBoard("Voice drafts").id, made = addItem({ path: clip() });
  const { version, item } = await publish(board, made.id);
  const wav = join(dir, "draft.wav"), id = randomUUID().replaceAll("-", "");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=d=1", wav]);
  writeFileSync(join(dir, "heard.json"), '[[0,"Slower."]]');
  const post = async (fields) => {
    const form = new FormData();
    for (const [k, v] of Object.entries({ id, item, board, version, at: "1", track: "[]", sound: new Blob([readFileSync(wav)]), ...fields })) form.set(k, v);
    const r = new Request("http://moody.localhost", { method: "POST", body: form });
    return voiceRoute(Object.assign(Readable.from([Buffer.from(await r.arrayBuffer())]), { method: "POST",
      headers: { host: "moody.localhost", origin: "http://moody.localhost", "x-moody-review": "1", "content-type": r.headers.get("content-type") } }));
  };
  await assert.rejects(post({ version: version + 1 }), /Unknown draft/);
  const { answer } = await post();
  assert.deepEqual(answer.notes.map((n) => [n.version, n.text, n.at]), [[version, "Slower.", 1]]);
  assert.equal(itemNotes(item).length, 0);
});
