// MCP over Streamable HTTP (JSON responses only). Lets Claude, Codex and other agents search the
// library, file new creations into the Inbox, and build boards. Agents never like or dislike anything:
// those are Denzell's choices.
import { existsSync, statSync, readFileSync } from "node:fs";
import { resolve, extname, basename } from "node:path";
import * as D from "./db.mjs";
import { itemNotes, spoken, publish, watchBoard } from "./review.mjs";
import { address, compare, postAgentNote, reviewState } from "./audio-review.mjs";
import { shortsFeedback, submitShort } from "./shorts.mjs";
import { reindex } from "./indexer.mjs";
import { exportBoard } from "./print.mjs";

// "email" items come only from the mail sync (mail.mjs), never from a file extension.
const KIND_BY_EXT = { ".mp4": "video", ".mov": "video", ".webm": "video", ".m4v": "video", ".png": "image", ".jpg": "image",
  ".jpeg": "image", ".webp": "image", ".mp3": "audio", ".wav": "audio", ".m4a": "audio", ".flac": "audio", ".txt": "poem", ".md": "poem" };

const slim = (it, port) => ({
  id: it.id, kind: it.kind, title: it.title, project: it.project, created: new Date(it.created_at).toISOString().slice(0, 10),
  rating: it.rating, pick: it.flag === 1, rejected: it.flag === -1, tags: it.tags, path: it.path || undefined, url: it.url || undefined,
  thread: it.thread || undefined, view: `http://moody.localhost/#item/${it.id}`,
  excerpt: it.body ? it.body.slice(0, 160) : undefined,
});

// An empty answer repeats the stop rule, because that is when an agent decides whether to poll again.
const NOTHING_NEW = "Nothing new. If you are only waiting, this check counts, and so did your first: after three in a row with nothing new, stop checking, start no watcher, say you have stopped and end your turn. Pass this after on any later check.";

