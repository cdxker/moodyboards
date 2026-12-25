// Players ask for media in byte ranges. A file rendered over in place can be shorter than the player last saw, or
// empty mid-render, so a range past its end must get an answer (clamped, or 416), never a response that hangs.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const dir = mkdtempSync(join(tmpdir(), "moody-range-")), web = join(dir, "web");
const port = 20000 + Math.floor(Math.random() * 20000);
let server;
before(async () => {
  mkdirSync(web);
  writeFileSync(join(web, "clip.mp4"), Buffer.alloc(100, 7));
  writeFileSync(join(web, "empty.mp4"), "");
  server = spawn(process.execPath, [join(import.meta.dirname, "server.mjs")],
    { env: { ...process.env, MOODY_DATA: join(dir, "data"), MOODY_WEB: web, MOODY_SKIP_INDEX: "1", PORT: String(port) }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((ok) => server.stdout.on("data", (d) => String(d).includes("MoodyBoards on") && ok()));
});
after(() => { server.kill(); rmSync(dir, { force: true, recursive: true }); });

const get = async (file, range) => {
  const res = await fetch(`http://127.0.0.1:${port}/${file}`, { headers: { range }, signal: AbortSignal.timeout(3000) });
  return { status: res.status, range: res.headers.get("content-range"), bytes: (await res.arrayBuffer()).byteLength };
};

test("ranges inside the file are served as before", async () => {
  assert.deepEqual(await get("clip.mp4", "bytes=0-1"), { status: 206, range: "bytes 0-1/100", bytes: 2 });
  assert.deepEqual(await get("clip.mp4", "bytes=0-"), { status: 206, range: "bytes 0-99/100", bytes: 100 });
  assert.deepEqual(await get("clip.mp4", "bytes=-10"), { status: 206, range: "bytes 90-99/100", bytes: 10 });
});

test("an end past the file is clamped to its last byte", async () => {
  assert.deepEqual(await get("clip.mp4", "bytes=50-999"), { status: 206, range: "bytes 50-99/100", bytes: 50 });
});

test("a suffix longer than the file gets the whole file", async () => {
  assert.deepEqual(await get("clip.mp4", "bytes=-500"), { status: 206, range: "bytes 0-99/100", bytes: 100 });
});

test("a range that starts past the end gets 416", async () => {
  assert.deepEqual(await get("clip.mp4", "bytes=200-"), { status: 416, range: "bytes */100", bytes: 0 });
});

test("an empty file, mid-render, gets 416 for the player's first range", async () => {
  assert.deepEqual(await get("empty.mp4", "bytes=0-"), { status: 416, range: "bytes */0", bytes: 0 });
});
