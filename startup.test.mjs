// The first page after a restart is served from the database; the startup rescan waits for a quiet moment.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, openSync, ftruncateSync, closeSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import http from "node:http";

const root = mkdtempSync(join(tmpdir(), "moody-startup-"));
after(() => rmSync(root, { recursive: true, force: true }));

// A music-lab folder with one still the scanner picks up (sparse, over its 40 KB floor).
function lab(name) {
  const dir = join(root, name, "lab", "project", "stills");
  mkdirSync(dir, { recursive: true });
  const fd = openSync(join(dir, "plate.png"), "w"); ftruncateSync(fd, 60_000); closeSync(fd);
  return join(root, name);
}
const get = (port, path) => new Promise((ok, bad) => {
  http.get({ host: "127.0.0.1", port, path, agent: false }, (res) => {
    let s = ""; res.on("data", (c) => (s += c)); res.on("end", () => ok({ at: Date.now(), body: JSON.parse(s) }));
  }).on("error", bad);
});
// Start the server in its own HOME and data folder. Resolves with the port and a waiter for a log line.
function start(dir) {
  const port = 47000 + Math.floor(Math.random() * 2000), home = join(dir, "home");
  mkdirSync(home, { recursive: true });
  const child = spawn(process.execPath, ["--no-warnings", "server.mjs"], {
    cwd: import.meta.dirname, stdio: ["ignore", "pipe", "pipe"],
    env: { PATH: process.env.PATH, HOME: home, MOODY_DATA: join(dir, "data"), MUSIC_LAB: join(dir, "lab"), PORT: String(port),
      MOODY_T3_DATA: join(home, "t3"), CODEX_HOME: join(home, "codex"), CLAUDE_CONFIG_DIR: join(home, "claude"), MOODY_WEB: join(dir, "web") },
  });
  let log = "";
  const waiters = [];
  child.stdout.on("data", (d) => { log += d; for (const w of waiters) if (log.includes(w.text)) w.ok(Date.now()); });
  const line = (text) => new Promise((ok) => { if (log.includes(text)) ok(Date.now()); else waiters.push({ text, ok }); });
  after(() => child.kill("SIGKILL"));
  return { port, line, stop: () => { child.kill("SIGKILL"); return new Promise((r) => child.on("exit", r)); } };
}

test("a first install is scanned before it answers, so the first page already has the library", { timeout: 30000 }, async () => {
  const dir = lab("fresh");
  const s = start(dir);
  await s.line("MoodyBoards on");
  let scanned = 0;
  s.line("reindex:").then((t) => (scanned = t));
  const first = await get(s.port, "/api/items?limit=10"); // sent the moment it listens
  assert.ok(scanned && first.at >= scanned, "the scan finished before the first answer");
  assert.equal(first.body.total, 1);
  await s.stop();
});

test("after a restart the page is served from the database and the rescan waits until requests stop", { timeout: 30000 }, async () => {
  const dir = join(root, "fresh"); // the library the first test scanned
  const s = start(dir);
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
