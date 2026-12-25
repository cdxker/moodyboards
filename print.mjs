// Board → e-ink PDF for the reMarkable. The page is rendered by headless Chrome from /print/<board>,
// sized to the reMarkable 2 / Paper Pro screen ratio, grayscale-friendly, with full poem and lyric text.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import * as D from "./db.mjs";

const run = promisify(execFile);
const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const day = (ms) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const KIND = { song: "Clip", video: "Video", image: "Image", poem: "Poem", audio: "Audio", email: "Email" };

export function renderPrint(ref) {
  const b = D.findBoard(ref);
  if (!b) return "<h1>No such board</h1>";
  const items = D.deepItems(b.id, { unique: true }); // a project prints everything in its sections
  const cards = items.map((it) => {
    const head = `<div class="k">${KIND[it.kind] || esc(it.kind)}${it.project ? " · " + esc(it.project) : ""} · ${day(it.created_at)}${it.flag === 1 ? " · Pick" : ""}${it.rating ? " · " + "★".repeat(it.rating) : ""}</div>
      <h2>${esc(it.title)}</h2>${it.caption ? `<p class="cap">${esc(it.caption)}</p>` : ""}${it.note ? `<p class="note">${esc(it.note)}</p>` : ""}`;
    const link = it.url ? `<div class="url">${esc(it.url)}</div>` : it.path ? `<div class="url">${esc(it.path.replace(homedir(), "~"))}</div>` : "";
    if (it.kind === "poem" || it.kind === "email") return `<section class="poem">${head}<pre>${esc(it.body || "")}</pre>${link}</section>`;
    if (it.kind === "song") return `<section class="song">${head}${it.meta?.style ? `<div class="style">${esc(it.meta.style)}</div>` : ""}
      <img class="cover" src="/thumb/${it.id}">${it.body ? `<pre>${esc(it.body)}</pre>` : ""}${link}</section>`;
    if (it.kind === "audio") return `<section>${head}<p class="note">♪ Audio mix, play it at moody.localhost</p>${link}</section>`;
    return `<section class="media">${head}<img src="/thumb/${it.id}">${link}</section>`;
  }).join("\n");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(b.name)}</title><style>
  @page { size: 157.8mm 210.4mm; margin: 11mm 10mm; }
  body { font: 11.5pt/1.45 Georgia, "Iowan Old Style", serif; color: #000; margin: 0; filter: grayscale(1); }
  .title { height: 180mm; display: flex; flex-direction: column; justify-content: center; page-break-after: always; }
  .title h1 { font-size: 34pt; margin: 0 0 6mm; letter-spacing: -0.5pt; }
  .title p { font-size: 13pt; margin: 0; } .title .meta { margin-top: 8mm; font: 10pt ui-sans-serif, sans-serif; color: #444; }
  section { page-break-inside: avoid; break-inside: avoid; margin: 0 0 9mm; padding-bottom: 6mm; border-bottom: 0.4pt solid #888; }
  section.poem, section.song { page-break-inside: auto; break-inside: auto; }
  .k { font: 8.5pt ui-sans-serif, sans-serif; text-transform: uppercase; letter-spacing: 0.6pt; color: #333; }
  h2 { font-size: 16pt; margin: 1mm 0 2mm; }
  .cap { font-style: italic; margin: 0 0 2mm; } .note { font: 9.5pt ui-sans-serif, sans-serif; margin: 0 0 2mm; white-space: pre-wrap; }
  .style { font: 9pt ui-sans-serif, sans-serif; color: #333; margin-bottom: 2mm; }
  img { display: block; max-width: 100%; max-height: 150mm; margin: 2mm auto; filter: contrast(1.1); }
  img.cover { max-height: 45mm; float: right; margin: 0 0 3mm 4mm; }
  pre { font: inherit; white-space: pre-wrap; margin: 2mm 0; }
  .url { font: 7.5pt ui-monospace, monospace; color: #555; word-break: break-all; clear: both; }
  </style></head><body>
  <div class="title"><h1>${esc(b.name)}</h1>${b.description ? `<p>${esc(b.description)}</p>` : ""}
  <div class="meta">MoodyBoards · ${items.length} items · printed ${day(Date.now())}</div></div>
  ${cards}</body></html>`;
}

const CHROME = ["google-chrome-stable", "chromium", "google-chrome"];
const RMAPI = [join(homedir(), "go/bin/rmapi"), "/usr/bin/rmapi", join(homedir(), ".local/bin/rmapi")].find(existsSync);

export async function exportBoard(boardId, { send = false, port }) {
  const b = D.findBoard(boardId);
  const items = D.deepItems(b.id, { unique: true }); // a project prints everything in its sections
  // Warm thumbnails so Chrome doesn't print before ffmpeg finishes. A song's cover is a redirect to Suno's CDN with no
  // ffmpeg behind it: don't follow it, or every cover is downloaded once here for nothing and again by Chrome.
  await Promise.all(items.filter((i) => i.kind !== "poem" && i.kind !== "email").map((i) => fetch(`http://127.0.0.1:${port}/thumb/${i.id}`, { redirect: "manual" }).then((r) => r.arrayBuffer()).catch(() => {})));
  const meta = D.listBoards().find((x) => x.id === b.id);
  const file = [...(meta?.path || []), b.name].join(" - ").replace(/[^\w .-]+/g, "").trim() + ".pdf"; // sections named Theme in two projects get two files
  const out = join(D.EXPORT_DIR, file);
  let err;
  for (const bin of CHROME) {
    try {
      await run(bin, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--run-all-compositor-stages-before-draw",
        "--virtual-time-budget=15000", `--print-to-pdf=${out}`, `http://127.0.0.1:${port}/print/${b.id}`], { timeout: 90000 });
      err = null; break;
    } catch (e) { err = e; }
  }
  if (err) throw new Error("PDF render failed: " + err.message);
  const result = { pdf: out, download: `http://moody.localhost/exports/${encodeURIComponent(file)}` };
  if (send) {
    if (!RMAPI) return { ...result, remarkable: "rmapi is not installed; see README → reMarkable" };
    try {
      await run(RMAPI, ["mkdir", "/MoodyBoards"], { timeout: 30000 }).catch(() => {});
      await run(RMAPI, ["put", "--force", out, "/MoodyBoards"], { timeout: 120000 });
      result.remarkable = "sent to /MoodyBoards";
    } catch (e) { result.remarkable = "upload failed: " + (e.stderr || e.message).toString().slice(0, 300); }
  }
  return result;
}
