import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const dir = mkdtempSync(join(tmpdir(), "song-review-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
const { publish } = await import("./review.mjs");
after(() => {
  D.db.close();
  rmSync(dir, { recursive: true, force: true });
});

test("a local song becomes an audio snapshot without changing the library item", async () => {
  const board = D.createBoard("Playback").id;
  const path = join(dir, "mix.wav");
  writeFileSync(path, "first");
  for (const [id, files] of [
    ["direct", { path }],
    ["with-art", { path: join(dir, "cover.jpg"), audio: path }],
  ]) {
    D.upsertItem({ id, ...files, kind: "song", title: "Track", source: "manual" });
    const result = await publish(board, id, "Draft", id);
    const copy = D.getItem(result.item);
    assert.equal(copy.kind, "audio");
    assert.notEqual(copy.path, path);
    assert.equal(readFileSync(copy.path, "utf8"), "first");
    assert.equal(D.getItem(id).kind, "song");
  }
  for (const [id, files] of [
    ["link", { url: "https://example.org/" }],
    ["art", { path: join(dir, "cover.jpg") }],
  ]) {
    D.upsertItem({ id, ...files, kind: "song", title: "Track", source: "manual" });
    await assert.rejects(publish(board, id, "Draft", id), /local/i);
  }
});
