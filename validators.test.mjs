// A revisit after the hour's cache asks whether a file changed and gets a 304 with no body when it did not.
// A player resuming a range of a file that was rendered over in place gets the whole new file, never a mix.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
const dir = mkdtempSync(join(tmpdir(), "moody-validators-")), web = join(dir, "web");
const past = Math.floor(Date.now() / 1000) - 60; // whole seconds, so utimes puts back exactly the same mtime
const write = (name, data, when = past) => { writeFileSync(join(web, name), data); utimesSync(join(web, name), when, when); };
/** A file gets validators once it has not changed for a second. */
const settle = () => new Promise((ok) => setTimeout(ok, 1100));
let server, port;
const freePort = () => new Promise((ok, bad) => {
  const probe = createServer().once("error", bad).listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => ok(port)); });
});
before(async () => {
  mkdirSync(join(web, "assets"), { recursive: true });
  write("clip.mp4", Buffer.alloc(100, 7));
  write("assets/main-abc.js", "export {};\n");
  write("take.mp4", Buffer.alloc(100, 1));
  write("resume.mp4", Buffer.alloc(100, 1));
  // A port the system just handed out, and another one if something takes it before the server binds it.
  for (let attempt = 1; ; attempt++) {
    port = await freePort();
    server = spawn(process.execPath, [join(import.meta.dirname, "server.mjs")],
      { env: { ...process.env, MOODY_DATA: join(dir, "data"), MOODY_WEB: web, MOODY_SKIP_INDEX: "1", PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    server.stderr.on("data", (d) => { log += d; process.stderr.write(d); });
    const up = await new Promise((ok, bad) => {
      server.stdout.on("data", (d) => String(d).includes("MoodyBoards on") && ok(true));
      server.once("close", (code) => (log.includes("EADDRINUSE") ? ok(false) : bad(new Error("server exited " + code))));
      setTimeout(() => bad(new Error("server did not start")), 10000).unref();
    });
    if (up) break;
    if (attempt === 5) throw new Error("no free port after 5 tries");
  }
  await settle();
});
after(() => { server.kill(); rmSync(dir, { force: true, recursive: true }); });

const get = async (file, headers = {}, method = "GET") => {
  const res = await fetch(`http://127.0.0.1:${port}/${file}`, { method, headers, signal: AbortSignal.timeout(3000) });
  const body = Buffer.from(await res.arrayBuffer());
  return { status: res.status, etag: res.headers.get("etag"), modified: res.headers.get("last-modified"),
    cache: res.headers.get("cache-control"), range: res.headers.get("content-range"), bytes: body.length, first: body[0] };
};

test("a file says which version it is", async () => {
  const r = await get("clip.mp4");
  assert.deepEqual([r.status, r.bytes], [200, 100]);
  assert.match(r.etag, /^"[0-9a-z]+-[0-9a-z]+-[0-9a-z]+-[0-9a-z]+"$/);
  assert.ok(Date.parse(r.modified) >= past * 1000 && Date.parse(r.modified) <= Date.now() - 1000);
});

test("asking again with its ETag gets a 304 with no body, and the same caching", async () => {
  const first = await get("clip.mp4");
  assert.deepEqual(await get("clip.mp4", { "if-none-match": first.etag }), { ...first, status: 304, bytes: 0, first: undefined });
  assert.equal((await get("clip.mp4", { "if-none-match": `W/${first.etag}` })).status, 304); // Cloudflare may weaken it
  assert.equal((await get("clip.mp4", { "if-none-match": `"other", ${first.etag}` })).status, 304);
  assert.equal((await get("clip.mp4", { "if-none-match": first.etag }, "HEAD")).status, 304);
  const js = await get("assets/main-abc.js");
  assert.equal((await get("assets/main-abc.js", { "if-none-match": js.etag })).cache, "public, max-age=31536000, immutable");
});

test("If-Modified-Since works without an ETag, and If-None-Match wins when both are sent", async () => {
  const { modified } = await get("clip.mp4");
  assert.equal((await get("clip.mp4", { "if-modified-since": modified })).status, 304);
  assert.equal((await get("clip.mp4", { "if-modified-since": new Date(Date.parse(modified) - 60000).toUTCString() })).status, 200);
  assert.equal((await get("clip.mp4", { "if-modified-since": "not a date" })).status, 200);
  assert.equal((await get("clip.mp4", { "if-modified-since": modified, "if-none-match": '"other"' })).status, 200);
});

test("a file changed in the last second has no validators to match", async () => {
  write("rendering.mp4", Buffer.alloc(10, 1), Date.now() / 1000);
  const r = await get("rendering.mp4", { "if-none-match": "*", "if-modified-since": new Date(Date.now() + 5000).toUTCString() });
  assert.deepEqual([r.status, r.etag, r.modified, r.cache], [200, null, null, "no-cache"]);
});

test("an edit in place that keeps the size and puts the mtime back is never a 304 or a stitched range", async () => {
  const path = join(web, "take.mp4"), old = await get("take.mp4"), before = statSync(path, { bigint: true });
  write("take.mp4", Buffer.alloc(100, 2)); // same file, same size, mtime restored to the same whole second
  const now = statSync(path, { bigint: true });
  assert.deepEqual([now.ino, now.size, now.mtimeNs], [before.ino, before.size, before.mtimeNs]); // the fixture holds
  const asks = { etag: { "if-none-match": old.etag }, date: { "if-modified-since": old.modified },
    rangeByTag: { range: "bytes=50-", "if-range": old.etag }, rangeByDate: { range: "bytes=50-", "if-range": old.modified } };
  for (const wait of [false, true]) {
    if (wait) await settle();
    for (const [ask, headers] of Object.entries(asks)) {
      const r = await get("take.mp4", headers);
      assert.deepEqual([ask, wait, r.status, r.bytes, r.first, r.range], [ask, wait, 200, 100, 2, null]);
    }
  }
  assert.notEqual((await get("take.mp4")).etag, old.etag);
});

test("a file moved in at the same size and time is a new version", async () => {
  const same = await get("take.mp4");
  write("next.mp4", Buffer.alloc(100, 3));
  renameSync(join(web, "next.mp4"), join(web, "take.mp4"));
  await settle();
  const r = await get("take.mp4", { "if-none-match": same.etag });
  assert.deepEqual([r.status, r.first], [200, 3]);
});

test("ranges are cached like the whole file, and If-Range resumes only the same ETag", async () => {
  const first = await get("resume.mp4");
  const part = await get("resume.mp4", { range: "bytes=50-", "if-range": first.etag });
  assert.deepEqual([part.status, part.bytes, part.range, part.cache, part.etag], [206, 50, "bytes 50-99/100", "no-cache", first.etag]);
  const byDate = await get("resume.mp4", { range: "bytes=50-", "if-range": first.modified }); // a date can't prove it
  assert.deepEqual([byDate.status, byDate.bytes, byDate.range], [200, 100, null]);
  write("resume.mp4", Buffer.alloc(150, 2), past + 5);
  const stale = await get("resume.mp4", { range: "bytes=50-", "if-range": first.etag });
  assert.deepEqual([stale.status, stale.bytes, stale.range], [200, 150, null]);
});

test("a range past the end is never cached", async () => {
  const r = await get("clip.mp4", { range: "bytes=200-" });
  assert.deepEqual([r.status, r.cache], [416, "no-store"]);
});
