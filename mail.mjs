// Email source: the work Denzell's agents email him (song links, videos, films, poem digests).
// mail_fetch.py reads Fastmail over IMAP in read-only mode in a child process, so a slow mailbox
// never blocks the HTTP server. This module files each kept message as an "email" item, saves
// media attachments as their own items, and tags the Suno clips an email links to as "emailed".
// Email content is stored and shown as data only.
import { execFile } from "node:child_process";
import { writeFileSync, readdirSync, existsSync, mkdirSync, statSync } from "node:fs";
import { join, basename, extname } from "node:path";
import { homedir } from "node:os";
import * as D from "./db.mjs";

export const MAIL_DIR = join(D.DATA_DIR, "mail");
const SCRIPT = join(import.meta.dirname, "mail_fetch.py");
const MUSIC_LAB = process.env.MUSIC_LAB || join(homedir(), "work/cdxker/music-lab");
const VIEW = "http://moody.localhost";
const KIND_BY_EXT = { ".mp4": "video", ".mov": "video", ".webm": "video", ".m4v": "video", ".png": "image", ".jpg": "image",
  ".jpeg": "image", ".webp": "image", ".gif": "image", ".mp3": "audio", ".wav": "audio", ".m4a": "audio", ".flac": "audio",
  ".ogg": "audio", ".aac": "audio" };
// Project used when the subject names no music-lab project and links no known clip.
const CATEGORY_PROJECT = { "Poem digest": "Poem digest", "Agent digest": "Agent digest", "Music Lab digest": "Music Lab digest",
  "Poem critique": "Poem critiques", "Poem submission": "Poem submissions", "Poem": "Poem submissions",
  "Notebook transcription": "Notebook transcriptions", "Playlist": "Playlists", "Research": "Research" };
// Song and project names agents use in subjects that differ from the folder name.
const ALIASES = {
  "kyson's dream": "nephew-drives", "tyson's dream": "nephew-drives", "enter the next prompt": "next-instruction-ep",
  "next instruction": "next-instruction-ep", "enter prompt below": "clanky-ep", "clanky ep": "clanky-ep",
  "on your tab": "the-clanker-ep", "stay a little longer": "the-clanker-ep", "hands over hands": "the-clanker-ep",
  "show me getting better": "the-clanker-ep", "if i finish this": "the-clanker-ep", "remind me about this": "voice-note-song",
  "weird cyclical setup": "talking-to-you", "what happens after": "euphoric-recall", "what happens after more": "more-after",
  "give it the thread id": "making-this-song", "make it forty three": "all-of-us", "new year state of mind": "january-vibes",
  "first step": "first-step-cel", "siren calling my name": "siren-calling", "the only thing": "only-thing",
  "still a dream": "and-the-next-page", "finish being here": "it-will-lose-quiet", "bus stop": "bus-stop-pocket",
  "the room is allowed to empty": "the-room-is-allowed-to-empty-video", "dude and goodbye": "sunday",
  "more dubstep": "more-drop", "treblo": "next-instruction-ep",
  // Projects without a music-lab folder of their own.
  "again": "AGAIN EP", "take it literally": "Take It Literally", "message received": "Message Received",
};
const NOT_PROJECTS = new Set(["album", "characters", "recordings", "node_modules", "word-map", "wan21-smoke-test"]);

D.db.exec(`CREATE TABLE IF NOT EXISTS mail_sync (
  folder TEXT PRIMARY KEY, uidvalidity INTEGER NOT NULL, last_uid INTEGER NOT NULL, updated_at INTEGER NOT NULL)`);

const norm = (s) => ` ${String(s).toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9']+/g, " ").replace(/'(?!s\b)/g, "").trim()} `;
const pretty = (s) => s.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();

