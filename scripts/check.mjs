#!/usr/bin/env node
// Runs every MoodyBoards check at once: the Node tests, the web type check and the production build.
// They don't wait on each other because none reads what another writes: tsc -b only writes its
// tsbuildinfo, vite build only web/dist, and the tests their own temp dirs. (A test that starts
// server.mjs must pass its own MOODY_WEB, because web/dist is being rebuilt.) Every check gets a
// throwaway HOME, MOODY_DATA and MUSIC_LAB, so nothing reads or writes the real library.
//
//   node scripts/check.mjs        (needs web/node_modules: run `npm ci` in web/ first)
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(root, "web");
const bin = (name) => join(web, "node_modules/.bin", name);
if (!existsSync(bin("tsc")) || !existsSync(bin("vite"))) {
  console.error("web/node_modules is missing: run `npm ci` in web/ first.");
  process.exit(2);
}

// Every test file in the checkout, tracked or new, so a new folder of tests is never skipped.
// -z prints paths as they are: without it git quotes names like café.test.mjs and they'd be lost.
let tests = [];
try {
  const listed = execFileSync("git", ["ls-files", "-z", "-co", "--exclude-standard", "--", "*.test.mjs"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, LC_ALL: "C" } });
  tests = listed.split("\0").filter((f) => f && existsSync(join(root, f)));
} catch (e) {
  // Not a git checkout, or no git at all: `node --test` with no files finds **/*.test.mjs itself.
  // Any other git failure stops here rather than quietly testing a different set of files.
  if (e.code !== "ENOENT" && !/not a git repository/.test(String(e.stderr))) {
    process.stderr.write(e.stderr || `${e.message}\n`);
    process.exit(2);
  }
}

const sandbox = mkdtempSync(join(tmpdir(), "moody-check-"));
const env = { ...process.env, MOODY_SIGNAL_BIN: "off" };
for (const [key, dir] of [["HOME", "home"], ["MOODY_DATA", "data"], ["MUSIC_LAB", "music-lab"], ["CODEX_HOME", "codex"], ["MOODY_T3_DATA", "t3"]]) {
  env[key] = join(sandbox, dir);
  mkdirSync(env[key]);
}

const checks = [
  { name: "Node tests", cmd: process.execPath, args: ["--test", ...tests], cwd: root },
  { name: "Type check", cmd: bin("tsc"), args: ["-b"], cwd: web },
  { name: "Production build", cmd: bin("vite"), args: ["build", "--logLevel", "warn"], cwd: web },
];

const started = Date.now();
const children = new Set();
const run = (check) =>
  new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(check.cmd, check.args, { cwd: check.cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    children.add(child);
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    const done = (code, error) => {
      children.delete(child);
      resolve({ ...check, code: error ? 1 : code ?? 1, output: error ? `${output}${error.message}\n` : output, seconds: (Date.now() - t0) / 1000 });
    };
    child.on("error", (e) => done(1, e));
    child.on("close", (code) => done(code));
  });

const stop = () => {
  for (const child of children) child.kill("SIGTERM");
  rmSync(sandbox, { recursive: true, force: true });
  process.exit(130);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

let results;
try {
  results = await Promise.all(checks.map(run));
} finally {
  rmSync(sandbox, { recursive: true, force: true });
}

// A failed check prints its whole log. In GitHub Actions every log is printed in a folded group.
const actions = process.env.GITHUB_ACTIONS === "true";
for (const r of results) {
  const line = `${r.code === 0 ? "ok  " : "FAIL"} ${r.name} (${r.seconds.toFixed(1)}s)`;
  if (actions) console.log(`::group::${line}\n${r.output}::endgroup::`);
  else if (r.code !== 0) console.log(`\n── ${r.name} ──\n${r.output}`);
  if (actions && r.code !== 0) console.log(`::error::${r.name} failed with exit code ${r.code}`);
}
if (!actions) for (const r of results) console.log(`${r.code === 0 ? "ok  " : "FAIL"} ${r.name} (${r.seconds.toFixed(1)}s)`);
console.log(`${results.filter((r) => r.code === 0).length}/${results.length} checks passed in ${((Date.now() - started) / 1000).toFixed(1)}s`);
process.exit(results.every((r) => r.code === 0) ? 0 : 1);