const TOOLS = [
  { name: "watch_board", description: "Read Denzell's new comments on a MoodyBoard: on its drafts, and on any item the board holds, wherever he wrote them. Each comes with its files, and a spoken one with its recording. Pass the returned after cursor on each poll. Optionally wait up to 25 seconds. Poll between edits while you have work to do. Once you are only waiting, stop after three polls in a row with no new comments, counting your first: no more polling, no background watcher, end your turn. Supply your own local T3 thread UUID only to enable automatic capture of tool media into History.",
    inputSchema: { type: "object", required: ["board"], properties: { board:{type:"string"}, after:{type:"integer",minimum:0}, waitSeconds:{type:"integer",minimum:0,maximum:25}, thread:{type:"string"} } } },
  { name: "publish_result", description: "Publish a playable draft or final to a board, keeping earlier versions. Pass a local media item ID from add_item. For a new take describe changes. For another export set sameTake to the latest take number. addresses: ids of Denzell's critiques (from watch_board or get_review) that this version answers; they are recorded as your claim, which he can confirm or change.",
    inputSchema: { type: "object", required: ["board","id"], properties: { board:{type:"string"}, id:{type:"string"}, stage:{type:"string",enum:["Draft","Final"]},changes:{type:"string"},sameTake:{type:"integer"},
      addresses:{type:"array",items:{type:"string"},maxItems:100}, agent:{type:"string",description:"Your name, needed with addresses"} } } },
  { name: "get_review", description: "The review state of a board's published versions: each version (take, stage, frozen file path), Denzell's timed critiques on drafts with the later version that addresses each (addressedBy.by is human when he decided, agent when it is an agent's claim), agent review notes, his approved master (version, sha256, intact) if any, and whether Signal is installed for comparisons. Read-only. Only Denzell can approve a master; no tool does it.",
    inputSchema: { type: "object", required: ["board"], properties: { board: { type: "string" } } } },
  { name: "post_review_comment", description: "Post a timestamped review note on a published version of a board, attributed to you and shown apart from Denzell's feedback (it is never treated as his comment, does not come back through watch_board, and cannot approve anything). Use it to point out a moment to listen to: at and optional end are seconds into the version. version defaults to the latest. Pass a 32-hex id to make a retry safe.",
    inputSchema: { type: "object", required: ["board", "text", "agent"], properties: { board: { type: "string" }, version: { type: "integer" }, at: { type: "number", minimum: 0 }, end: { type: "number", minimum: 0 },
      text: { type: "string" }, agent: { type: "string", description: "Your name, the same every time, e.g. Claude or Codex" }, thread: { type: "string", description: "Link to your thread" }, id: { type: "string" } } } },
  { name: "mark_addressed", description: "Claim that a later published version addresses one critique (a comment id from watch_board or get_review). It is shown as your claim until Denzell confirms or changes it; you cannot override his decision. Pass version null to withdraw your own claim.",
    inputSchema: { type: "object", required: ["board", "comment", "agent"], properties: { board: { type: "string" }, comment: { type: "string" }, version: { type: ["integer", "null"] }, agent: { type: "string" } } } },
  { name: "compare_versions", description: "How two published versions of a board differ: durations, the gain in dB to add to B to match A's level, and the changed sections (start and end seconds). Uses the Signal command when it is installed (source signal), otherwise a rougher level-only estimate (source estimate).",
    inputSchema: { type: "object", required: ["board", "a", "b"], properties: { board: { type: "string" }, a: { type: "integer", description: "Version A" }, b: { type: "integer", description: "Version B" } } } },
  { name: "submit_short", description: "Put a clip in Denzell's Shorts queue, where he scrolls through agents' work on his phone or between tasks. Watch time, the second he scrolls away, Like, SLOP and his timestamped comments come back as your feedback. Best for something short that stands on its own within its first seconds. Give a path (it is filed in the library too) or an item id. For a new take pass revises with the earlier short's number: it replaces that take if he has not seen it yet. Submit only your best version, not every variant.",
    inputSchema: { type: "object", required: ["agent", "description"], properties: {
      path: { type: "string", description: "Absolute local path to a video, image or audio file, or a .txt/.md poem" }, id: { type: "string", description: "Or an item already in the library" },
      agent: { type: "string", description: "Your name, the same every time, e.g. Grok or Claude" }, title: { type: "string" }, project: { type: "string" },
      description: { type: "string", description: "Required. One or two plain sentences he reads under the clip: what it is, and in a new take what changed" },
      thread: { type: "string", description: "Link to the agent thread that produced it" }, revises: { type: "integer", description: "The short this is a new take of" } } } },
  { name: "shorts_feedback", description: "How Denzell reacted to submitted shorts: a one-line verdict, like or slop, the second he left, share seen, plays to the end, and his comments on that take, each with the second it is pinned to (at_second). A comment he spoke also has the recording, and said: each sentence with the second of the clip it was said over. Treat comments as creative direction and look at the clip at that second first. Filter by short, agent, project or thread. Pass the returned after cursor next time to get only what is new; a short returns again if he comments on it or watches it again. still_waiting lists what he has not got to. He watches when he has time: if nothing new has come after three checks in a row, counting your first, stop, start no background watcher, and end your turn. Feedback stays here until you read it.",
    inputSchema: { type: "object", properties: { short: { type: "integer" }, agent: { type: "string" }, project: { type: "string" }, thread: { type: "string" },
      after: { type: "integer", minimum: 0 }, waitSeconds: { type: "integer", minimum: 0, maximum: 25 } } } },
  { name: "search_items", description: "Search Denzell's library of creations (song clips, videos, images, poems, audio, and the emails his agents sent him with their work). All filters optional. Returns newest first unless sort is given.",
    inputSchema: { type: "object", properties: {
      query: { type: "string", description: "Words matched against title, project, lyrics/poem text, tags, notes, file path" },
      kind: { type: "string", description: "song | video | image | poem | audio | email (comma-separate several). email = an agent's delivery email; its body is the plaintext message" },
      project: { type: "string" }, tag: { type: "string" }, min_rating: { type: "integer" },
      picks_only: { type: "boolean", description: "Only items Denzell liked" }, unseen_only: { type: "boolean", description: "Only items still in the Inbox" },
      board: { type: "string", description: "Board id or name" },
      since: { type: "string", description: "ISO date" }, until: { type: "string", description: "ISO date" },
      sort: { type: "string", enum: ["new", "old", "rating", "added", "random"] }, limit: { type: "integer", default: 30 } } } },
  { name: "get_item", description: "Full record for one item, including full poem/lyrics/email text, which boards it is on, and Denzell's comments on it (newest first; at = seconds into a video or sound).",
    inputSchema: { type: "object", required: ["id"], properties: { id: { type: "string" } } } },
  { name: "add_item", description: "File something you just made for Denzell into MoodyBoards so he can find it again later. Use for every finished video, image, song file, or poem you hand him. It lands in his Inbox. Pass the thread link of the conversation that made it.",
    inputSchema: { type: "object", properties: {
      path: { type: "string", description: "Absolute local file path (video, image, audio, or .txt/.md poem)" },
      url: { type: "string", description: "Remote link instead of a file, e.g. https://suno.com/song/<id>" },
      kind: { type: "string", enum: ["song", "video", "image", "poem", "audio"] },
      title: { type: "string" }, project: { type: "string" }, body: { type: "string", description: "Poem or lyrics text" },
      note: { type: "string", description: "One line on what it is and why it was made" },
      thread: { type: "string", description: "Link to the agent thread that produced it" },
      tags: { type: "array", items: { type: "string" } },
      board: { type: "string", description: "Also add it to this board (created if missing)" } } } },
  { name: "annotate_item", description: "Add tags or a note to an item. Cannot like or dislike; only Denzell does that.",
    inputSchema: { type: "object", required: ["id"], properties: { id: { type: "string" }, tags: { type: "array", items: { type: "string" } },
      note: { type: "string" }, thread: { type: "string" } } } },
  { name: "list_boards", description: "List moodboards as a tree. Boards nest: a project board (like Out of This Skin) holds section boards (Theme, Characters / Drummer, Room, Storyboard, Resources). Each board has parent, path, count (saved directly) and total (including the boards inside it).", inputSchema: { type: "object", properties: {} } },
  { name: "get_selection", description: "Images Denzell selected and shared as a link (moody.nightbrew/s/<id> or moody.localhost/s/<id>), usually examples of what he likes. Returns each item with its file path. Pass the whole link or the id.", inputSchema: { type: "object", required: ["link"], properties: { link: { type: "string" } } } },
  { name: "get_board", description: "One board, the boards inside it, and its items in order. deep=true also returns the items on every board inside it, each once, with the first section it was found in.", inputSchema: { type: "object", required: ["board"], properties: { board: { type: "string", description: "id, name, or a path like \"Out of This Skin / Characters / Siren\"" }, deep: { type: "boolean" } } } },
  { name: "create_board", description: "Create a moodboard, optionally inside another board as a section (returns the existing one if that name is taken there).",
    inputSchema: { type: "object", required: ["name"], properties: { name: { type: "string" }, description: { type: "string" }, parent: { type: "string", description: "Board to put it inside: id, name or path" } } } },
  { name: "move_board", description: "Put a board inside another board (a section of it), or back at the top level with parent omitted. Its items and the boards inside it come along.",
    inputSchema: { type: "object", required: ["board"], properties: { board: { type: "string" }, parent: { type: "string" }, position: { type: "number", description: "0-based place among its new siblings; default last" } } } },
  { name: "save_storyboard", description: "Save a storyboard: an ordered list of panels, each a frame already in the library plus what you wrote for it. Send only the list. Do not draw a contact sheet and do not add the panels one by one: MoodyBoards shows the storyboard as one tile on its project, draws the sheet itself with number, act, seconds, title and note, plays it at your timing, and marks the frames that are new since the storyboard before it. The board becomes exactly this list, so send the whole storyboard each time; to revise a draft, save it again, and for a new draft use a new name (Storyboard 03) so the earlier one stays to compare. Denzell picks panels there and sends them back as a /s/<id> link.",
    inputSchema: { type: "object", required: ["board", "panels"], properties: {
      board: { type: "string", description: "Path of the storyboard, e.g. \"Cyber Realm / Storyboard 03\". Missing boards along the path are created" },
      description: { type: "string", description: "One line on this draft: what changed, what it is for" },
      panels: { type: "array", description: "In story order", items: { type: "object", required: ["id"], properties: {
        id: { type: "string", description: "Item id of the frame (from add_item or search_items)" }, title: { type: "string", description: "A few words: The shot" },
        note: { type: "string", description: "One or two sentences on what happens" }, seconds: { type: "number", description: "Rough length on screen" }, act: { type: "string", description: "Only on the first panel of an act: 2 The shot" } } } } } } },
  { name: "add_to_board", description: "Add items to a board, optionally with a caption. The board can be a path like \"Out of This Skin / Storyboard\"; missing boards along the path are created.",
    inputSchema: { type: "object", required: ["board", "ids"], properties: { board: { type: "string" }, ids: { type: "array", items: { type: "string" } }, caption: { type: "string" } } } },
  { name: "remove_from_board", description: "Remove items from a board. The items stay in the library.",
    inputSchema: { type: "object", required: ["board", "ids"], properties: { board: { type: "string" }, ids: { type: "array", items: { type: "string" } } } } },
  { name: "export_board", description: "Render a board as an e-ink PDF sized for the reMarkable. With send=true, also uploads it to the reMarkable cloud (folder /MoodyBoards).",
    inputSchema: { type: "object", required: ["board"], properties: { board: { type: "string" }, send: { type: "boolean" } } } },
  { name: "reindex", description: "Rescan music-lab, Pictures and Poetry Studio for new creations now, then fetch new agent emails in the background (also runs every 15 minutes).", inputSchema: { type: "object", properties: {} } },
];

