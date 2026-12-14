import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
const dir = mkdtempSync(join(tmpdir(), "moody-shorts-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
const { addItem } = await import("./mcp.mjs");
const { comment, itemNotes } = await import("./review.mjs");
const S = await import("./shorts.mjs");
after(() => { D.db.close(); rmSync(dir, { force: true, recursive: true }); });

let files = 0;
const clip = (text = "v") => { const p = join(dir, `clip${++files}.mp4`); writeFileSync(p, text); return p; };
const submit = (path, o = {}) => S.submitShort(addItem({ path }).id, { agent: "Grok", ...o });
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
