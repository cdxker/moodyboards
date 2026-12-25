// Scans the places Denzell's work lands and records each finished thing as an item.
// Scanners only add or refresh; ratings, flags, notes and boards are never touched.
import { readdirSync, statSync, readFileSync, existsSync } from "node:fs";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { join, basename, dirname, relative, extname } from "node:path";
import { homedir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { db, upsertItem, hid } from "./db.mjs";
import { syncMail } from "./mail.mjs";

const HOME = homedir();
export const MUSIC_LAB = process.env.MUSIC_LAB || join(HOME, "work/cdxker/music-lab");
const PICTURE_DIRS = [join(HOME, "Pictures/Jan 2026- For Book"), join(HOME, "Pictures/Midjourney")];
const POETRY_D1 = join(HOME, ".local/state/poetry-studio/v3/d1/miniflare-D1DatabaseObject");
const POETRY_USER = "73732d51-14c2-46bf-aa83-bafb986b51db";

const SKIP_DIRS = new Set(["node_modules", ".git", "cache", ".cache", "frames", "parts", "render-fast", "qa", "_qa",
  "inspo-frames", "remotion-assets-dir", "gpu", "engine", "_site", "dist", "stems", "oneshots", "sfx", "preview",
  "shots_clone", "_shots_clone", "shots_mp4", "h3", "h3v", "h3s", "h264", "clips", "clips-hd", "seedance", "raw", "tmp"]);
const VIDEO_DIRS = new Set(["build", "delivery", "outputs", "out", "renders", "email", "featured", "full", "edit", "teasers", "final", "video", "vid", "release"]);
const IMAGE_DIRS = new Set(["plates", "stills", "refs", "inspo", "mj", "covers", "cover", "art", "final", "src", "source", "posters", "images", "featured", "delivery", "keyframes"]);
const FRAME_NAME = /^(frame|f|img|out|shot|still|t|p)?[_-]?\d{2,}\.(png|jpe?g|webp)$/i;
const AUDIO_DIRS = new Set(["out", "outputs", "final", "delivery", "mix", "master", "masters", "email", "renders", "build", "release", "song"]);
const VIDEO_EXT = new Set([".mp4", ".mov", ".webm", ".m4v"]);
const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const AUDIO_EXT = new Set([".mp3", ".wav", ".m4a", ".flac"]);

function* walk(dir, depth = 0) {
  let ents;
  try { ents = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    // Below the top, dir is a path this walk already normalized, so plain concatenation gives exactly what join()
    // would, without normalizing each of the hundreds of thousands of paths again.
    const p = depth ? dir + "/" + e.name : join(dir, e.name);
    if (e.isDirectory()) { if (!e.name.startsWith(".") && !SKIP_DIRS.has(e.name) && depth < 8) yield* walk(p, depth + 1); }
    else if (e.isFile()) yield p;
  }
}

// During reindex() the scanners only read the disk: what they find is kept here and written in one go at the end. A
// scanner called on its own writes each row as it goes.
let pending = null;
const put = (it) => { if (!pending) return upsertItem(it); pending.push(it); return it.id; };

const mjTitle = (s) => s.replace(/^https?s?\.mj\.run[\w-]{6,12}_/, "").replace(/_[0-9a-f]{8}-[0-9a-f-]{27}_\d$/, "");
const pretty = (s) => mjTitle(s).replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
const projectOf = (p, root) => relative(root, p).split("/")[0];
const skipProject = (project) => project.startsWith("_") || project.startsWith(".") || project === "album";

// A .webm can be a screen recording or a voice memo with no picture. ffprobe tells them apart; the answer is
// cached by path and mtime so a rescan only probes new or changed files.
db.exec("CREATE TABLE IF NOT EXISTS probe_cache (path TEXT PRIMARY KEY, mtime INTEGER NOT NULL, has_video INTEGER NOT NULL)");
const probeGet = db.prepare("SELECT has_video FROM probe_cache WHERE path = ? AND mtime = ?");
const probeSet = db.prepare("INSERT OR REPLACE INTO probe_cache (path, mtime, has_video) VALUES (?, ?, ?)");
function hasVideoStream(p, mtimeMs) {
  const mtime = Math.round(mtimeMs), hit = probeGet.get(p, mtime);
  if (hit) return !!hit.has_video;
  let out;
  try { out = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=codec_type", "-of", "csv=p=0", p], { encoding: "utf8", timeout: 15000 }); }
  catch { return true; } // unknown: keep treating it as video and probe again next scan
  const has = /video/.test(out);
  probeSet.run(p, mtime, has ? 1 : 0);
  return has;
}

export function scanMusicLab(log = console.log) {
  const seen = new Set();
  let videos = 0, images = 0, songs = 0, webmAudio = 0;
  const audioByClip = new Map();
  const vidKeys = new Set();
  const finals = []; // standalone audio mixes (extend chains, masters) that aren't a single Suno clip
  // The walk meets hundreds of thousands of files in a few thousand folders, so what depends only on the folder (its
  // name, project, and whether it is a project's top) is worked out once per folder. A file at the very top of
  // music-lab is its own "project", so those are still worked out one by one.
  let at = null, top = false, dir, project, isRoot;
  for (const p of walk(MUSIC_LAB)) {
    const parent = dirname(p);
    if (parent !== at) {
      at = parent; dir = basename(parent); top = relative(MUSIC_LAB, parent) === "";
      if (!top) { project = projectOf(p, MUSIC_LAB); isRoot = parent === join(MUSIC_LAB, project); }
    }
    if (top) { project = projectOf(p, MUSIC_LAB); isRoot = parent === join(MUSIC_LAB, project); }
    if (skipProject(project)) continue;
    const ext = extname(p).toLowerCase();
    if (AUDIO_EXT.has(ext)) {
      const m = basename(p).match(/([0-9a-f]{8})(?:-[0-9a-f]{4})?/);
      if (m && !/stem|preview|vocal|instrumental/i.test(p)) {
        const prev = audioByClip.get(m[1]);
        if (!prev || (ext === ".mp3" && extname(prev) !== ".mp3")) audioByClip.set(m[1], p);
      }
      if (AUDIO_DIRS.has(dir) && !/stem|preview|vocals?\b|instrumental|acapella|beat-only/i.test(basename(p))) finals.push(p);
      continue;
    }
    // Most files the walk meets are frame dumps and sources; only a possible video or image is worth a stat.
    const maybeVideo = VIDEO_EXT.has(ext) && (VIDEO_DIRS.has(dir) || isRoot);
    const maybeImage = IMAGE_EXT.has(ext) && (IMAGE_DIRS.has(dir) || isRoot) && !FRAME_NAME.test(basename(p));
    if (!maybeVideo && !maybeImage) continue;
    let st; try { st = statSync(p); } catch { continue; }
    if (maybeVideo && st.size > 150_000) {
      const key = basename(p) + ":" + st.size;
      if (vidKeys.has(key)) continue; // same render copied into email/ and delivery/
      vidKeys.add(key);
      if (ext === ".webm" && !hasVideoStream(p, st.mtimeMs)) { // voice recording: index as audio
        const id = put({ id: hid("file:" + p), kind: "audio", title: pretty(basename(p, ext)), path: p, audio: p, project, source: "music-lab",
          created_at: st.mtimeMs, meta: { bytes: st.size, dir: relative(MUSIC_LAB, dirname(p)) } });
        seen.add(id); webmAudio++; continue;
      }
      const id = put({ id: hid("file:" + p), kind: "video", title: pretty(basename(p, ext)), path: p, project, source: "music-lab",
        created_at: st.mtimeMs, meta: { bytes: st.size, dir: relative(MUSIC_LAB, dirname(p)) } });
      seen.add(id); videos++;
    } else if (maybeImage && st.size > 40_000) {
      const id = put({ id: hid("file:" + p), kind: "image", title: pretty(basename(p, ext)), path: p, project, source: "music-lab",
        created_at: st.mtimeMs, meta: { bytes: st.size, dir: relative(MUSIC_LAB, dirname(p)) } });
      seen.add(id); images++;
    }
  }
  // Songs: every Suno clip recorded in a project's clips.json.
  for (const project of readdirSync(MUSIC_LAB)) {
    if (skipProject(project)) continue;
    const f = join(MUSIC_LAB, project, "clips.json");
    if (!existsSync(f)) continue;
    let data; try { data = JSON.parse(readFileSync(f, "utf8")); } catch { continue; }
    for (const g of data.generations || []) {
      let lyrics = null;
      if (g.draft) { try { lyrics = readFileSync(join(MUSIC_LAB, project, g.draft), "utf8"); } catch {} }
      const draftV = g.draft ? (basename(g.draft).match(/v\d+[a-z]?/i) || [""])[0] : "";
      (g.clips || []).forEach((clip, i) => {
        const id = put({
          id: hid("suno:" + clip), kind: "song",
          title: `${pretty(g.song || project)}${draftV ? " · " + draftV : ""}${(g.clips.length > 1) ? " · " + String.fromCharCode(97 + i) : ""}`,
          url: `https://suno.com/song/${clip}`, thumb_url: `https://cdn2.suno.ai/image_${clip}.jpeg`,
          audio: audioByClip.get(clip.slice(0, 8)) || null, project, source: "music-lab", body: lyrics,
          created_at: g.submitted_at ? Date.parse(g.submitted_at) : statSync(f).mtimeMs,
          meta: { clip, style: g.style, model: g.model, draft: g.draft, song: g.song },
        });
        seen.add(id); songs++;
      });
    }
  }
  // Final mixes: one item per name (mp3 preferred over wav), skipping files that are just a known clip's download.
  const clipFiles = new Set(audioByClip.values());
  const byName = new Map();
  for (const p of finals) {
    if (clipFiles.has(p)) continue;
    let st; try { st = statSync(p); } catch { continue; }
    if (st.size < 300_000) continue;
    const key = dirname(p) + "/" + basename(p, extname(p));
    const prev = byName.get(key);
    if (!prev || extname(p).toLowerCase() === ".mp3") byName.set(key, { p, st });
  }
  let audio = 0;
  for (const { p, st } of byName.values()) {
    const project = projectOf(p, MUSIC_LAB);
    if (skipProject(project)) continue;
    const id = put({ id: hid("file:" + p), kind: "audio", title: pretty(basename(p, extname(p))), path: p, audio: p, project, source: "music-lab",
      created_at: st.mtimeMs, meta: { bytes: st.size, dir: relative(MUSIC_LAB, dirname(p)) } });
    seen.add(id); audio++;
  }
  log(`music-lab: ${songs} songs, ${videos} videos, ${images} images, ${audio} audio mixes, ${webmAudio} audio-only webm`);
  return seen;
}

export function scanPictures(log = console.log) {
  const seen = new Set(); let n = 0;
  for (const root of PICTURE_DIRS) {
    for (const p of walk(root)) {
      const ext = extname(p).toLowerCase();
      if (!IMAGE_EXT.has(ext) && !VIDEO_EXT.has(ext)) continue;
      const st = statSync(p);
      const id = put({ id: hid("file:" + p), kind: VIDEO_EXT.has(ext) ? "video" : "image", title: pretty(basename(p, ext)), path: p,
        project: basename(root), source: "pictures", created_at: st.mtimeMs, meta: { bytes: st.size } });
      seen.add(id); n++;
    }
  }
  log(`pictures: ${n}`);
  return seen;
}

export function scanPoetry(log = console.log) {
  const seen = new Set();
  let file;
  try { file = readdirSync(POETRY_D1).filter((f) => f.endsWith(".sqlite")).map((f) => join(POETRY_D1, f)).sort((a, b) => statSync(b).size - statSync(a).size)[0]; } catch {}
  if (!file) { log("poetry: database not found"); return seen; }
  const pdb = new DatabaseSync(file, { readOnly: true });
  // Version snapshots live under a "<entry id>:versions" parent; they are revisions of a page, not separate poems.
  const rows = pdb.prepare(`SELECT id, kind, title, body, note, slug, created_at, updated_at, parent_id,
    coalesce(parent_id LIKE '%:versions', 0) AS is_version FROM entries
    WHERE user_id = ? AND deleted_at IS NULL AND kind IN ('poem', 'page') AND length(body) > 40 AND id NOT LIKE '%:%'`).all(POETRY_USER);
  const titles = new Map(pdb.prepare("SELECT id, title FROM entries WHERE user_id = ? AND kind IN ('notebook','folder','wall','page')").all(POETRY_USER).map((r) => [r.id, r.title]));
  // Copies with the same text: keep the most recently updated one. A version or copy he already rated, flagged,
  // noted, tagged or put on a board is kept too, so nothing he set disappears.
  const norm = (b) => b.replace(/\s+/g, " ").trim().toLowerCase();
  const best = new Map();
  for (const r of rows) { if (r.is_version) continue; const k = norm(r.body), b = best.get(k); if (!b || r.updated_at > b.updated_at) best.set(k, r); }
  const hasUserData = db.prepare(`SELECT 1 FROM items i WHERE i.id = ? AND (i.rating > 0 OR i.flag != 0 OR i.color IS NOT NULL
    OR i.note != '' OR i.tags != '' OR EXISTS (SELECT 1 FROM board_items WHERE item_id = i.id))`);
  let dupes = 0, kept = 0;
  for (const r of rows) {
    const itemId = hid("poem:" + r.id);
    if (r.is_version || best.get(norm(r.body)) !== r) {
      if (!hasUserData.get(itemId)) { dupes++; continue; }
      kept++; log(`poetry: kept ${r.is_version ? "version" : "duplicate"} ${r.id} (${itemId}) because it has ratings, notes, tags or boards`);
    }
    const firstLine = r.body.split("\n").find((l) => l.trim()) || "";
    const id = put({ id: itemId, kind: "poem", title: r.title || firstLine.slice(0, 60), body: r.body,
      url: `http://poetry.localhost/?open=${r.id}`, project: titles.get(r.parent_id) || "Poetry Studio", source: "poetry",
      created_at: r.created_at, meta: { entry: r.id, kind: r.kind, updated_at: r.updated_at } });
    seen.add(id);
  }
  pdb.close();
  log(`poetry: ${seen.size} (${dupes} versions and duplicate copies hidden${kept ? `, ${kept} kept for their user data` : ""})`);
  return seen;
}

// How long each video runs, for its tile. It is kept with the file's mtime, so a rescan reads only new videos and the
// ones rendered over in place.
const run = promisify(execFile);
export async function measureVideos() {
  const todo = [];
  for (const v of db.prepare("SELECT id, path, duration_mtime FROM items WHERE kind = 'video' AND missing = 0 AND path IS NOT NULL ORDER BY created_at DESC").all()) {
    let mtime; try { mtime = Math.round(statSync(v.path).mtimeMs); } catch { continue; }
    if (mtime !== v.duration_mtime) todo.push({ ...v, mtime });
  }
  const save = db.prepare("UPDATE items SET duration = ?, duration_mtime = ? WHERE id = ?");
  const work = async () => {
    for (let v; (v = todo.shift());) {
      try {
        const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", v.path], { timeout: 15000 });
        save.run(Number(stdout) || 0, v.mtime, v.id); // a voice memo saved as a video says N/A
      } catch {} // still being written, say: the next scan tries again
    }
  };
  await Promise.all(Array.from({ length: 8 }, work));
}

export function reindex(log = console.log) {
  const t = Date.now();
  const first = db.prepare("SELECT count(*) n FROM items").get().n === 0;
  // The walk, stats and ffprobe run first, holding no lock; then everything found is written in one transaction.
  // Committing each refreshed row on its own cost a disk sync apiece (seconds per rescan), and writing at the end keeps
  // the database locked only for the writes (tens of ms), so another process opening the library (`node indexer.mjs`
  // while the service runs) does not shut out the service's own writes for the whole scan. A scan that fails part way
  // still writes what it found before the failure, as it did when every row committed on its own. Called inside a
  // transaction that is already open, the scan joins it and leaves the commit to its caller.
  pending = [];
  let seen, failed = null;
  try { seen = new Set([...scanMusicLab(log), ...scanPictures(log), ...scanPoetry(log)]); } catch (e) { failed = e; }
  const found = pending;
  pending = null;
  // Manual items and saved email attachments: check their file still exists.
  const saved = failed ? [] : db.prepare("SELECT id, path FROM items WHERE source IN ('manual', 'email', 'review', 'saved-review') AND path IS NOT NULL")
    .all().map((r) => [r.id, existsSync(r.path) ? 0 : 1]);
  const own = begin();
  let res;
  try {
    for (const it of found) upsertItem(it);
    if (!failed) res = sweep(seen, saved, first);
  } catch (e) { failed ??= e; }
  if (own) commit(failed);
  if (failed) throw failed;
  res.ms = Date.now() - t;
  log(`reindex: ${JSON.stringify(res)}`);
  // Mail runs in a child process after the file scan; a failure is logged and never breaks the rescan.
  syncMail(log);
  measureVideos().catch((e) => console.error("video lengths:", e.message));
  return res;
}

// Whether a transaction is open is read from SQLite itself rather than db.isTransaction, which node:sqlite lacks
// before 22.16. begin() is false when the caller already has one open, and the scan then joins it.
function begin() {
  try { db.exec("BEGIN IMMEDIATE"); return true; }
  catch (e) { if (/within a transaction/i.test(e.message)) return false; throw e; }
}
// SQLite may already have rolled back on its own (disk full, I/O error, a ROLLBACK from a trigger); then there is
// nothing to commit, and the scan's own error is the one worth reporting. Either way no transaction is left open.
function commit(failed) {
  try { db.exec("COMMIT"); } catch (e) {
    if (/no transaction is active/i.test(e.message)) return;
    try { db.exec("ROLLBACK"); } catch {}
    if (!failed) throw e;
  }
}

function sweep(seen, saved, first) {
  // Anything a scanner used to find but no longer does is marked missing (moved or deleted), never dropped.
  // Email items are synced incrementally (only new mail is fetched), so they are never swept here.
  const scanned = db.prepare("SELECT id FROM items WHERE source NOT IN ('manual', 'email', 'review', 'saved-review') AND missing = 0").all();
  const mark = db.prepare("UPDATE items SET missing = 1 WHERE id = ?");
  let missing = 0;
  for (const { id } of scanned) if (!seen.has(id)) { mark.run(id); missing++; }
  const setMissing = db.prepare("UPDATE items SET missing = ? WHERE id = ? AND missing != ?");
  for (const [id, m] of saved) setMissing.run(m, id, m);
  if (first) {
    // On the very first import, only the last two weeks land in the Inbox; the rest is the archive to rediscover.
    db.prepare("UPDATE items SET seen = 1 WHERE created_at < ?").run(Date.now() - 14 * 864e5);
  }
  return { found: seen.size, missing, ms: 0, mail: "syncing in the background" };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // Run by hand beside the service: wait for its brief writes rather than fail on them. This connection only; the
  // service's own connection is unchanged.
  db.exec("PRAGMA busy_timeout = 5000");
  reindex();
}
