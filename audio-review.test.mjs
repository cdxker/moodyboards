import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, chmodSync, rmSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID, createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const dir = mkdtempSync(join(tmpdir(), "moody-audio-review-"));
process.env.MOODY_DATA = dir;
process.env.MOODY_SIGNAL_BIN = "off"; // each test that wants Signal passes its own fake
const D = await import("./db.mjs");
const { publish, comment, commentCounts, watchBoard } = await import("./review.mjs");
const A = await import("./audio-review.mjs");
const { handleMcp } = await import("./mcp.mjs");
after(() => {
  D.db.close();
  rmSync(dir, { force: true, recursive: true });
});
const uid = () => randomUUID().replaceAll("-", "");
const hasFfmpeg = (() => { try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return true; } catch { return false; } })();

/** A mono 16-bit WAV of a 220 Hz tone whose amplitude follows level(t). */
function wav(path, seconds, level) {
  const rate = 8000, n = Math.round(rate * seconds), data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(32767 * level(i / rate) * Math.sin((2 * Math.PI * 220 * i) / rate)), i * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([h, data]));
  return path;
}
/** A board with two published audio takes: A at 0.5, and B at half the level but louder from 2 to 3 s. */
async function takes() {
  const board = D.createBoard(randomUUID());
  const a = wav(join(dir, uid() + " take one.wav"), 4, () => 0.5);
  const b = wav(join(dir, uid() + " take two.wav"), 4, (t) => (t >= 2 && t < 3 ? 0.5 : 0.25));
  const ia = D.upsertItem({ id: "a" + uid().slice(0, 8), kind: "audio", source: "manual", title: "Mix A", path: a });
  const ib = D.upsertItem({ id: "b" + uid().slice(0, 8), kind: "audio", source: "manual", title: "Mix B", path: b });
  const v1 = await publish(board.id, ia);
  const v2 = await publish(board.id, ib, "Final", "Quieter verse, louder bridge");
  return { board, v1, v2 };
}
const page = { method: "POST", headers: { host: "moody.localhost", origin: "http://moody.localhost", "x-moody-review": "1" } };

test("the analyser keeps peaks for the picture and gated loudness windows", () => {
  const a = A.analyser();
  const tone = new Float32Array(11025 * 2).map((_, i) => 0.5 * Math.sin((2 * Math.PI * 220 * i) / 11025));
  a.push(tone.subarray(0, 5000));
  a.push(tone.subarray(5000));
  a.push(new Float32Array(11025)); // a second of silence does not drag the loudness down
  const w = a.done(200);
  assert.equal(w.duration, 3);
  assert.equal(w.peaks.length, 150);
  assert.ok(w.peaks[0] > 0.45 && w.peaks[0] <= 0.5);
  assert.equal(w.peaks.at(-1), 0);
  assert.ok(Math.abs(w.loudness - 20 * Math.log10(0.5 / Math.SQRT2)) < 0.2, String(w.loudness));
  assert.equal(w.levels.length, 15);
});

test("the estimate matches levels and finds the stretch that changed, and a longer take's tail", () => {
  const flat = (db, n) => Array(n).fill(db);
  const wa = { duration: 4, window: 0.2, levels: flat(-9, 20), loudness: -9 };
  const levels = flat(-15, 20);
  for (let i = 10; i < 15; i++) levels[i] = -9;
  const wb = { duration: 4, window: 0.2, levels, loudness: -15 };
  const r = A.estimateCompare(wa, wb);
  assert.equal(r.gainDbB, 6);
  assert.deepEqual(r.changes, [{ start: 2, end: 3 }]);
  const longer = A.estimateCompare(wa, { ...wa, duration: 6, levels: flat(-9, 30) });
  assert.deepEqual(longer.changes, [{ start: 4, end: 6 }]);
  assert.deepEqual(A.estimateCompare(wa, wa).changes, []);
});

