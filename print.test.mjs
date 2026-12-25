import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import http from "node:http";

const dir = mkdtempSync(join(tmpdir(), "moody-print-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
const { exportBoard } = await import("./print.mjs");
const servers = [];
after(() => { servers.forEach((s) => s.close()); D.db.close(); rmSync(dir, { force: true, recursive: true }); });
const listen = (handler) => new Promise((ok) => { const s = http.createServer(handler).listen(0, "127.0.0.1", () => ok(s.address().port)); servers.push(s); });

test("warming thumbnails for a PDF does not download Suno covers", async () => {
  // A stand-in for Suno's CDN that counts downloads, and for /thumb, which redirects a song's cover there.
  let cdn = 0, thumbs = 0;
  const cdnPort = await listen((req, res) => { cdn++; res.end("jpeg"); });
  const port = await listen((req, res) => {
    if (req.url.startsWith("/thumb/")) { thumbs++; res.writeHead(302, { location: `http://127.0.0.1:${cdnPort}/image.jpeg` }); return res.end(); }
    res.writeHead(404); res.end();
  });
  const board = D.createBoard("Print warmup");
  const songs = [1, 2, 3].map((n) => D.upsertItem({ id: "print-song-" + n, kind: "song", source: "music-lab", title: "Song " + n, url: "https://suno.com/song/x" + n, thumb_url: "unused", created_at: n }));
  D.addToBoard(board.id, songs);
  const path = process.env.PATH;
  process.env.PATH = dir; // no Chrome here: the export stops right after warming, without rendering anything
  try { await assert.rejects(exportBoard(board.id, { port }), /PDF render failed/); }
  finally { process.env.PATH = path; }
  assert.equal(thumbs, 3); // each cover is still asked for once
  assert.equal(cdn, 0);
});