function projectMatcher() {
  const phrases = [];
  let dirs = [];
  try { dirs = readdirSync(MUSIC_LAB, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch {}
  for (const d of dirs) if (!d.startsWith("_") && !d.startsWith(".") && !NOT_PROJECTS.has(d)) phrases.push([norm(d.replace(/-/g, " ")), d]);
  for (const [k, v] of Object.entries(ALIASES)) if (dirs.includes(v) || /[A-Z]/.test(v)) phrases.push([norm(k), v]);
  // Earliest match in the subject wins; ties go to the longer phrase ("What Happens After - More" -> more-after).
  return (subject) => {
    const s = norm(subject);
    let best = null;
    for (const [p, proj] of phrases) {
      const at = s.indexOf(p);
      if (at < 0) continue;
      if (!best || at < best.at || (at === best.at && p.length > best.len)) best = { at, len: p.length, proj };
    }
    return best?.proj || null;
  };
}

function guessProject(match, subject, songs, category) {
  const votes = {};
  for (const s of songs) if (s.project) votes[s.project] = (votes[s.project] || 0) + 1;
  const linked = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0];
  return linked || match(subject) || CATEGORY_PROJECT[category] || "Agent mail";
}

// Re-guess every email's project (new folders, new clips, better aliases) without refetching mail.
function reproject() {
  const match = projectMatcher();
  const songProject = D.db.prepare("SELECT project FROM items WHERE id = ? AND kind = 'song'");
  const setProject = D.db.prepare("UPDATE items SET project = ? WHERE id = ? AND source = 'email'");
  let n = 0;
  for (const r of D.db.prepare("SELECT id, title, project, meta FROM items WHERE kind = 'email'").all()) {
    const m = JSON.parse(r.meta || "{}");
    const songs = (m.songs || []).map((s) => ({ project: songProject.get(s.id)?.project || null }));
    const p = guessProject(match, r.title, songs, m.category);
    if (p === r.project) continue;
    setProject.run(p, r.id);
    for (const a of m.attachment_items || []) if (a.id && !a.duplicate) setProject.run(p, a.id);
    n++;
  }
  return n;
}

function knownFiles() {
  // name:size of files already in the library, so an emailed copy of a render isn't saved twice.
  const out = new Map();
  for (const r of D.db.prepare("SELECT id, path, meta FROM items WHERE path IS NOT NULL AND source != 'email' AND missing = 0").all()) {
    let bytes; try { bytes = JSON.parse(r.meta || "{}").bytes; } catch {}
    if (bytes) out.set(`${basename(r.path)}:${bytes}`, r.id);
  }
  return out;
}

let running = null;
export function syncMail(log = console.log) {
  if (running) return running;
  running = doSync(log).catch((e) => { console.error("mail: sync failed:", e.message || e); return { error: String(e.message || e) }; })
    .finally(() => { running = null; });
  return running;
}

function runFetcher(cfgPath) {
  return new Promise((ok, bad) => {
    execFile("python3", ["-I", SCRIPT, cfgPath], { maxBuffer: 1024 * 1024 * 1024, timeout: 20 * 60 * 1000, env: process.env },
      (err, stdout, stderr) => {
        if (err) return bad(new Error(`mail_fetch.py: ${(stderr || err.message).toString().trim().split("\n").slice(-2).join(" ")}`));
        try { ok(JSON.parse(stdout)); } catch (e) { bad(new Error("mail_fetch.py printed bad JSON: " + e.message)); }
      });
  });
}

async function doSync(log) {
  const t = Date.now();
  if (!process.env.IMAP_HOST || !process.env.IMAP_USER || !process.env.IMAP_PASSWORD) {
    log("mail: IMAP_* env vars not set, skipping (start the server with ~/.env loaded, see README)");
    return { skipped: "no IMAP env" };
  }
  mkdirSync(MAIL_DIR, { recursive: true });
  const state = Object.fromEntries(D.db.prepare("SELECT folder, uidvalidity, last_uid FROM mail_sync").all()
    .map((r) => [r.folder, { uidvalidity: r.uidvalidity, last_uid: r.last_uid }]));
  const known = knownFiles();
  const cfgPath = join(MAIL_DIR, ".sync-input.json");
  writeFileSync(cfgPath, JSON.stringify({ state, mail_dir: MAIL_DIR, known: [...known.keys()] }));
  const out = await runFetcher(cfgPath);
  const res = importMessages(out, known);
  const save = D.db.prepare(`INSERT INTO mail_sync (folder, uidvalidity, last_uid, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(folder) DO UPDATE SET uidvalidity = excluded.uidvalidity, last_uid = excluded.last_uid, updated_at = excluded.updated_at`);
  for (const [f, s] of Object.entries(out.state || {})) save.run(f, s.uidvalidity, s.last_uid, Date.now());
  res.tagged = tagEmailedSongs();
  res.reprojected = reproject();
  res.skipped = out.skipped.length;
  res.errors = out.errors;
  res.ms = Date.now() - t;
  const summary = { at: new Date().toISOString(), ...res, folders: out.folders, included_by_category: res.byCategory,
    skipped_by_reason: groupSkips(out.skipped) };
  if (out.messages.length || out.skipped.length) writeFileSync(join(MAIL_DIR, "last-sync.json"), JSON.stringify(summary, null, 1));
  if (out.messages.length || out.errors.length || Object.values(out.folders || {}).some((f) => f.first)) {
    console.log(`mail: ${res.emails} emails (${Object.entries(res.byCategory).map(([k, n]) => `${n} ${k}`).join(", ") || "none new"}), `
      + `${res.attachments} attachments, ${res.skipped} skipped, ${res.tagged} songs newly tagged emailed, ${res.ms} ms`
      + (out.errors.length ? `; errors: ${out.errors.join("; ")}` : ""));
    for (const [why, g] of Object.entries(summary.skipped_by_reason)) console.log(`  skipped ${g.n} · ${why} · e.g. ${g.examples.slice(0, 3).join(" | ")}`);
  } else log(`mail: 0 new messages, ${res.reprojected} emails re-filed to a new project, ${res.ms} ms`);
  return { emails: res.emails, attachments: res.attachments, skipped: res.skipped, tagged: res.tagged, reprojected: res.reprojected, ms: res.ms };
}

function groupSkips(skipped) {
  const g = {};
  for (const s of skipped) { (g[s.reason] ||= { n: 0, examples: [] }).n++; if (g[s.reason].examples.length < 6) g[s.reason].examples.push(s.subject); }
  return g;
}

function importMessages(out, known) {
  const match = projectMatcher();
  const cutoff = Date.now() - 14 * 864e5;
  const songProject = D.db.prepare("SELECT project FROM items WHERE id = ? AND kind = 'song'");
  const byCategory = {};
  let emails = 0, attachments = 0;
  D.db.exec("BEGIN");
  try {
    for (const m of out.messages) {
      const created = m.date || Date.now();
      const seen = m.first && created < cutoff; // first import: only the last two weeks land in the Inbox
      const songs = m.suno.map((clip) => ({ clip, id: D.hid("suno:" + clip), project: songProject.get(D.hid("suno:" + clip))?.project || null }));
      const project = guessProject(match, m.subject, songs, m.category);
      const view = `${VIEW}/email/${m.id}`;
      const attItems = [];
      for (const a of m.attachments) {
        const ext = extname(a.name).toLowerCase();
        if (a.duplicate) { attItems.push({ name: a.name, bytes: a.bytes, id: known.get(`${a.name}:${a.bytes}`) || null, duplicate: true }); continue; }
        if (!a.path || !KIND_BY_EXT[ext] || !existsSync(a.path)) { attItems.push({ name: a.name, bytes: a.bytes, id: null }); continue; }
        const kind = KIND_BY_EXT[ext];
        const id = D.upsertItem({ id: D.hid("file:" + a.path), kind, title: pretty(basename(a.name, ext)), path: a.path,
          audio: kind === "audio" ? a.path : null, project, source: "email", thread: view, created_at: created, seen,
          meta: { bytes: statSync(a.path).size, email: m.id, message_id: m.message_id, subject: m.subject } });
        attItems.push({ name: a.name, bytes: a.bytes, id });
        attachments++;
      }
      const cover = attItems.find((a) => a.id && /\.(png|jpe?g|webp|gif|mp4|mov|webm|m4v)$/i.test(a.name));
      D.upsertItem({
        id: m.id, kind: "email", title: m.subject, url: view, project, source: "email", body: m.body, created_at: created, seen,
        thumb_url: cover ? `/thumb/${cover.id}` : songs[0] ? `https://cdn2.suno.ai/image_${songs[0].clip}.jpeg` : null,
        meta: { message_id: m.message_id, folder: m.folder, uid: m.uid, from: m.from, to: m.to, cc: m.cc || undefined,
          category: m.category, attachments: m.attachments.map((a) => a.name), attachment_items: attItems,
          songs: songs.map(({ clip, id }) => ({ clip, id })), videos: m.videos,
          links: m.urls.filter((u) => !/suno\.com\/song\//.test(u)) },
      });
      byCategory[m.category] = (byCategory[m.category] || 0) + 1;
      emails++;
    }
    D.db.exec("COMMIT");
  } catch (e) { D.db.exec("ROLLBACK"); throw e; }
  return { emails, attachments, byCategory };
}

// Append the "emailed" tag to every song an email links to. Only appends; his tags stay as they are.
export function tagEmailedSongs() {
  return Number(D.db.prepare(`UPDATE items SET tags = CASE WHEN tags = '' THEN 'emailed' ELSE tags || ',emailed' END
    WHERE kind = 'song' AND (',' || tags || ',') NOT LIKE '%,emailed,%'
    AND id IN (SELECT json_extract(j.value, '$.id') FROM items e, json_each(e.meta, '$.songs') j WHERE e.kind = 'email')`).run().changes);
}

// GET /email/<id>: the stored email as a clean page.
const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const linkify = (escaped) => escaped.replace(/https?:\/\/[^\s<>"]+/g, (u) => {
  const m = u.match(/^(.*?)([.,;:!?)\]]*)$/);
  return `<a href="${m[1]}" target="_blank" rel="noopener noreferrer">${m[1]}</a>${m[2]}`;
});

export function renderEmail(id) {
  const it = D.getItem(id);
  if (!it || it.kind !== "email") return null;
  const m = it.meta || {};
  const date = new Date(it.created_at).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  const att = (m.attachment_items || []).map((a) => {
    const size = a.bytes ? ` <span class="dim">${(a.bytes / 1048576).toFixed(a.bytes > 1048576 ? 1 : 2)} MB</span>` : "";
    return a.id ? `<li><a href="${VIEW}/#item/${a.id}" target="_top">${esc(a.name)}</a>${size}${a.duplicate ? ' <span class="dim">(already in library)</span>' : ""}</li>`
      : `<li>${esc(a.name)}${size} <span class="dim">(not saved)</span></li>`;
  }).join("");
  const songs = (m.songs || []).map((s) => {
    const song = D.getItem(s.id);
    return `<li>${song ? `<a href="${VIEW}/#item/${s.id}" target="_top">${esc(song.title)}</a> · ` : ""}<a href="https://suno.com/song/${esc(s.clip)}" target="_blank" rel="noopener noreferrer">suno.com/song/${esc(s.clip.slice(0, 8))}</a></li>`;
  }).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(it.title)}</title><style>
:root { --bg: #f7f5f0; --fg: #1d1c1a; --dim: #6d6a63; --line: #dcd8cf; --link: #2a5db0; }
@media (prefers-color-scheme: dark) { :root { --bg: #161615; --fg: #e9e6df; --dim: #9a968d; --line: #33322f; --link: #8ab4f8; } }
body { margin: 0; background: var(--bg); color: var(--fg); font: 16px/1.6 ui-sans-serif, system-ui, sans-serif; }
main { max-width: 760px; margin: 0 auto; padding: 32px 16px 64px; }
h1 { font-size: 1.6rem; line-height: 1.25; margin: 0 0 12px; }
.head { color: var(--dim); font-size: .9rem; border-bottom: 1px solid var(--line); padding-bottom: 14px; margin-bottom: 20px; }
.head div { margin: 2px 0; } .head b { color: var(--fg); font-weight: 600; }
pre { white-space: pre-wrap; word-wrap: break-word; font: inherit; margin: 0; }
a { color: var(--link); } .dim { color: var(--dim); font-size: .85rem; }
h2 { font-size: .8rem; text-transform: uppercase; letter-spacing: .06em; color: var(--dim); margin: 28px 0 8px; border-top: 1px solid var(--line); padding-top: 16px; }
ul { padding-left: 20px; margin: 0; } li { margin: 3px 0; }
.back { font-size: .85rem; display: inline-block; margin-bottom: 18px; }
</style></head><body><main>
<a class="back" href="${VIEW}/#item/${esc(it.id)}" target="_top">← MoodyBoards</a>
<h1>${esc(it.title)}</h1>
<div class="head"><div><b>${esc(date)}</b></div><div>To: ${esc(m.to || "")}${m.cc ? ` · Cc: ${esc(m.cc)}` : ""}</div>
<div>${esc(it.project || "")}${m.category ? ` · ${esc(m.category)}` : ""}${m.folder ? ` · ${esc(m.folder)}` : ""}</div></div>
<pre>${linkify(esc(it.body || ""))}</pre>
${att ? `<h2>Attachments</h2><ul>${att}</ul>` : ""}
${songs ? `<h2>Linked clips</h2><ul>${songs}</ul>` : ""}
</main></body></html>`;
}
