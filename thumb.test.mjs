// Thumbnails come from ffmpeg on first request. However many tiles ask at once, only a few frames are decoded at a
// time, each with two decoder threads, and every tile still gets its picture.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";

const dir = mkdtempSync(join(tmpdir(), "moody-thumb-"));
const bin = join(dir, "bin"), log = join(dir, "ffmpeg.log"), data = join(dir, "data");
mkdirSync(bin);
mkdirSync(data);
const ffmpeg = execFileSync("sh", ["-c", "command -v ffmpeg"], { encoding: "utf8" }).trim();
// Notes how many thumbnails are being made at once and with what arguments, then makes the frame. (The 16px blurred
// previews made from finished thumbnails are not counted.)
writeFileSync(join(bin, "ffmpeg"), `#!/bin/sh
case "$*" in *scale=640*|*"min(640"*) ;; *) exec "${ffmpeg}" "$@" ;; esac
touch "${dir}/run.$$"
echo "$(ls "${dir}" | grep -c '^run\\.') $*" >> "${log}"
sleep 0.2
"${ffmpeg}" "$@"; code=$?
rm -f "${dir}/run.$$"
exit $code
`);
chmodSync(join(bin, "ffmpeg"), 0o755);
const clip = join(dir, "clip.mp4"), still = join(dir, "still.png");
execFileSync(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "testsrc=s=128x72:r=10:d=2", clip]);
execFileSync(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "testsrc=s=128x72", "-frames:v", "1", still]);

let server;
after(() => { server?.kill(); rmSync(dir, { force: true, recursive: true }); });

/** Starts server.mjs on a port the system picks (PORT=0) and answers the port its ready line names. Fails, with what it
 *  printed, if it exits first or is not ready within 15 seconds. */
function start(env) {
  server = spawn(process.execPath, ["--no-warnings", join(import.meta.dirname, "server.mjs")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  return new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(new Error("server.mjs was not ready within 15 s. It printed:\n" + out)), 15000);
    const done = (f) => (v) => { clearTimeout(timer); f(v); };
    const read = (chunk) => {
      out += chunk;
      const ready = /^MoodyBoards on http:\/\/127\.0\.0\.1:(\d+)/m.exec(out);
      if (ready && Number(ready[1]) > 0) done(ok)(Number(ready[1]));
    };
    server.stdout.setEncoding("utf8").on("data", read);
    server.stderr.setEncoding("utf8").on("data", (c) => { out += c; });
    server.on("error", (e) => done(fail)(e));
    server.on("exit", (code, signal) => done(fail)(new Error(`server.mjs exited (${signal || code}) before it was ready. It printed:\n${out}`)));
  });
}

test("twelve tiles asking at once get twelve thumbnails, made at most four at a time with two decoder threads each", async () => {
  const port = await start({ PATH: `${bin}:${process.env.PATH}`, HOME: dir, MOODY_DATA: data, MUSIC_LAB: join(dir, "lab"), PORT: "0", MOODY_SKIP_INDEX: "1" });
  const db = new DatabaseSync(join(data, "moody.db"));
  const ids = Array.from({ length: 12 }, (_, i) => (i % 3 ? `clip${i}` : `still${i}`));
  for (const id of ids)
    db.prepare("INSERT INTO items (id, kind, title, path, source, created_at, added_at) VALUES (?, ?, ?, ?, 'manual', 0, 0)")
      .run(id, id.startsWith("clip") ? "video" : "image", id, id.startsWith("clip") ? clip : still);
  db.close();
  const answers = await Promise.all(ids.map((id) => fetch(`http://127.0.0.1:${port}/thumb/${id}`)));
  assert.deepEqual(answers.map((r) => [r.status, r.headers.get("content-type")]), ids.map(() => [200, "image/jpeg"]));
  const frames = readFileSync(log, "utf8").trim().split("\n").filter((l) => / -i /.test(l));
  assert.equal(frames.length, 12);
  assert.ok(frames.every((l) => / -threads 2 /.test(l)), "every frame is decoded with two threads");
  assert.ok(Math.max(...frames.map((l) => Number(l.split(" ")[0]))) <= 4, "no more than four frames at once");
});