test("Signal's JSON is checked, extra fields are allowed, bad shapes are refused", () => {
  const ok = A.parseSignal(JSON.stringify({ version: 1, durationA: 3.5, durationB: 4, gainDbB: -1.234, changes: [{ start: 2, end: 2.5 }, { start: 0.5, end: 1 }, { start: 3, end: 2 }], extra: { lufs: -14 } }));
  assert.deepEqual(ok, { durationA: 3.5, durationB: 4, gainDbB: -1.23, changes: [{ start: 0.5, end: 1 }, { start: 2, end: 2.5 }] });
  for (const bad of ["nope", "{}", JSON.stringify({ version: 2, durationA: 1, durationB: 1, gainDbB: 0, changes: [] }), JSON.stringify({ version: 1, durationA: "1", durationB: 1, gainDbB: 0, changes: [] }), JSON.stringify({ version: 1, durationA: 1, durationB: 1, gainDbB: null, changes: [] })])
    assert.throws(() => A.parseSignal(bad));
});

test("signal compare runs without a shell: paths with spaces and $() arrive as plain arguments", async () => {
  const fake = join(dir, "fake-signal");
  const argsOut = join(dir, "argv.json");
  writeFileSync(fake, `#!/usr/bin/env node
require("fs").writeFileSync(${JSON.stringify(argsOut)}, JSON.stringify(process.argv.slice(2)));
const [, , , a] = process.argv.slice(2);
if (a.includes("broken")) { process.stderr.write("not audio\\n"); process.exit(3); }
process.stdout.write(JSON.stringify({ version: 1, durationA: 4, durationB: 4, gainDbB: 6, changes: [{ start: 2, end: 3 }], note: "extra" }));
`);
  chmodSync(fake, 0o755);
  const evil = join(dir, "a $(touch " + join(dir, "pwned") + "); b.wav");
  const r = await A.runSignal(fake, evil, "/x/y z.wav");
  assert.deepEqual(JSON.parse(readFileSync(argsOut, "utf8")), ["compare", "--json", "--", evil, "/x/y z.wav"]);
  assert.equal(existsSync(join(dir, "pwned")), false);
  assert.equal(r.gainDbB, 6);
  await assert.rejects(A.runSignal(fake, "/broken.wav", "/b.wav"), /not audio/);
  await assert.rejects(A.runSignal(fake, "relative.wav", "/b.wav"), /absolute/);
  await assert.rejects(A.runSignal(join(dir, "no-such-signal"), "/a.wav", "/b.wav"), (e) => e.missing === true);
  assert.equal(A.signalCommand({ MOODY_SIGNAL_BIN: fake }), fake);
  assert.equal(A.signalCommand({ MOODY_SIGNAL_BIN: "off", PATH: dir }), null);
  assert.equal(A.signalCommand({ MOODY_SIGNAL_BIN: "fake-signal" }), null); // a bare name is not trusted
  assert.equal(A.signalCommand({ PATH: "/nonexistent" }), null);
});

test("waveforms come from ffmpeg and are kept; comparisons use Signal when it works and the estimate otherwise", { skip: !hasFfmpeg && "ffmpeg is not installed" }, async () => {
  const { board, v1, v2 } = await takes();
  const wave = await A.waveform(v1.item);
  assert.ok(Math.abs(wave.duration - 4) < 0.05);
  assert.ok(wave.peaks.length > 100 && wave.peaks.every((p) => p >= 0 && p <= 1));
  assert.deepEqual(await A.waveform(v1.item), wave); // from SQLite the second time

  const est = await A.compare(v1.item, v2.item, { env: { MOODY_SIGNAL_BIN: "off" } });
  assert.equal(est.source, "estimate");
  assert.equal(est.signal.available, false);
  // B is 6 dB down for three seconds of four: its mean power is 0.4375 of A's, 3.59 dB.
  assert.ok(Math.abs(est.gainDbB - 3.59) < 0.3, String(est.gainDbB));
  assert.ok(est.changes.some((c) => c.start <= 2.2 && c.end >= 2.8), JSON.stringify(est.changes));

  const fake = join(dir, "signal-ok");
  writeFileSync(fake, `#!/bin/sh\nprintf '%s' '{"version":1,"durationA":4,"durationB":4,"gainDbB":5.5,"changes":[{"start":2,"end":3}],"lufsA":-14}'\n`);
  chmodSync(fake, 0o755);
  const sig = await A.compare(v1.item, v2.item, { env: { MOODY_SIGNAL_BIN: fake } });
  assert.equal(sig.source, "signal");
  assert.deepEqual([sig.gainDbB, sig.changes], [5.5, [{ start: 2, end: 3 }]]);

  const broken = join(dir, "signal-broken");
  writeFileSync(broken, "#!/bin/sh\necho 'invalid media' >&2\nexit 2\n");
  chmodSync(broken, 0o755);
  const fell = await A.compare(v1.item, v2.item, { env: { MOODY_SIGNAL_BIN: broken } });
  assert.equal(fell.source, "estimate");
  assert.match(fell.signal.error, /invalid media/);

  const loose = D.upsertItem({ id: "loose-audio", kind: "audio", source: "manual", title: "Loose", path: D.getItem(v1.item).path });
  await assert.rejects(A.compare(loose, v2.item), /published versions/);
  await assert.rejects(A.waveform("no-such-item"), /audio or video/);
  assert.ok(board);
});

