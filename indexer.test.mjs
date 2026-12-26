// The rescan runs every 15 minutes. It has to pick up new work, mark what was moved or deleted as missing, and
// refresh what changed, all in one pass that leaves no transaction open behind it.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, truncateSync, utimesSync, renameSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
const dir = mkdtempSync(join(tmpdir(), "moody-indexer-"));
const lab = join(dir, "music-lab"), home = join(dir, "home");
mkdirSync(join(home, "Pictures"), { recursive: true });
Object.assign(process.env, { MOODY_DATA: join(dir, "data"), MUSIC_LAB: lab, HOME: home });
for (const k of ["IMAP_HOST", "IMAP_USER", "IMAP_PASSWORD"]) delete process.env[k]; // no mail in tests
const D = await import("./db.mjs");
const { reindex } = await import("./indexer.mjs");
after(() => { D.db.close(); rmSync(dir, { force: true, recursive: true }); });

let clock = 1700000000;
function file(rel, bytes) {
  const p = join(lab, rel);
  mkdirSync(join(p, ".."), { recursive: true });
  writeFileSync(p, "");
  truncateSync(p, bytes); // sparse: the indexer reads sizes and dates, never contents
  utimesSync(p, ++clock, clock);
  return p;
}
const row = (p) => D.db.prepare("SELECT * FROM items WHERE path = ?").get(p);
const scan = () => reindex(() => {});

test("a rescan adds new work, marks removals missing and refreshes changed files", () => {
  const plate = file("dune/plates/sand.png", 50_000);
  const cut = file("dune/renders/cut.mp4", 200_000);
  const frame = file("dune/plates/frame_0001.png", 50_000); // a frame dump, not a plate
  const small = file("dune/plates/tiny.png", 1_000); // under the size floor
  const notes = file("dune/plates/notes.txt", 50_000); // not media
  const shot = file("dune/shots/sand.png", 50_000); // not a folder that holds finished work
  const atTop = file("dune/teaser.mp4", 200_000); // a project's top folder holds finished work
  const loose = file("loose.mp4", 200_000); // right at the top of music-lab: not a project
  const wip = file("_wip/renders/cut.mp4", 200_000); // a project starting with _ is skipped
  const res = scan();
  assert.equal(res.found, 3);
  assert.equal(row(atTop).project, "dune");
  for (const p of [loose, wip]) assert.equal(row(p), undefined);
  assert.equal(row(plate).kind, "image");
  assert.equal(row(cut).kind, "video");
  for (const p of [frame, small, notes, shot]) assert.equal(row(p), undefined);

  // New file, changed file, removed file.
  const later = file("dune/plates/later.png", 60_000);
  truncateSync(cut, 300_000); utimesSync(cut, ++clock, clock);
  rmSync(plate);
  D.updateItem(row(cut).id, { rating: 4, tags: "keep" }); // what he set survives a refresh
  scan();
  assert.equal(row(later).missing, 0);
  assert.equal(row(plate).missing, 1);
  assert.equal(JSON.parse(row(cut).meta).bytes, 300_000);
  assert.equal(row(cut).created_at, clock * 1000);
  assert.equal(row(cut).rating, 4);
  assert.equal(row(cut).tags, "keep");

  // Put back where it was, it is found again.
  writeFileSync(plate, ""); truncateSync(plate, 50_000);
  scan();
  assert.equal(row(plate).missing, 0);
});

test("a file a person saved is marked missing when it goes and found when it comes back", () => {
  const p = join(dir, "saved.png");
  writeFileSync(p, "x");
  D.upsertItem({ id: "saved", kind: "image", source: "manual", title: "saved", path: p });
  scan();
  assert.equal(D.getItem("saved").missing, 0);
  renameSync(p, p + ".moved");
  scan();
  assert.equal(D.getItem("saved").missing, 1);
  renameSync(p + ".moved", p);
  scan();
  assert.equal(D.getItem("saved").missing, 0);
});