export function addItem(a) {
  if (!a.path && !a.url && !a.body) throw new Error("give path, url or body");
  let path = a.path ? resolve(a.path) : null;
  if (path && !existsSync(path)) throw new Error("file not found: " + path);
  const ext = path ? extname(path).toLowerCase() : "";
  const kind = a.kind || KIND_BY_EXT[ext] || (a.url?.includes("suno.com") ? "song" : a.body ? "poem" : null);
  if (!kind) throw new Error("could not tell the kind; pass kind");
  if (!["song", "video", "image", "poem", "audio"].includes(kind)) throw new Error("kind must be song, video, image, poem or audio");
  let body = a.body;
  if (path && kind === "poem" && !body) body = readFileSync(path, "utf8");
  if (kind === "poem" && path && [".txt", ".md"].includes(ext)) path = null; // poem text lives in body
  const clip = a.url?.match(/suno\.com\/song\/([0-9a-f-]{36})/)?.[1];
  const id = clip ? D.hid("suno:" + clip) : D.hid(path ? "file:" + path : "manual:" + (a.url || body));
  const existing = D.getItem(id);
  D.upsertItem({
    id, kind, title: a.title || existing?.title || (path ? basename(path, ext).replace(/[-_]+/g, " ") : (body || a.url).split("\n")[0].slice(0, 60)),
    path: path || existing?.path, url: a.url || existing?.url, audio: kind === "audio" ? path : existing?.audio,
    thumb_url: clip ? `https://cdn2.suno.ai/image_${clip}.jpeg` : existing?.thumb_url, project: a.project || existing?.project,
    source: existing?.source || "manual", body: body ?? existing?.body, meta: existing?.meta, thread: a.thread,
    created_at: existing?.created_at || (path ? statSync(path).mtimeMs : Date.now()),
  });
  const patch = {};
  if (a.thread) patch.thread = a.thread;
  if (a.note) patch.note = existing?.note ? existing.note + "\n" + a.note : a.note;
  if (a.tags) patch.tags = [...new Set([...(existing?.tags || []), ...a.tags])];
  if (!existing) patch.seen = 0;
  D.updateItem(id, patch);
  if (a.board) D.addToBoard(D.ensureBoard(a.board).id, [id]);
  return D.getItem(id);
}