test("agent notes are attributed to the agent and kept apart from Denzell's comments", async () => {
  const { board, v1, v2 } = await takes();
  D.addToBoard(board.id, [v1.item]);
  const note = A.postAgentNote(board.id, { at: 2.1, end: 2.9, text: "Bridge jumps 6 dB", agent: "Claude", thread: "t3://thread" });
  assert.equal(note.version, v2.version); // the latest by default
  assert.equal(note.author, "agent");
  const id = uid();
  const fixed = A.postAgentNote(board.id, { id, version: v1.version, at: 0, text: "Intro is quiet", agent: "Codex" });
  assert.deepEqual(A.postAgentNote(board.id, { id, version: v1.version, at: 0, text: "Intro is quiet", agent: "Codex" }), fixed);
  assert.throws(() => A.postAgentNote(board.id, { text: "x", agent: "" }), /which agent/);
  assert.throws(() => A.postAgentNote(board.id, { text: "x", agent: "C", at: 3, end: 2 }), /end must/);
  assert.throws(() => A.postAgentNote(board.id, { text: "x", agent: "C", version: 999 }), /Unknown version/);
  assert.throws(() => A.postAgentNote(D.createBoard(randomUUID()).id, { text: "x", agent: "C" }), /no published/);
  // Not his: no watch_board feed, no counts, not among the board's human notes.
  assert.deepEqual((await watchBoard(board.id)).comments, []);
  assert.equal(commentCounts()[v1.item], undefined);
  const full = A.fullReview(board.id);
  assert.equal(full.notes.length, 0);
  assert.deepEqual(full.agentNotes.map((n) => n.agent), ["Codex", "Claude"]);
});

test("which later version addresses each critique: Denzell decides, agents only claim", async () => {
  const { board, v1, v2 } = await takes();
  const critique = uid();
  comment(board.id, { id: critique, version: v1.version, at: 2.5, text: "The bridge is too loud" });
  const later = await publish(board.id, D.getItem(v2.item).id, "Draft", "Third pass");
  assert.throws(() => A.address(board.id, critique, v1.version), /after the one/);
  assert.throws(() => A.address(board.id, uid(), v2.version), /not on a draft/);
  assert.equal(A.address(board.id, critique, v2.version, { by: "agent", agent: "Claude" }).by, "agent");
  assert.throws(() => A.address(board.id, critique, null, { by: "agent", agent: "Codex" }), /Only the agent/);
  // Through the page: local only, and it overrides the claim.
  await assert.rejects(A.boardReviewRoute({ ...page, headers: { ...page.headers, origin: "http://evil.example" } }, board, { action: "address", note: critique, version: later.version }), /locally/);
  const r = await A.boardReviewRoute(page, board, { action: "address", note: critique, version: later.version });
  assert.deepEqual([r.links[critique].version, r.links[critique].by], [later.version, "human"]);
  assert.throws(() => A.address(board.id, critique, v2.version, { by: "agent", agent: "Claude" }), /already decided/);
  const state = A.reviewState(board.id);
  assert.equal(state.critiques[0].addressedBy.version, later.version);
  assert.equal((await A.boardReviewRoute(page, board, { action: "address", note: critique, version: null })).links[critique], undefined);
  // An agent note can be a critique too.
  const n = A.postAgentNote(board.id, { version: v1.version, at: 1, text: "Hiss", agent: "Claude" });
  assert.equal(A.address(board.id, n.id, v2.version, { by: "agent", agent: "Claude" }).version, v2.version);
});