test("a rescan leaves no transaction open, and one that fails part way keeps what it found", () => {
  scan();
  D.db.exec("BEGIN"); D.db.exec("ROLLBACK"); // would throw if the scan had left one open
  const p = file("dune/renders/broken.mp4", 200_000);
  const clips = join(lab, "dune", "clips.json");
  writeFileSync(clips, JSON.stringify({ generations: [{ song: "x", clips: [null] }] })); // clip.slice throws mid-scan
  assert.throws(() => scan());
  D.db.exec("BEGIN"); D.db.exec("ROLLBACK");
  assert.equal(row(p).kind, "video"); // found before the bad clips.json, so it stays, as before
  rmSync(clips);
  rmSync(p);
  scan();
  assert.equal(row(p).missing, 1);
});

test("inside a transaction that is already open, the scan joins it and leaves it to its caller", () => {
  const p = file("dune/renders/inside.mp4", 200_000);
  D.db.exec("BEGIN");
  scan();
  assert.equal(row(p).kind, "video");
  D.db.exec("ROLLBACK"); // the caller decides, and its transaction is still open to do so
  assert.equal(row(p), undefined);
  scan();
  assert.equal(row(p).kind, "video");
});

test("on a Node without db.isTransaction (before 22.16) the scan still opens, joins and closes transactions right", () => {
  // isTransaction is a fixed property of each connection, so the old Node is staged in a child process whose
  // node:sqlite hands out connections that do not have it.
  const old = join(dir, "old-node");
  mkdirSync(join(old, "lab", "dune", "renders"), { recursive: true });
  writeFileSync(join(old, "lab", "dune", "renders", "cut.mp4"), ""); truncateSync(join(old, "lab", "dune", "renders", "cut.mp4"), 200_000);
  writeFileSync(join(old, "no-is-transaction.mjs"), `
    import { createRequire, syncBuiltinESMExports } from "node:module";
    const sqlite = createRequire(import.meta.url)("node:sqlite");
    const Real = sqlite.DatabaseSync;
    sqlite.DatabaseSync = function DatabaseSync(...a) {
      const db = new Real(...a);
      return new Proxy(db, { get: (t, k) => k === "isTransaction" ? undefined : typeof t[k] === "function" ? t[k].bind(t) : t[k] });
    };
    syncBuiltinESMExports();`);
  writeFileSync(join(old, "run.mjs"), `
    import assert from "node:assert/strict"; import { rmSync } from "node:fs";
    const D = await import(${JSON.stringify(join(import.meta.dirname, "db.mjs"))});
    const { reindex } = await import(${JSON.stringify(join(import.meta.dirname, "indexer.mjs"))});
    assert.equal(D.db.isTransaction, undefined);
    const p = process.env.MUSIC_LAB + "/dune/renders/cut.mp4", row = () => D.db.prepare("SELECT * FROM items WHERE path = ?").get(p);
    reindex(() => {});
    D.db.exec("BEGIN"); D.db.exec("ROLLBACK"); // nothing left open
    assert.equal(row().kind, "video");
    rmSync(p);
    D.db.exec("BEGIN");
    reindex(() => {}); // joins the caller's transaction
    assert.equal(row().missing, 1);
    D.db.exec("ROLLBACK"); // throws if the scan committed or rolled back the caller's transaction
    assert.equal(row().missing, 0);
    console.log("ok");`);
  const out = execFileSync(process.execPath, ["--no-warnings", "--import", join(old, "no-is-transaction.mjs"), join(old, "run.mjs")],
    { encoding: "utf8", env: { ...process.env, MOODY_DATA: join(old, "data"), MUSIC_LAB: join(old, "lab"), HOME: join(old, "home") } });
  assert.equal(out.trim(), "ok");
});

test("when SQLite rolls the scan back on its own, the scan's error is reported and nothing is left open", () => {
  const p = file("dune/renders/rolled-back.mp4", 200_000);
  D.db.exec(`CREATE TEMP TRIGGER undo_scan BEFORE INSERT ON items WHEN NEW.title = 'rolled back' BEGIN SELECT RAISE(ROLLBACK, 'gone'); END`);
  try {
    assert.throws(() => scan(), /gone/);
    D.db.exec("BEGIN"); D.db.exec("ROLLBACK");
    assert.equal(row(p), undefined);
  } finally { D.db.exec("DROP TRIGGER undo_scan"); }
  scan();
  assert.equal(row(p).kind, "video");
});
