// A video's tile says how long it runs. The scan reads that from the file, keeps it, and reads it again once the file
// has been rendered over in place.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const dir = mkdtempSync(join(tmpdir(), "moody-duration-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
const { history } = await import("./capture.mjs");
const { measureVideos } = await import("./indexer.mjs");
after(() => { D.db.close(); rmSync(dir, { force: true, recursive: true }); });

const file = (name) => join(dir, name);
const add = (id, name) => D.upsertItem({ id, kind: "video", source: "manual", title: id, path: file(name) });
const length = (id) => D.getItem(id).duration;
let now = 1700000000; // every render is a second newer than the one before
function render(name, seconds) {
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `testsrc=s=64x36:r=10:d=${seconds}`, file(name)]);
  utimesSync(file(name), ++now, now);
}

test("a video carries its length everywhere a tile can show it", async () => {
  render("cut.mp4", 2);
  add("cut", "cut.mp4");
  assert.equal(length("cut"), null);
  await measureVideos();
  assert.equal(length("cut"), 2);
  const board = D.createBoard("Cuts").id;
  D.addToBoard(board, ["cut"]);
  D.db.prepare("INSERT INTO connections(board,thread,title) VALUES (?,'t','t')").run(board);
  D.db.prepare("INSERT INTO observations(board,item,time,batch) VALUES (?,'cut',1,'b')").run(board);
  for (const items of [D.searchItems({ kind: "video" }).items, D.boardItems(board), history(board), D.createSelection(["cut"]).items])
    assert.deepEqual(items.map((i) => [i.id, i.duration]), [["cut", 2]]);
});

test("a rescan keeps the length, and a file rendered over in place is read again", async () => {
  add("cut", "cut.mp4"); // what the scanner does every 15 minutes
  assert.equal(length("cut"), 2);
  render("cut.mp4", 3);
  await measureVideos();
  assert.equal(length("cut"), 3);
});

test("a file still being written waits for a later scan, and a voice memo saved as a video has no length", async () => {
  writeFileSync(file("half.mp4"), "not all here yet");
  add("half", "half.mp4");
  writeFileSync(file("memo.webm"), execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=d=1", "-c:a", "libopus", "-f", "webm", "pipe:1"]));
  add("memo", "memo.webm");
  await measureVideos();
  assert.equal(length("half"), null);
  assert.equal(length("memo"), 0);
  render("half.mp4", 1);
  await measureVideos();
  assert.equal(length("half"), 1);
});
