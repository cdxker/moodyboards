// The first page after a restart is served from the database; the startup rescan waits for a quiet moment.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, openSync, ftruncateSync, closeSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import http from "node:http";
import net from "node:net";

const root = mkdtempSync(join(tmpdir(), "moody-startup-"));
after(() => rmSync(root, { recursive: true, force: true }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A music-lab folder with one still the scanner picks up (sparse, over its 40 KB floor).
function lab(name) {
  const dir = join(root, name, "lab", "project", "stills");
  mkdirSync(dir, { recursive: true });
  const fd = openSync(join(dir, "plate.png"), "w"); ftruncateSync(fd, 60_000); closeSync(fd);
  return join(root, name);
}
// A Poetry Studio database that is not a database, so every rescan throws.
function breakPoetry(dir) {
  const d1 = join(dir, "home", ".local/state/poetry-studio/v3/d1/miniflare-D1DatabaseObject");
  mkdirSync(d1, { recursive: true });
  writeFileSync(join(d1, "broken.sqlite"), "this is not a database ".repeat(200));
}
const request = (port, path, method = "GET") => new Promise((ok, bad) => {
  http.request({ host: "127.0.0.1", port, path, method, agent: false }, (res) => {
    let s = ""; res.on("data", (c) => (s += c)); res.on("end", () => ok({ at: Date.now(), status: res.statusCode, body: JSON.parse(s) }));
  }).on("error", bad).end();
});
const get = (port, path) => request(port, path);
// A port the OS says is free right now. Another process can still take it before the server binds it, so start()
// retries on a new port when that happens.
const freePort = () => new Promise((ok, bad) => {
  const srv = net.createServer().on("error", bad);
  srv.listen(0, "127.0.0.1", () => { const { port } = srv.address(); srv.close(() => ok(port)); });
});
// Start the server in its own HOME and data folder, with waiters for log lines and for the process to end.
// Resolves once it listens, or once it has stopped for any reason other than its port being taken.
async function start(dir, attempts = 5) {
  const home = join(dir, "home");
  mkdirSync(home, { recursive: true });
  for (let attempt = 1; ; attempt++) {
    const port = await freePort();
    const child = spawn(process.execPath, ["--no-warnings", "server.mjs"], {
      cwd: import.meta.dirname, stdio: ["ignore", "pipe", "pipe"],
      env: { PATH: process.env.PATH, HOME: home, MOODY_DATA: join(dir, "data"), MUSIC_LAB: join(dir, "lab"), PORT: String(port),
        MOODY_T3_DATA: join(home, "t3"), CODEX_HOME: join(home, "codex"), CLAUDE_CONFIG_DIR: join(home, "claude"), MOODY_WEB: join(dir, "web") },
    });
    after(() => child.kill("SIGKILL"));
    const s = { port, out: "", err: "" };
    const waiters = [];
    const check = () => { for (const w of waiters) if (s[w.stream].includes(w.text)) w.ok(Date.now()); };
    child.stdout.on("data", (d) => { s.out += d; check(); });
    child.stderr.on("data", (d) => { s.err += d; check(); });
    s.exited = new Promise((r) => child.on("close", (code) => r(code))); // after its output has been read
    s.line = (text, stream = "out") => new Promise((ok) => { if (s[stream].includes(text)) ok(Date.now()); else waiters.push({ text, stream, ok }); });
    s.stop = () => { child.kill("SIGKILL"); return s.exited; };
    const listening = await Promise.race([s.line("MoodyBoards on").then(() => true), s.exited.then(() => false)]);
    if (listening || !s.err.includes("EADDRINUSE")) return s;
    assert.ok(attempt < attempts, `port taken on ${attempts} tries: ${s.err}`);
  }
}

test("a first install is scanned before it answers, so the first page already has the library", { timeout: 30000 }, async () => {
  const s = await start(lab("fresh"));
  let scanned = 0;
  s.line("reindex:").then((t) => (scanned = t));
  const first = await get(s.port, "/api/items?limit=10"); // sent the moment it listens
  assert.ok(scanned && first.at >= scanned, "the scan finished before the first answer");
  assert.equal(first.body.total, 1);
  await s.stop();
});

test("a first install whose scan fails stops the server, as before", { timeout: 30000 }, async () => {
  const dir = lab("broken-first");
  breakPoetry(dir);
  const s = await start(dir);
  const code = await s.exited;
  assert.notEqual(code, 0);
  assert.match(s.err, /not a database/);
  assert.doesNotMatch(s.out, /reindex:/);
});

test("after a restart the page is served from the database and the rescan waits until requests stop", { timeout: 30000 }, async () => {
  const s = await start(join(root, "fresh")); // the library the first test scanned
  const listening = await s.line("MoodyBoards on");
  let scanned = 0;
  s.line("reindex:").then((t) => (scanned = t));
  // A page load: several requests in a row, each answered from what is already stored.
  let last;
  for (const path of ["/api/facets", "/api/boards", "/api/items?limit=10", "/api/journal"]) {
    last = await get(s.port, path);
    assert.equal(scanned, 0, `${path} was answered before the rescan`);
  }
  assert.deepEqual(last.body, []);
  last = await get(s.port, "/api/items?limit=10");
  assert.equal(last.body.total, 1);
  assert.ok(Date.now() - listening < 2500, "the page load finished well inside the quiet window");
  const at = await s.line("reindex:");
  assert.ok(at - last.at >= 2900, `rescan started ${at - last.at} ms after the last request`);
  await s.stop();
});

test("a failed startup rescan on a stored library is logged and the library is still served", { timeout: 30000 }, async () => {
  const dir = lab("populated");
  let s = await start(dir); // first install: scanned at once
  await s.line("reindex:");
  await s.stop();
  breakPoetry(dir);
  s = await start(dir);
  assert.equal((await get(s.port, "/api/items?limit=10")).body.total, 1);
  await s.line("startup rescan failed", "err");
  assert.match(s.err, /not a database/);
  const after = await get(s.port, "/api/items?limit=10"); // still up, same library
  assert.equal(after.status, 200);
  assert.equal(after.body.total, 1);
  await s.stop();
});

test("a rescan asked for right after a restart replaces the delayed startup rescan", { timeout: 30000 }, async () => {
  const s = await start(join(root, "fresh"));
  const r = await request(s.port, "/api/reindex", "POST");
  assert.equal(r.status, 200);
  assert.equal(r.body.found, 1);
  await sleep(4500); // past the 3 s quiet window
  assert.doesNotMatch(s.out, /reindex:/, "the startup rescan did not run again");
  await s.stop();
});