async function callTool(name, a = {}, ctx) {
  const port = ctx.port;
  switch (name) {
    case "watch_board": {
      const board = D.findBoard(a.board);
      if (!board) throw new Error("Board not found");
      const out = await watchBoard(board.id, a);
      return out.comments.length ? out : { ...out, next: NOTHING_NEW };
    }
    case "publish_result": {
      const board = D.findBoard(a.board);
      if (!board) throw new Error("Board not found");
      const claims = a.addresses ?? [];
      if (!Array.isArray(claims) || claims.length > 100) throw new Error("addresses is a list of up to 100 comment ids");
      if (claims.length && !a.agent) throw new Error("Pass agent with addresses");
      const ids = new Set(reviewState(board.id).critiques.map((c) => c.id));
      for (const id of claims) if (!ids.has(id)) throw new Error("Not a critique on this board: " + id);
      const out = await publish(board.id, a.id, a.stage, a.changes, a.sameTake);
      const addressed = [], refused = [];
      for (const id of claims) {
        try { address(board.id, id, out.version, { by: "agent", agent: a.agent }); addressed.push(id); }
        catch (e) { refused.push({ id, reason: e.message }); }
      }
      return claims.length ? { ...out, addressed, ...(refused.length ? { refused } : {}) } : out;
    }
    case "get_review": {
      const board = D.findBoard(a.board);
      if (!board) throw new Error("Board not found");
      return { ...reviewState(board.id), view: `http://moody.localhost/#board/${board.id}` };
    }
    case "post_review_comment": {
      const board = D.findBoard(a.board);
      if (!board) throw new Error("Board not found");
      return postAgentNote(board.id, a);
    }
    case "mark_addressed": {
      const board = D.findBoard(a.board);
      if (!board) throw new Error("Board not found");
      return { comment: a.comment, addressedBy: address(board.id, a.comment, a.version ?? null, { by: "agent", agent: a.agent }) };
    }
    case "compare_versions": {
      const board = D.findBoard(a.board);
      if (!board) throw new Error("Board not found");
      const item = (v) => D.db.prepare("SELECT item FROM results WHERE board=? AND version=?").get(board.id, v)?.item;
      const [x, y] = [item(a.a), item(a.b)];
      if (!x || !y) throw new Error("Unknown version on this board");
      return compare(x, y);
    }
    case "submit_short": { const { note: _, description: __, ...file } = a; return submitShort(a.id || addItem(file).id, a); }
    case "shorts_feedback": { const out = await shortsFeedback(a); return out.feedback.length ? out : { ...out, next: NOTHING_NEW }; }
    case "search_items": {
      const r = D.searchItems({ query: a.query, kind: a.kind, project: a.project, tag: a.tag, min_rating: a.min_rating,
        flag: a.picks_only ? 1 : undefined, unseen: a.unseen_only, board: a.board ? D.findBoard(a.board)?.id || "none" : undefined,
        since: a.since ? Date.parse(a.since) : undefined, until: a.until ? Date.parse(a.until) : undefined, sort: a.sort, limit: a.limit || 30 });
      return { total: r.total, items: r.items.map((i) => slim(i, port)) };
    }
    case "get_item": { const it = D.getItem(a.id); if (!it) throw new Error("no such item"); return { ...slim(it, port), body: it.body, note: it.note, boards: it.boards, meta: it.meta, audio: it.audio || undefined,
      comments: itemNotes(it.id).map((n) => ({ time: new Date(n.time).toISOString(), text: n.text, at: n.at, ...spoken(n.id, n.voice) })) }; }
    case "add_item": return slim(addItem(a), port);
    case "annotate_item": {
      const it = D.getItem(a.id); if (!it) throw new Error("no such item");
      return slim(D.updateItem(a.id, { tags: a.tags ? [...new Set([...it.tags, ...a.tags])] : undefined,
        note: a.note ? (it.note ? it.note + "\n" + a.note : a.note) : undefined, thread: a.thread }), port);
    }
    case "list_boards": return D.listBoards().map((b) => ({ id: b.id, name: b.name, ...(b.kind ? { kind: b.kind } : {}), path: [...b.path, b.name].join(" / "), parent: b.parent_id || null, description: b.description, count: b.count, total: b.total, view: `http://moody.localhost/#board/${b.id}` }));
    case "get_selection": {
      const s = D.getSelection(a.link); if (!s) throw new Error("no such selection");
      return { id: s.id, view: `http://moody.localhost/s/${s.id}`, items: s.items.map((i) => slim(i, port)) };
    }
    case "get_board": {
      const b = D.findBoard(a.board); if (!b) throw new Error("no such board");
      const boards = D.listBoards(), meta = boards.find((x) => x.id === b.id), names = new Map(boards.map((x) => [x.id, x.name]));
      return { id: b.id, name: b.name, ...(b.kind ? { kind: b.kind } : {}), description: b.description, path: [...meta.path, b.name].join(" / "), parent: b.parent_id || null,
        sections: meta.children.map((id) => ({ id, name: names.get(id) })), view: `http://moody.localhost/#board/${b.id}`,
        items: (a.deep ? D.deepItems(b.id, { unique: true, boards }) : D.boardItems(b.id)).map((i) => ({ ...slim(i, port), caption: i.caption, ...(i.panel ? { panel: i.panel } : {}), ...(i.act ? { act: i.act } : {}), ...(i.seconds ? { seconds: i.seconds } : {}), ...(a.deep ? { section: names.get(i.section) } : {}) })) };
    }
    case "create_board": return D.createBoard(a.name, a.description || "", a.parent || null);
    case "move_board": return D.moveBoard(a.board, a.parent || null, a.position);
    case "save_storyboard": { const b = D.saveStoryboard(a.board, a.panels, { description: a.description }); return { id: b.id, name: b.name, panels: b.panels, seconds: b.seconds, new_since_previous: b.fresh.length, previous: b.prev?.name || null, view: `http://moody.localhost/#board/${b.id}` }; }
    case "add_to_board": { const b = D.ensureBoard(a.board); return { board: b.name, added: D.addToBoard(b.id, a.ids, a.caption || "") }; }
    case "remove_from_board": { const b = D.findBoard(a.board); if (!b) throw new Error("no such board"); D.removeFromBoard(b.id, a.ids); return { ok: true }; }
    case "export_board": { const b = D.findBoard(a.board); if (!b) throw new Error("no such board"); return await exportBoard(b.id, { send: !!a.send, port }); }
    case "reindex": return reindex(() => {});
  }
  throw new Error("unknown tool " + name);
}