test("approval: only the page approves one exact master, with its sha256; a new approval replaces it", async () => {
  const { board, v1, v2 } = await takes();
  await assert.rejects(A.boardReviewRoute({ ...page, headers: { ...page.headers, "x-moody-review": "" } }, board, { action: "approve", version: v2.version }), /locally/);
  await assert.rejects(A.boardReviewRoute(page, board, { action: "approve", version: 12345 }), /published version/);
  const r = await A.boardReviewRoute(page, board, { action: "approve", version: v2.version, note: "Ship it" });
  const path = D.getItem(v2.item).path;
  assert.equal(r.approval.version, v2.version);
  assert.equal(r.approval.sha256, createHash("sha256").update(readFileSync(path)).digest("hex"));
  assert.equal(r.approval.by, "human");
  assert.equal(r.approval.intact, true);
  const again = await A.boardReviewRoute(page, board, { action: "approve", version: v1.version });
  assert.equal(again.approval.version, v1.version);
  assert.equal(D.db.prepare("SELECT count(*) n FROM approvals WHERE board=? AND revoked_at IS NULL").get(board.id).n, 1);
  appendFileSync(D.getItem(v1.item).path, "x"); // the approved file changed on disk
  assert.equal(A.approval(board.id).intact, false);
  assert.equal((await A.boardReviewRoute(page, board, { action: "revoke", version: v1.version })).approval, null);
  await assert.rejects(A.boardReviewRoute(page, board, { action: "revoke", version: v1.version }), /not the approved/);
  // Existing review actions still pass through.
  await assert.rejects(A.boardReviewRoute(page, board, { action: "send" }), /Unknown review action/);
  assert.ok(Array.isArray((await A.boardReviewRoute({ method: "GET", headers: {} }, board, {})).versions));
});

/** One MCP call, as an agent makes it. */
async function mcp(name, args) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: name === "tools/list" ? name : "tools/call", params: { name, arguments: args } });
  const req = { method: "POST", async *[Symbol.asyncIterator]() { yield body; } };
  let out = "";
  await handleMcp(req, { writeHead() {}, end(s) { out = s; } }, { port: 0 });
  const { result } = JSON.parse(out);
  if (name === "tools/list") return result;
  if (result.isError) throw new Error(result.content[0].text);
  return JSON.parse(result.content[0].text);
}

test("over MCP agents read the review, post notes, claim what a version addresses, and cannot approve", async () => {
  const { board, v1, v2 } = await takes();
  const names = (await mcp("tools/list")).tools.map((t) => t.name);
  for (const t of ["get_review", "post_review_comment", "mark_addressed", "compare_versions"]) assert.ok(names.includes(t), t);
  assert.ok(!names.some((n) => /approv/.test(n)));
  const critique = uid();
  comment(board.id, { id: critique, version: v1.version, at: 1.5, text: "Kick is buried" });
  const seen = await watchBoard(board.id);
  assert.equal(seen.comments[0].id, critique); // agents get the id they claim against
  const note = await mcp("post_review_comment", { board: board.name, at: 2, end: 3, text: "Louder bridge here", agent: "Claude" });
  assert.equal(note.author, "agent");
  const claimed = await mcp("mark_addressed", { board: board.id, comment: critique, version: v2.version, agent: "Claude" });
  assert.equal(claimed.addressedBy.by, "agent");
  const path = join(dir, uid() + ".wav");
  wav(path, 1, () => 0.3);
  const item = D.upsertItem({ id: "mcp-take", kind: "audio", source: "manual", title: "Take 3", path });
  await assert.rejects(mcp("publish_result", { board: board.id, id: item, changes: "x", addresses: ["f".repeat(32)], agent: "Claude" }), /Not a critique/);
  const pub = await mcp("publish_result", { board: board.id, id: item, changes: "Kick up 2 dB", addresses: [critique], agent: "Claude" });
  assert.deepEqual(pub.addressed, [critique]);
  const state = await mcp("get_review", { board: board.id });
  assert.equal(state.critiques[0].addressedBy.version, pub.version);
  assert.equal(state.agentNotes[0].text, "Louder bridge here");
  assert.equal(state.approval, null);
  assert.equal(state.versions.length, 3);
  if (hasFfmpeg) assert.equal((await mcp("compare_versions", { board: board.id, a: v1.version, b: v2.version })).source, "estimate");
});
