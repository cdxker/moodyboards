// A revisit after the hour's cache asks whether a file changed and gets a 304 with no body when it did not.
// A player resuming a range of a file that was rendered over in place gets the whole new file, never a mix.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const dir = mkdtempSync(join(tmpdir(), "moody-validators-")), web = join(dir, "web");
const port = 20000 + Math.floor(Math.random() * 20000);
const past = new Date(Date.now() - 60000);
/** A file last changed a minute ago, as most media is. */
const write = (name, data, when = past) => { writeFileSync(join(web, name), data); utimesSync(join(web, name), when, when); };
let server;
before(async () => {
  mkdirSync(join(web, "assets"), { recursive: true });
  write("clip.mp4", Buffer.alloc(100, 7));
  write("assets/main-abc.js", "export {};\n");
  server = spawn(process.execPath, [join(import.meta.dirname, "server.mjs")],
    { env: { ...process.env, MOODY_DATA: join(dir, "data"), MOODY_WEB: web, MOODY_SKIP_INDEX: "1", PORT: String(port) }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((ok, bad) => {
    server.stdout.on("data", (d) => String(d).includes("MoodyBoards on") && ok());
    server.on("exit", (code) => bad(new Error("server exited " + code)));
    setTimeout(() => bad(new Error("server did not start")), 10000).unref();
  });
});
after(() => { server.kill(); rmSync(dir, { force: true, recursive: true }); });

const get = async (file, headers = {}, method = "GET") => {
  const res = await fetch(`http://127.0.0.1:${port}/${file}`, { method, headers, signal: AbortSignal.timeout(3000) });
  return { status: res.status, etag: res.headers.get("etag"), modified: res.headers.get("last-modified"),
    cache: res.headers.get("cache-control"), range: res.headers.get("content-range"), bytes: (await res.arrayBuffer()).byteLength };
};

test("a file says which version it is", async () => {
  const r = await get("clip.mp4");
  assert.deepEqual([r.status, r.bytes, r.modified], [200, 100, past.toUTCString()]);
  assert.match(r.etag, /^"[0-9a-z]+-[0-9a-z]+-[0-9a-z]+"$/);
});

test("asking again with its ETag gets a 304 with no body, and the same caching", async () => {
  const first = await get("clip.mp4");
  assert.deepEqual(await get("clip.mp4", { "if-none-match": first.etag }), { ...first, status: 304, bytes: 0 });
  assert.equal((await get("clip.mp4", { "if-none-match": `W/${first.etag}` })).status, 304); // Cloudflare may weaken it
  assert.equal((await get("clip.mp4", { "if-none-match": `"other", ${first.etag}` })).status, 304);
  assert.equal((await get("clip.mp4", { "if-none-match": first.etag }, "HEAD")).status, 304);
  const js = await get("assets/main-abc.js");
  assert.equal((await get("assets/main-abc.js", { "if-none-match": js.etag })).cache, "public, max-age=31536000, immutable");
});

test("If-Modified-Since works without an ETag, and If-None-Match wins when both are sent", async () => {
  const { modified } = await get("clip.mp4");
  assert.equal((await get("clip.mp4", { "if-modified-since": modified })).status, 304);
  assert.equal((await get("clip.mp4", { "if-modified-since": new Date(past - 60000).toUTCString() })).status, 200);
  assert.equal((await get("clip.mp4", { "if-modified-since": "not a date" })).status, 200);
  assert.equal((await get("clip.mp4", { "if-modified-since": modified, "if-none-match": '"other"' })).status, 200);
});

test("a file still being written has no date to revalidate against", async () => {
  write("rendering.mp4", Buffer.alloc(10, 1), new Date());
  const r = await get("rendering.mp4");
  assert.equal(r.modified, null);
  assert.equal((await get("rendering.mp4", { "if-modified-since": new Date(Date.now() + 5000).toUTCString() })).status, 200);
  assert.equal((await get("rendering.mp4", { "if-none-match": r.etag })).status, 304);
});

test("a file rendered over in place is sent whole to an old ETag, even at the same size and time", async () => {
  write("take.mp4", Buffer.alloc(100, 1));
  const old = await get("take.mp4");
  write("take.mp4", Buffer.alloc(120, 2));
  const grown = await get("take.mp4", { "if-none-match": old.etag });
  assert.deepEqual([grown.status, grown.bytes], [200, 120]);
  write("take.mp4", Buffer.alloc(120, 3), new Date(past - 5000));
  assert.equal((await get("take.mp4", { "if-none-match": grown.etag })).status, 200); // same size, older time
  write("next.mp4", Buffer.alloc(120, 4), new Date(past - 5000)); // same size and time, written beside it and moved in
  const same = await get("take.mp4");
  renameSync(join(web, "next.mp4"), join(web, "take.mp4"));
  assert.equal((await get("take.mp4", { "if-none-match": same.etag })).status, 200);
});

test("ranges are cached like the whole file, and If-Range resumes only the same version", async () => {
  write("resume.mp4", Buffer.alloc(100, 1));
  const first = await get("resume.mp4");
  const part = await get("resume.mp4", { range: "bytes=50-", "if-range": first.etag });
  assert.deepEqual([part.status, part.bytes, part.range, part.cache, part.etag], [206, 50, "bytes 50-99/100", "no-cache", first.etag]);
  assert.equal((await get("resume.mp4", { range: "bytes=50-", "if-range": first.modified })).status, 206);
  write("resume.mp4", Buffer.alloc(150, 2), new Date(+past + 5000)); // rendered again a few seconds later
  const stale = await get("resume.mp4", { range: "bytes=50-", "if-range": first.etag });
  assert.deepEqual([stale.status, stale.bytes, stale.range], [200, 150, null]);
  assert.equal((await get("resume.mp4", { range: "bytes=50-", "if-range": first.modified })).status, 200);
});

test("a range past the end is never cached", async () => {
  const r = await get("clip.mp4", { range: "bytes=200-" });
  assert.deepEqual([r.status, r.cache], [416, "no-store"]);
});