export async function handleMcp(req, res, ctx) {
  if (req.method !== "POST") { res.writeHead(405, { allow: "POST" }); return res.end(); }
  let raw = ""; for await (const c of req) raw += c;
  let msg; try { msg = JSON.parse(raw); } catch { res.writeHead(400); return res.end(); }
  const one = async (m) => {
    if (m.id === undefined) return null; // notification
    const ok = (result) => ({ jsonrpc: "2.0", id: m.id, result });
    if (m.method === "initialize") return ok({ protocolVersion: m.params?.protocolVersion || "2025-06-18", capabilities: { tools: {} },
      serverInfo: { name: "moodyboards", version: "0.1.0" },
      instructions: "MoodyBoards is Denzell's library of everything he and his agents make. When you finish a video, image, song or poem for him, call add_item with its path or link and the thread link. For something short he can judge at a glance, call submit_short and read his reaction with shorts_feedback. Likes and dislikes are his alone. A link with /s/<id> is a selection of examples he picked: read it with get_selection. Boards nest into projects and sections (e.g. \"Out of This Skin / Characters / Siren\"): file new work into the right section with a path, and check list_boards before making a new top-level board. A storyboard is saved with save_storyboard as a list of panels: never draw a contact sheet for one." });
    if (m.method === "ping") return ok({});
    if (m.method === "tools/list") return ok({ tools: TOOLS });
    if (m.method === "tools/call") {
      try {
        const out = await callTool(m.params.name, m.params.arguments, ctx);
        // Compact: an agent pays for every newline and indent in its context, and the value is the same.
        return ok({ content: [{ type: "text", text: JSON.stringify(out) }] });
      } catch (e) { return ok({ isError: true, content: [{ type: "text", text: String(e.message || e) }] }); }
    }
    return { jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "method not found" } };
  };
  const out = Array.isArray(msg) ? (await Promise.all(msg.map(one))).filter(Boolean) : await one(msg);
  if (!out || (Array.isArray(out) && !out.length)) { res.writeHead(202); return res.end(); }
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify(out));
}
