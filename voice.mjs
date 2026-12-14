// A voice note: a comment he says instead of types. It is an ordinary comment whose text is what was said, with the
// recording kept beside it, so it shows and is delivered everywhere a comment is. Whisper writes it down on this machine
// (transcribe.py); the recording is sent nowhere.
//
// He talks while the clip runs on, so one note can be about several moments. The page sends where the clip was as he
// spoke, and each sentence is kept with the second of the clip it was said over.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { rename, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import * as D from "./db.mjs";
import { invalid } from "./capture.mjs";
import { comment, commentCounts, itemNotes, local, voicePath } from "./review.mjs";

const run = promisify(execFile);
const MAX = 30e6; // ten minutes of speech is about 10 MB
const UV = join(homedir(), ".local/bin/uv");
const script = join(import.meta.dirname, "transcribe.py");
// MOODY_TRANSCRIBE: another program that prints the same JSON (the tests use one).
const [program, ...args] = process.env.MOODY_TRANSCRIBE ? [process.env.MOODY_TRANSCRIBE]
  : [existsSync(UV) ? UV : "uv", "run", "--offline", "-q", "--with", "faster-whisper", "python3", script];

let line = Promise.resolve(); // one at a time: Whisper takes every core it is given
const transcribe = (file) => (line = line.catch(() => {}).then(async () =>
  JSON.parse((await run(program, [...args, file], { timeout: 600000, env: { ...process.env, HF_HUB_OFFLINE: "1" } })).stdout)));

async function form(req) {
  const parts = [];
  let size = 0;
  for await (const p of req) {
    if ((size += p.length) > MAX) throw invalid("That recording is too long.");
    parts.push(p);
  }
  return new Response(Buffer.concat(parts), { headers: { "content-type": req.headers["content-type"] || "" } }).formData()
    .catch(() => { throw invalid("That is not a recording."); });
}

/** Where the clip was, `t` seconds into the recording. The track is [seconds into the recording, second of the clip]. */
const clipAt = (track, t) => track.findLast(([r]) => r <= t)?.[1] ?? track[0]?.[1];

const working = new Map(); // a retry of a note still being written down waits for the same one
async function save(id, item, at, track, sound) {
  if (D.db.prepare("SELECT 1 FROM comments WHERE id=?").get(id)) return; // a retry of one that did arrive
  const file = voicePath(id), raw = file + ".part";
  await writeFile(raw, sound);
  try {
    await run("ffmpeg", ["-y", "-v", "error", "-i", raw, "-vn", "-ac", "1", "-c:a", "aac", "-b:a", "64k", "-f", "ipod", file + ".tmp"], { timeout: 60000 });
    await rename(file + ".tmp", file);
  } catch {
    await unlink(file + ".tmp").catch(() => {});
    throw invalid("That recording would not open.");
  } finally {
    await unlink(raw).catch(() => {});
  }
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  const seconds = Math.round(Number(stdout) * 10) / 10;
  let said;
  try { said = await transcribe(file); } catch (e) { console.error("voice note not written down:", e.message); }
  if (said && !said.length) {
    await unlink(file);
    throw invalid("No words came through. Check that the right microphone is on.");
  }
  // He has said it, so it is kept even if it could not be written down: the agent can still listen.
  const text = said ? said.map(([, words]) => words).join(" ") : "A voice note that could not be written down. Listen to the recording.";
  const moments = said && track.length ? said.map(([t, words]) => ({ at: clipAt(track, t), text: words })) : undefined;
  comment(null, { id, ids: [item], at, text }, { seconds, said: moments });
}

/** POST /api/comments/voice, a form with the sound, the item, and where the clip was. Answers once it is written down. */
export async function voiceRoute(req) {
  local(req);
  const f = await form(req);
  const id = f.get("id"), item = f.get("item"), sound = f.get("sound");
  let track;
  try { track = JSON.parse(f.get("track") || "[]"); } catch {}
  const at = f.has("at") ? Number(f.get("at")) : undefined;
  if (!/^[0-9a-f]{32}$/.test(id) || !D.getItem(item) || typeof sound?.arrayBuffer !== "function" || !sound.size || (at != null && !(at >= 0))
    || !Array.isArray(track) || track.length > 2000 || !track.every((p) => Array.isArray(p) && p.length === 2 && p.every((x) => Number.isFinite(x) && x >= 0)))
    throw invalid("That is not a voice note.");
  const bytes = Buffer.from(await sound.arrayBuffer()); // before the check, so two at once cannot both pass it
  if (!working.has(id)) working.set(id, save(id, item, at, track, bytes).finally(() => working.delete(id)));
  await working.get(id);
  return { item, answer: { counts: commentCounts(), notes: itemNotes(item) } };
}
