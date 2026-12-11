// MoodyBoards page: one gallery (Organize = the whole library, and every board), the Moodboards
// list, and a detail view. Every gallery has the same tiles, toolbar (filter, sort) and selection bar.
import { ICON } from "/icons.js?v=12";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s = "") => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const api = async (path, opts = {}) => {
  const r = await fetch("/api" + path, { ...opts, headers: { "content-type": "application/json" }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
  return r.json();
};
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem("moody:" + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem("moody:" + k, JSON.stringify(v)); } catch {} } };
const KIND = { song: "Clip", video: "Video", image: "Image", poem: "Poem", audio: "Audio", email: "Email" };
const KIND_PL = { song: "Clips", video: "Videos", image: "Images", poem: "Poems", audio: "Audio", email: "Emails" };
const kindName = (k, n = 1) => (n === 1 ? KIND : KIND_PL)[k] || k.charAt(0).toUpperCase() + k.slice(1);
const TEXTY = new Set(["poem", "email"]);
const PAGE = 120;

const S = {
  route: "organize", f: { kind: null, project: null, tag: null, query: "" },
  items: [], total: 0, offset: 0, sel: new Set(), anchor: null, focus: null,
  sort: store.get("sort", "new"), bsort: store.get("bsort", "board"), likedOnly: store.get("likedOnly", false), shuffleSeed: 1,
  boards: [], target: store.get("target", null), facets: null, board: null, detail: null,
};
const toast = (msg) => { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 1900); };
const ago = (ms) => {
  const d = (Date.now() - ms) / 1000;
  if (d < 3600) return Math.max(1, Math.round(d / 60)) + "m"; if (d < 86400) return Math.round(d / 3600) + "h";
  if (d < 86400 * 30) return Math.round(d / 86400) + "d"; return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
// ---------- queries ----------
function params(extra = {}) {
  const p = new URLSearchParams({ limit: PAGE });
  const f = S.f;
  if (f.query) p.set("query", f.query); if (f.kind) p.set("kind", f.kind); if (f.project) p.set("project", f.project);
  if (f.tag) p.set("tag", f.tag);
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== null) p.set(k, v);
  return p;
}
async function fetchItems(append) {
  const extra = { sort: S.sort, offset: append ? S.offset : 0 };
  if (S.likedOnly) extra.flag = 1;
  const r = await api("/items?" + params(extra));
  S.offset = (append ? S.offset : 0) + r.items.length;
  S.items = append ? S.items.concat(r.items) : r.items; S.total = r.total;
  if (!append) { S.sel.clear(); S.focus = null; }
}

// ---------- shared tile html ----------
function media(it, mode = "tile") {
  if (it.kind === "poem") return `<div class="poemtile">${mode === "tile" && it.title ? `<b>${esc(it.title.slice(0, 60))}</b>` : ""}${esc((it.body || "").slice(0, 700))}</div>`;
  if (it.kind === "email") return `<div class="mailtile"><b>${esc((it.title || "Email").slice(0, 90))}</b>${esc((it.body || "").slice(0, 360))}</div>`;
  if (it.kind === "audio" && !it.thumb_url) return `<div class="audiotile">${ICON.note}</div>`;
  return `<img loading="lazy" src="/thumb/${it.id}" alt="" onerror="this.outerHTML='<div class=&quot;audiotile&quot;>${ICON.note.replace(/"/g, "&quot;")}</div>'">`;
}
// Small square thumb for collages, strips and the filmstrip: poem text, a note for sound with no art, else the image.
const NOTE_FALLBACK = `<div class=&quot;sound&quot;>${ICON.note.replace(/"/g, "&quot;")}</div>`;
function miniHTML(it, chars = 120) {
  if (it.kind === "poem") return `<div class="ptxt">${esc((it.body || it.title || "").slice(0, chars))}</div>`;
  if (it.kind === "email") return `<div class="ptxt mail">${esc((it.title || it.body || "").slice(0, chars))}</div>`;
  if (it.kind === "audio" && !it.thumb_url) return `<div class="sound">${ICON.note}</div>`;
  return `<img loading="lazy" src="/thumb/${it.id}" alt="" onerror="this.outerHTML='${NOTE_FALLBACK}'">`;
}
// Save bar (board name + Save) is used in the detail panel.
const boardName = (id) => S.boards.find((b) => b.id === id)?.name;
function saveBar(it) {
  const tb = S.target && boardName(S.target) ? S.target : null;
  const saved = tb && (it.board_ids || []).includes(tb);
  return `<div class="savebar"><button class="btn ghost bpick" data-bpick="${it.id}" title="Choose a board"><span>${esc(tb ? boardName(tb) : "Board")}</span>${ICON.caret}</button>
    <button class="btn ${saved ? "on" : "primary"}" data-qsave="${it.id}" title="${saved ? "Saved. Click to remove" : "Save (B)"}">${saved ? "Saved" : "Save"}</button></div>`;
}
// The one tile, used by every gallery: a select circle, a heart, and the title (a caption field on boards).
function tileHTML(it) {
  const onBoard = S.route === "board", on = S.sel.has(it.id);
  const inner = it.kind === "video" ? `<video src="/file/${it.id}" poster="/thumb/${it.id}" muted loop playsinline preload="none"></video>` : media(it);
  const drag = onBoard && S.bsort === "board";
  const kind = it.kind !== "image" ? `<em>${kindName(it.kind)}</em>` : "";
  return `<div class="tile ${on ? "picked" : ""} ${S.focus === it.id ? "sel" : ""}" ${drag ? `draggable="true"` : ""} data-id="${it.id}">${inner}
    <button class="mbtn check start ${on ? "on" : ""}" data-tsel="${it.id}" title="Select (X)" aria-pressed="${on}">${on ? ICON.check : ""}</button>
    <button class="mbtn like end ${it.flag === 1 ? "on" : ""}" data-qlike="${it.id}" title="Like (L)" aria-pressed="${it.flag === 1}">${ICON.heart}</button>
    <div class="cap">${onBoard ? `<input data-cap="${it.id}" value="${esc(it.caption || "")}" placeholder="${esc(it.title || "Untitled")}">` : `<span>${esc(it.title || "Untitled")}</span>`}${kind}</div></div>`;
}

// ---------- the gallery ----------
const SORTS = {
  organize: [["new", "Newest"], ["old", "Oldest"], ["added", "Recently added"], ["random", "Shuffle"]],
  board: [["board", "Board order"], ["new", "Newest"], ["old", "Oldest"], ["random", "Shuffle"]],
};
function renderGalbar() {
  const onBoard = S.route === "board" || S.route === "selection", sort = onBoard ? S.bsort : S.sort;
  const filtered = S.f.query || S.f.kind || S.f.project || S.f.tag;
  $("#galbar").innerHTML = `<span class="gcount">${S.route === "selection" ? "Shared selection · " : ""}${S.total.toLocaleString()} ${S.total === 1 ? "item" : "items"}</span>
    ${S.route === "selection" ? `<button class="btn" id="copySelLink">${ICON.ext}<span>Copy link</span></button>` : ""}
    <button class="btn ${S.likedOnly ? "on" : ""}" id="likedOnly" aria-pressed="${S.likedOnly}">${ICON.heart}<span>Liked</span></button>
    <button class="btn ${filtered || !$("#filters").classList.contains("hidden") ? "on" : ""}" id="filterBtn">${ICON.filter}<span>Filter</span></button>
    <label class="select"><span>Sort</span><select id="sort">${SORTS[onBoard ? "board" : "organize"].map(([v, l]) => `<option value="${v}" ${v === sort ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    ${sort === "random" ? `<button class="btn" id="reshuffle">${ICON.shuffle}<span>Shuffle again</span></button>` : ""}`;
}
function renderSel() {
  const n = S.sel.size, bar = $("#selBar");
  $("#gallery").classList.toggle("selecting", n > 0);
  bar.classList.toggle("hidden", !n);
  if (n) bar.innerHTML = `<b>${n} selected</b><button class="btn sm" data-bact="like">${ICON.heart}Like</button><button class="btn sm" data-bact="save">${ICON.board}Save to board</button><button class="btn sm" data-bact="link" title="Copy one link to these items for an agent">${ICON.ext}Copy link</button>${S.route === "board" ? `<button class="btn sm danger" data-bact="remove">Remove from board</button>` : ""}<button class="btn sm ghost" data-bact="all">Select all</button><button class="btn sm on" data-bact="clear">Done</button>`;
}
function emptyText() {
  if (S.f.query || S.f.kind || S.f.project || S.f.tag || S.likedOnly) return "Nothing matches. Turn off Liked or clear a filter chip in the search bar.";
  if (S.route === "board") return "Nothing saved here yet. In Organize, tap the circle on anything, then Save to board. Agents can fill it too.";
  return "Nothing here yet.";
}
function paintGallery() {
  renderGalbar();
  for (const id of [...S.sel]) if (!S.items.some((i) => i.id === id)) S.sel.delete(id);
  $("#gallery").innerHTML = S.items.map(tileHTML).join("");
  $("#galEmpty").textContent = emptyText();
  $("#galEmpty").classList.toggle("hidden", S.items.length > 0);
  renderSel();
}
async function renderOrganize(append = false) {
  $("#bhead").classList.add("hidden");
  await fetchItems(append);
  paintGallery();
  $("#more").innerHTML = S.offset < S.total && S.sort !== "random" ? `<button class="btn" id="loadMore">Show more</button>` : "";
}
// Boards load whole; filters, Liked and sort run here so they behave the same as in Organize.
let boardData = null;
function boardView(items) {
  const f = S.f, terms = (f.query || "").toLowerCase().split(/\s+/).filter(Boolean);
  let out = items.filter((it) => it.flag >= 0 && (!S.likedOnly || it.flag === 1) && (!f.kind || it.kind === f.kind) && (!f.project || it.project === f.project) && (!f.tag || it.tags.includes(f.tag))
    && terms.every((t) => `${it.title} ${it.project || ""} ${it.body || ""} ${it.tags.join(" ")} ${it.caption || ""}`.toLowerCase().includes(t)));
  if (S.bsort === "new") out.sort((a, b) => b.created_at - a.created_at);
  if (S.bsort === "old") out.sort((a, b) => a.created_at - b.created_at);
  if (S.bsort === "random") { const h = (id) => { let x = S.shuffleSeed; for (const ch of id) x = (x * 31 + ch.charCodeAt(0)) % 1000003; return x; }; out.sort((a, b) => h(a.id) - h(b.id)); }
  return out;
}
// ---------- shared selections (/s/<id>): one link to many items, for agents ----------
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); }
  catch { const ta = Object.assign(document.createElement("textarea"), { value: t }); document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
}
async function copySelection(ids) {
  const r = await api("/selections", { method: "POST", body: { ids } });
  await copyText(`${location.origin}/s/${r.id}`);
  toast(`Link copied · ${r.count} ${r.count === 1 ? "item" : "items"}`);
}
let selData = null;
async function renderSelection(id) {
  if (!selData || selData.id !== id) selData = await api("/selections/" + id).catch(() => ({ id, items: [] }));
  $("#bhead").classList.add("hidden");
  S.items = boardView(selData.items); S.total = S.items.length;
  paintGallery();
  $("#more").innerHTML = "";
}
async function renderBoard(id) {
  boardData = await api("/boards/" + id); S.board = boardData.id;
  $("#bhead").classList.remove("hidden");
  $("#boardName").value = boardData.name; $("#boardDesc").value = boardData.description;
  $("#boardStatus").textContent = "";
  for (const it of boardData.items) it.board_ids = it.board_ids || [boardData.id];
  S.items = boardView(boardData.items); S.total = S.items.length;
  paintGallery();
  $("#more").innerHTML = "";
  loadBoards();
}

function collage(items) {
  const three = items.slice(0, 3);
  return `<div class="col">${three.map((it) => `<div>${miniHTML(it, 240)}</div>`).join("")}${"<div></div>".repeat(Math.max(0, 3 - three.length))}</div>`;
}
async function renderBoards() {
  await loadBoards();
  const full = await Promise.all(S.boards.map((b) => api("/boards/" + b.id)));
  $("#boardGrid").innerHTML = full.map((b) => `<div class="bcard" data-board="${b.id}">${collage(b.items)}
    <div class="bm"><b>${esc(b.name)}</b><span>${b.items.length} saved · ${ago(b.updated_at)}</span></div>${b.description ? `<div class="desc">${esc(b.description)}</div>` : ""}</div>`).join("");
}

// ---------- detail ----------
async function openDetail(id) {
  if (!id) return;
  S.detail = id; S.focus = id;
  const it = await api("/items/" + id);
  if (S.detail !== id) return;
  detailBoards = it.boards.map((b) => b.id);
  $("#detail").classList.remove("hidden");
  if (!it.seen) { api("/items/" + id, { method: "PATCH", body: { seen: 1 } }); const l = S.items.find((x) => x.id === id); if (l) l.seen = 1; loadFacets(); }
  const blur = !TEXTY.has(it.kind) && !(it.kind === "audio" && !it.thumb_url) ? `<div class="blur" style="background-image:url('/thumb/${it.id}')"></div>` : "";
  let stage;
  if (it.kind === "video") stage = `<video src="/file/${it.id}" poster="/thumb/${it.id}" controls autoplay playsinline></video>`;
  else if (it.kind === "image") stage = `<img src="/file/${it.id}" alt="">`;
  else if (it.kind === "poem") stage = `<div class="poembig">${esc(it.body || "")}</div>`;
  else if (it.kind === "email") stage = `<iframe class="mailbig" src="/email/${it.id}" title="${esc(it.title || "Email")}"></iframe>`;
  else if (it.kind === "song") stage = `<div class="songbig"><img src="/thumb/${it.id}" alt="">${it.audio ? `<audio src="/audio/${it.id}" controls preload="none"></audio>` : `<a class="btn" href="${esc(it.url)}" target="_blank" rel="noopener">Listen on Suno</a>`}</div>`;
  else stage = `<div class="audiobig">${ICON.note}<audio src="/file/${it.id}" controls preload="none"></audio></div>`;
  $("#dstage").innerHTML = blur + stage;
  // Keys pressed inside the email frame still close and step the detail view.
  const frame = $("#dstage iframe");
  if (frame) frame.addEventListener("load", () => { try { frame.contentWindow.addEventListener("keydown", (ev) => { if (["Escape", "ArrowLeft", "ArrowRight"].includes(ev.key)) document.dispatchEvent(new KeyboardEvent("keydown", { key: ev.key })); }); } catch {} });
  const links = [
    it.url ? `<a class="ibtn sm" href="${esc(it.url)}" target="_blank" rel="noopener" title="${it.url.includes("suno") ? "Open on Suno" : it.url.includes("poetry") ? "Open in Poetry Studio" : "Open link"}">${ICON.ext}</a>` : "",
    it.thread ? `<a class="ibtn sm" href="${esc(it.thread)}" title="Thread that made it">${ICON.thread}</a>` : "",
    it.path ? `<a class="ibtn sm" href="/file/${it.id}" download title="Download file">${ICON.dl}</a>` : "",
  ].join("");
  const body = it.kind === "song" ? it.body : it.kind === "poem" ? null : it.note ? null : null;
  const style = it.kind === "song" && it.meta?.style ? it.meta.style.split(/,\s*/).filter(Boolean).slice(0, 10) : [];
  $("#dpanel").innerHTML = `
    <div class="dsave"><button class="ibtn filled like ${it.flag === 1 ? "on" : ""}" data-dflag="1" title="Like (L)" aria-pressed="${it.flag === 1}">${ICON.heart}</button><button class="ibtn filled ${it.flag === -1 ? "on" : ""}" data-dflag="-1" title="Dislike (D)" aria-pressed="${it.flag === -1}">${ICON.down}</button>
      <span class="sp"></span>${saveBar({ ...it, board_ids: it.boards.map((b) => b.id) })}</div>
    <div class="dh"><b>${kindName(it.kind)}</b><span class="age">${ago(it.created_at)}</span><span class="icons">${links}</span></div>
    <h2>${esc(it.title || "Untitled")}</h2>
    <div class="proj">${it.project ? `<a href="#" data-goproject="${esc(it.project)}">${esc(it.project)}</a> · ` : ""}${new Date(it.created_at).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}</div>
    ${body ? `<div class="body">${esc(body)}</div>` : ""}
    ${style.length || it.tags.length ? `<div class="tags">${style.map((s) => `<span class="tag">${esc(s)}</span>`).join("")}${it.tags.map((t) => `<span class="tag accent">#${esc(t)}<button data-untag="${esc(t)}" aria-label="Remove tag">×</button></span>`).join("")}</div>` : ""}
    <textarea class="field" id="noteIn" placeholder="Note to future you: why this one matters">${esc(it.note)}</textarea>
    <div class="acts">
      <h4>Saved to</h4>
      <div class="tags">${it.boards.map((b) => `<span class="tag"><a href="#board/${b.id}">${esc(b.name)}</a><button data-dunboard="${b.id}" title="Remove from ${esc(b.name)}" aria-label="Remove from board">×</button></span>`).join("") || `<span class="muted">No board yet</span>`}</div>
      <h4>Tags</h4><input class="field sm" id="tagIn" placeholder="Add a tag and press Enter">
      ${it.path ? `<div class="path">${esc(it.path)}</div>` : ""}
    </div>`;
  // filmstrip of neighbours
  const idx = S.items.findIndex((x) => x.id === id);
  const lo = Math.max(0, idx - 12), near = S.items.slice(lo, idx + 13);
  $("#dfilm").innerHTML = near.map((n) => `<button data-film="${n.id}" class="${n.id === id ? "on" : ""}">${miniHTML(n, 90)}</button>`).join("");
  $("#dfilm .on")?.scrollIntoView({ block: "center" });
  if (location.hash !== "#item/" + id) history.replaceState(null, "", location.hash.startsWith("#item/") ? "#item/" + id : location.hash);
}
function closeDetail() { if (!S.detail) return; S.detail = null; $("#detail").classList.add("hidden"); $("#dstage").innerHTML = ""; if (location.hash.startsWith("#item/")) history.replaceState(null, "", S.route === "selection" ? location.pathname : "#" + S.route + (S.route === "board" ? "/" + S.board : "")); refreshMarks(); }
function stepDetail(d) { const i = S.items.findIndex((x) => x.id === S.detail); const n = S.items[i + d]; if (n) openDetail(n.id); }

// ---------- edits ----------
const targetIds = () => S.detail ? [S.detail] : S.sel.size ? [...S.sel] : S.focus ? [S.focus] : [];
async function patch(ids, body) {
  if (!ids.length) return;
  await Promise.all(ids.map((id) => api("/items/" + id, { method: "PATCH", body })));
  for (const id of ids) { const it = S.items.find((x) => x.id === id); if (it) Object.assign(it, body); }
  if (S.detail) openDetail(S.detail);
  if ("flag" in body && (body.flag === -1 || (S.likedOnly && body.flag === 0)) && !S.detail) { // gone from this view
    S.items = S.items.filter((x) => !ids.includes(x.id)); ids.forEach((id) => S.sel.delete(id)); S.total = Math.max(0, S.total - ids.length); paintGallery();
  } else refreshMarks();
  if ("flag" in body) loadFacets();
  const what = "flag" in body ? ({ 1: "Liked", "-1": "Disliked, hidden from your library", 0: "Cleared" })[body.flag] : null;
  if (what) toast(ids.length > 1 ? `${what} · ${ids.length} items` : what);
}
function refreshMarks() {
  for (const el of $$("#gallery .tile")) { const it = S.items.find((x) => x.id === el.dataset.id); if (it) { const n = document.createElement("div"); n.innerHTML = tileHTML(it); el.replaceWith(n.firstElementChild); } }
  $("#gallery").classList.toggle("selecting", S.sel.size > 0);
}
// Save, like Pinterest: the Save button uses the last board you saved to; the board name opens the picker.
function setTarget(id) { S.target = id; store.set("target", id); }
async function saveTo(boardId, ids, { toggle = false } = {}) {
  if (!ids.length) return;
  let remove = false;
  if (toggle) {
    const board = await api("/boards/" + boardId); const have = new Set(board.items.map((i) => i.id));
    remove = ids.every((id) => have.has(id));
  }
  await api(`/boards/${boardId}/items`, { method: remove ? "DELETE" : "POST", body: { ids } });
  for (const id of ids) { const it = S.items.find((x) => x.id === id); if (it) { const set = new Set(it.board_ids || []); remove ? set.delete(boardId) : set.add(boardId); it.board_ids = [...set]; } }
  setTarget(boardId);
  await loadBoards(); refreshMarks(); if (S.detail) openDetail(S.detail);
  toast(`${remove ? "Removed from" : "Saved to"} ${boardName(boardId) || "board"}${ids.length > 1 ? ` · ${ids.length} items` : ""}`);
}
async function quickSave(ids) {
  if (S.target && boardName(S.target)) return saveTo(S.target, ids, { toggle: true });
  openPicker(null, ids);
}
// Board picker popover
let pickerIds = [];
function openPicker(anchor, ids) {
  pickerIds = ids;
  const pk = $("#picker");
  pk.innerHTML = `<div class="pkh">Save to board</div><input class="field sm" id="pkSearch" placeholder="Search boards" autocomplete="off"><div class="pklist" id="pkList"></div>
    <button class="pkrow pknew" data-pknew><span class="pkcov">${ICON.plus}</span><span class="pkname">Create board</span></button>`;
  renderPickerList("");
  pk.classList.remove("hidden");
  const r = anchor ? anchor.getBoundingClientRect() : { left: innerWidth / 2 - 150, bottom: innerHeight / 3, top: innerHeight / 3 };
  const w = 300, h = Math.min(pk.offsetHeight, innerHeight - 24);
  let left = Math.min(Math.max(12, r.left), innerWidth - w - 12);
  let top = r.bottom + 6; if (top + h > innerHeight - 12) top = Math.max(12, r.top - h - 6);
  Object.assign(pk.style, { left: left + "px", top: top + "px" });
  setTimeout(() => $("#pkSearch")?.focus(), 0);
}
function renderPickerList(q) {
  const ids = new Set(pickerIds.length === 1 ? (S.detail === pickerIds[0] ? detailBoards : S.items.find((x) => x.id === pickerIds[0])?.board_ids || []) : []);
  const list = S.boards.filter((b) => b.name.toLowerCase().includes(q.toLowerCase()));
  $("#pkList").innerHTML = list.map((b) => `<button class="pkrow" data-pkboard="${b.id}"><span class="pkcov">${b.cover_id ? `<img src="/thumb/${b.cover_id}" alt="" onerror="this.remove()">` : ""}</span><span class="pkname">${esc(b.name)}</span>${ids.has(b.id) ? `<span class="pksaved">Saved</span>` : `<span class="btn sm primary">Save</span>`}</button>`).join("")
    || `<p class="muted" style="font-size:13px;padding:8px 10px">No board called that yet.</p>`;
}
function closePicker() { $("#picker").classList.add("hidden"); pickerIds = []; }
let detailBoards = [];

// ---------- chrome: facets, boards, filters ----------
async function loadFacets() {
  S.facets = await api("/facets");
  for (const el of $$("[data-count]")) el.textContent = S.facets[el.dataset.count] || "";
  renderFilters();
}
async function loadBoards() {
  S.boards = await api("/boards");
  if (S.target && !S.boards.some((b) => b.id === S.target)) { S.target = null; store.set("target", null); }
  $("#boardNav").innerHTML = S.boards.map((b) => `<a class="nav ${S.route === "board" && S.board === b.id ? "on" : ""}" href="#board/${b.id}"><span class="dot ${S.target === b.id ? "target" : ""}" title="${S.target === b.id ? "Last board you saved to (B saves here)" : ""}"></span><span class="bn">${esc(b.name)}</span><span class="n">${b.count}</span></a>`).join("")
    || `<p class="muted" style="font-size:12.5px;padding:0 12px">None yet</p>`;
}
function renderFilters() {
  const f = S.f, fc = S.facets; if (!fc) return;
  $("#fKind").innerHTML = `<button data-fkind="" class="${!f.kind ? "on" : ""}">All</button>` + fc.kinds.map((x) => x.kind).sort((a, b) => ["song", "video", "image", "poem", "audio", "email"].indexOf(a) - ["song", "video", "image", "poem", "audio", "email"].indexOf(b)).map((k) => `<button data-fkind="${k}" class="${f.kind === k ? "on" : ""}">${kindName(k, 2)}</button>`).join("");
  const q = $("#projectFilter").value.toLowerCase();
  $("#projects").innerHTML = fc.projects.filter((p) => p.project.toLowerCase().includes(q)).map((p) => `<button data-fproject="${esc(p.project)}" class="${f.project === p.project ? "on" : ""}">${esc(p.project)}<span>${p.n}</span></button>`).join("");
  $("#tags").innerHTML = fc.tags.map((t) => `<button data-ftag="${esc(t.tag)}" class="${f.tag === t.tag ? "on" : ""}">#${esc(t.tag)}</button>`).join("") || `<span class="muted" style="font-size:13px">Tags you add show up here.</span>`;
  const chips = [];
  if (f.kind) chips.push(["kind", kindName(f.kind, 2)]);
  if (f.project) chips.push(["project", f.project]); if (f.tag) chips.push(["tag", "#" + f.tag]);
  $("#chips").innerHTML = chips.map(([k, l]) => `<span class="chip">${esc(l)}<button data-unf="${k}" aria-label="Remove filter">${ICON.x}</button></span>`).join("");
  $("#filterBtn")?.classList.toggle("on", !$("#filters").classList.contains("hidden") || chips.length > 0);
}
function setFilter(k, v) { S.f[k] = v; $("#main").scrollTop = 0; renderFilters(); if (S.route === "boards") location.hash = "organize"; else render(); }

// ---------- routing ----------
const VIEW = { organize: "v-gallery", board: "v-gallery", boards: "v-boards", selection: "v-gallery" };
const selPath = () => location.pathname.match(/^\/s\/([0-9a-f]+)/)?.[1];
async function render(append = false) {
  for (const v of new Set(Object.values(VIEW))) $("#" + v).classList.toggle("hidden", v !== VIEW[S.route]);
  $$(".side nav > .nav").forEach((a) => a.classList.toggle("on", a.dataset.route === S.route || (S.route === "board" && a.dataset.route === "boards")));
  if (S.route === "organize") await renderOrganize(append);
  else if (S.route === "boards") await renderBoards();
  else if (S.route === "board") await renderBoard(S.board);
  else if (S.route === "selection") await renderSelection(S.selection);
}
async function route() {
  let [head, arg] = location.hash.slice(1).split("/");
  if (!head && selPath()) { head = "selection"; arg = selPath(); }
  if (head === "item" && arg) { if (!S.items.length) { S.route = selPath() ? "selection" : "organize"; S.selection = selPath(); await render(); } if (!S.items.some((x) => x.id === arg)) { const it = await api("/items/" + arg).catch(() => null); if (it) S.items.unshift(it); } openDetail(arg); return; }
  closeDetail();
  const next = VIEW[head] ? head : "organize"; // old links (explore, timeline, inbox, picks, rediscover) land in Organize
  if (next !== S.route || (next === "board" && arg !== S.board)) S.sel.clear();
  S.route = next;
  if (head === "board") S.board = arg;
  if (head === "selection") S.selection = arg;
  else if (selPath()) history.replaceState(null, "", "/" + location.hash); // left the shared page
  $("#main").scrollTop = 0;
  await render();
}

// ---------- events ----------
document.addEventListener("click", async (e) => {
  const t = e.target, c = (s) => t.closest(s);
  if (c("#picker")) {
    if (c("[data-pkboard]")) { const ids = pickerIds; closePicker(); return saveTo(c("[data-pkboard]").dataset.pkboard, ids); }
    if (c("[data-pknew]")) { const ids = pickerIds; const name = prompt("Name the new board", $("#pkSearch")?.value || ""); if (!name) return; closePicker(); const b = await api("/boards", { method: "POST", body: { name } }); await loadBoards(); return saveTo(b.id, ids); }
    return;
  }
  if (!$("#picker").classList.contains("hidden")) { closePicker(); if (!c("[data-bpick]")) return; }
  if (c("[data-bpick]")) { e.stopPropagation(); const id = c("[data-bpick]").dataset.bpick; return openPicker(c("[data-bpick]"), [id]); }
  if (c("[data-qsave]")) { e.stopPropagation(); return quickSave([c("[data-qsave]").dataset.qsave]); }
  if (c("[data-qlike]") || c("[data-qdislike]")) { e.stopPropagation(); const el = c("[data-qlike]") || c("[data-qdislike]"); const id = el.dataset.qlike || el.dataset.qdislike; const f = el.dataset.qlike ? 1 : -1; const it = S.items.find((x) => x.id === id); return patch([id], { flag: it?.flag === f ? 0 : f }); }
  if (c("[data-tsel]")) { e.stopPropagation(); return toggleSel(c("[data-tsel]").dataset.tsel, e.shiftKey); }
  if (c("#gallery.selecting .tile") && !c("input,.cap input,[data-qlike]")) return toggleSel(c(".tile").dataset.id, e.shiftKey);
  if (c("[data-bact]")) {
    const a = c("[data-bact]").dataset.bact, ids = [...S.sel];
    if (a === "clear") { S.sel.clear(); refreshMarks(); return renderSel(); }
    if (a === "all") { S.items.forEach((x) => S.sel.add(x.id)); refreshMarks(); return renderSel(); }
    if (a === "like") return patch(ids, { flag: 1 });
    if (a === "save") return openPicker(c("[data-bact]"), ids);
    if (a === "link") return copySelection(ids);
    if (a === "remove") { await api(`/boards/${S.board}/items`, { method: "DELETE", body: { ids } }); S.sel.clear(); toast(`Removed ${ids.length} from ${boardData.name}`); return renderBoard(S.board); }
  }
  if (c("#copySelLink")) return copyText(location.origin + location.pathname).then(() => toast("Link copied"));
  if (c("#likedOnly")) { S.likedOnly = !S.likedOnly; store.set("likedOnly", S.likedOnly); $("#main").scrollTop = 0; return render(); }
  if (c("#filterBtn")) { $("#filters").classList.toggle("hidden"); renderFilters(); return renderGalbar(); }
  if (c("#reshuffle")) { S.shuffleSeed++; $("#main").scrollTop = 0; return render(); }
  if (c(".tile") && !c("input,video[controls],audio")) { S.focus = c(".tile").dataset.id; return openDetail(S.focus); }
  if (c("[data-film]")) return openDetail(c("[data-film]").dataset.film);
  if (c("#dclose")) return closeDetail();
  if (c("[data-dflag]")) { const f = Number(c("[data-dflag]").dataset.dflag); const it = await api("/items/" + S.detail); return patch([S.detail], { flag: it.flag === f ? 0 : f }); }
  if (c("[data-untag]")) { const it = await api("/items/" + S.detail); await patch([S.detail], { tags: it.tags.filter((x) => x !== c("[data-untag]").dataset.untag) }); return loadFacets(); }
  if (c("[data-dunboard]")) { const bid = c("[data-dunboard]").dataset.dunboard; await api(`/boards/${bid}/items`, { method: "DELETE", body: { ids: [S.detail] } }); const it = S.items.find((x) => x.id === S.detail); if (it) it.board_ids = (it.board_ids || []).filter((x) => x !== bid); loadBoards(); return openDetail(S.detail); }
  if (c("[data-goproject]")) { e.preventDefault(); const p = c("[data-goproject]").dataset.goproject; closeDetail(); S.f.project = p; renderFilters(); if (S.route === "organize") return render(); location.hash = "organize"; return; }
  if (c("[data-fkind]")) return setFilter("kind", c("[data-fkind]").dataset.fkind || null);
  if (c("[data-fproject]")) { const p = c("[data-fproject]").dataset.fproject; return setFilter("project", S.f.project === p ? null : p); }
  if (c("[data-ftag]")) { const g = c("[data-ftag]").dataset.ftag; return setFilter("tag", S.f.tag === g ? null : g); }
  if (c("[data-unf]")) { const k = c("[data-unf]").dataset.unf; return setFilter(k, null); }
  if (c("#loadMore")) return renderOrganize(true);
  if (c(".bcard")) { location.hash = "board/" + c(".bcard").dataset.board; return; }
  if (c("#newBoard")) { const name = prompt("Name the new board"); if (!name) return; const b = await api("/boards", { method: "POST", body: { name } }); setTarget(b.id); location.hash = "board/" + b.id; return; }
  if (c("#boardDelete")) { if (!confirm(`Delete “${boardData.name}”? The work stays in your library.`)) return; await api("/boards/" + S.board, { method: "DELETE" }); location.hash = "boards"; return; }
  if (c("#boardPdf") || c("#boardSend")) {
    const send = !!c("#boardSend");
    $("#boardStatus").textContent = send ? "Making the PDF and sending it to the reMarkable…" : "Making the PDF…";
    try { const r = await api(`/boards/${S.board}/export`, { method: "POST", body: { send } });
      $("#boardStatus").innerHTML = `<a href="${esc(r.download.replace("http://moody.localhost", ""))}" target="_blank">${esc(r.pdf.split("/").pop())}</a>${r.remarkable ? " · " + esc(r.remarkable) : ""}`;
    } catch (err) { $("#boardStatus").textContent = "Export failed: " + err.message; }
    return;
  }
  if (c("#reindex")) { toast("Rescanning…"); const r = await api("/reindex", { method: "POST" }); toast(`${r.found.toLocaleString()} items`); loadFacets(); return render(); }
  if (c("#theme")) {
    const dark = getComputedStyle(document.documentElement).colorScheme === "dark";
    document.documentElement.dataset.theme = dark ? "light" : "dark"; store.set("theme", dark ? "light" : "dark"); themeLabel(); return;
  }
  if (c("#sideToggle")) return toggleSide();
  if (c("#keysBtn")) return $("#keys").classList.remove("hidden");
  if (c("#keysClose") || t.id === "keys") return $("#keys").classList.add("hidden");
});
function toggleSel(id, range) {
  const ids = S.items.map((x) => x.id);
  if (range && S.anchor && ids.includes(S.anchor)) { const [a, b] = [ids.indexOf(S.anchor), ids.indexOf(id)].sort((x, y) => x - y); ids.slice(a, b + 1).forEach((x) => S.sel.add(x)); }
  else { S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); S.anchor = id; }
  refreshMarks(); renderSel();
}
document.addEventListener("change", (e) => {
  if (e.target.id === "sort") { if (S.route === "board" || S.route === "selection") { S.bsort = e.target.value; store.set("bsort", S.bsort); } else { S.sort = e.target.value; store.set("sort", S.sort); } $("#main").scrollTop = 0; render(); }
  if (e.target.dataset.cap) api(`/boards/${S.board}/caption`, { method: "PUT", body: { id: e.target.dataset.cap, caption: e.target.value } });
});
document.addEventListener("focusout", (e) => { if (e.target.id === "noteIn" && S.detail) api("/items/" + S.detail, { method: "PATCH", body: { note: e.target.value } }); });
$("#boardName").addEventListener("change", async (e) => { await api("/boards/" + S.board, { method: "PATCH", body: { name: e.target.value } }); loadBoards(); });
$("#boardDesc").addEventListener("change", (e) => api("/boards/" + S.board, { method: "PATCH", body: { description: e.target.value } }));
let searchT;
$("#search").addEventListener("input", (e) => { clearTimeout(searchT); searchT = setTimeout(() => { S.f.query = e.target.value.trim(); $("#main").scrollTop = 0; if (S.route === "boards") location.hash = "organize"; else render(); }, 230); });
$("#projectFilter").addEventListener("input", renderFilters);
document.addEventListener("input", (e) => { if (e.target.id === "pkSearch") renderPickerList(e.target.value); });
$("#size").addEventListener("input", (e) => { document.documentElement.style.setProperty("--cell", e.target.value + "px"); store.set("size", e.target.value); });
// hover-play videos
$("#gallery").addEventListener("mouseover", (e) => { const v = e.target.closest(".tile")?.querySelector("video"); if (v && v.paused) v.play().catch(() => {}); });
$("#gallery").addEventListener("mouseout", (e) => { const tile = e.target.closest(".tile"); if (tile && !tile.contains(e.relatedTarget)) tile.querySelector("video")?.pause(); });
// drag to reorder a board
let dragId = null;
$("#gallery").addEventListener("dragstart", (e) => { if (S.route !== "board" || S.bsort !== "board") return; const tl = e.target.closest(".tile"); if (!tl) return; dragId = tl.dataset.id; tl.classList.add("dragging"); });
$("#gallery").addEventListener("dragover", (e) => { if (!dragId) return; e.preventDefault(); $$("#gallery .over").forEach((x) => x.classList.remove("over")); e.target.closest(".tile")?.classList.add("over"); });
$("#gallery").addEventListener("drop", async (e) => {
  if (!dragId) return; e.preventDefault(); const over = e.target.closest(".tile"); $$("#gallery .tile").forEach((x) => x.classList.remove("over", "dragging"));
  if (!over || over.dataset.id === dragId) { dragId = null; return; }
  const all = boardData.items.map((i) => i.id), from = all.indexOf(dragId);
  const ids = all.filter((i) => i !== dragId), to = ids.indexOf(over.dataset.id);
  ids.splice(from < all.indexOf(over.dataset.id) ? to + 1 : to, 0, dragId); // land where the target was
  dragId = null; await api(`/boards/${S.board}/order`, { method: "PUT", body: { ids } }); renderBoard(S.board);
});
$("#gallery").addEventListener("dragend", () => { dragId = null; $$("#gallery .tile").forEach((x) => x.classList.remove("over", "dragging")); });

function moveFocus(d) {
  const ids = S.items.map((x) => x.id); if (!ids.length) return;
  let i = ids.indexOf(S.focus); i = i < 0 ? 0 : Math.max(0, Math.min(ids.length - 1, i + d));
  S.focus = ids[i];
  $$("#gallery .tile.sel").forEach((el) => el.classList.remove("sel")); const el = $(`#gallery .tile[data-id="${S.focus}"]`); el?.classList.add("sel"); el?.scrollIntoView({ block: "nearest" });
}
document.addEventListener("keydown", async (e) => {
  if (e.target.closest?.("input,textarea,select")) {
    if (e.key === "Enter" && e.target.id === "tagIn" && e.target.value.trim()) { const it = await api("/items/" + S.detail); await patch([S.detail], { tags: [...it.tags, e.target.value.trim()] }); loadFacets(); setTimeout(() => $("#tagIn")?.focus(), 50); }
    if (e.target.id === "pkSearch" && e.key === "Enter") { e.preventDefault(); $("#pkList [data-pkboard]")?.click(); return; }
    if (e.target.id === "pkSearch" && e.key === "Escape") return closePicker();
    if (e.key === "Escape") e.target.blur();
    return;
  }
  if (!$("#picker").classList.contains("hidden") && e.key === "Escape") return closePicker();
  if (!$("#keys").classList.contains("hidden")) { if (e.key === "Escape") $("#keys").classList.add("hidden"); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) { if (e.key === "a" && VIEW[S.route] === "v-gallery" && !S.detail) { e.preventDefault(); S.items.forEach((x) => S.sel.add(x.id)); refreshMarks(); renderSel(); } return; }
  const k = e.key, ids = targetIds();
  if (k === "/") { e.preventDefault(); return $("#search").focus(); }
  if (k === "?") return $("#keys").classList.remove("hidden");
  if (k === "[") return toggleSide();
  if (S.route === "boards" && !S.detail) return;
  const lower = k.toLowerCase();
  if (lower === "x" && !S.detail && S.focus) return toggleSel(S.focus, false);
  if (lower === "l" || lower === "p") return patch(ids, { flag: 1 });
  if (lower === "d") return patch(ids, { flag: -1 });
  if (lower === "u") return patch(ids, { flag: 0 });
  if (lower === "b") return ids.length && quickSave(ids);
  if (lower === "s") return ids.length && openPicker(null, ids);
  if (S.detail) {
    if (k === "ArrowRight" || k === "ArrowDown" || k === "j") { e.preventDefault(); return stepDetail(1); }
    if (k === "ArrowLeft" || k === "ArrowUp" || k === "k") { e.preventDefault(); return stepDetail(-1); }
    if (k === "Escape" || lower === "g") return closeDetail();
    return;
  }
  if (k === "ArrowRight") { e.preventDefault(); return moveFocus(1); }
  if (k === "ArrowLeft") { e.preventDefault(); return moveFocus(-1); }
  if (k === "ArrowDown") { e.preventDefault(); return moveFocus(1); }
  if (k === "ArrowUp") { e.preventDefault(); return moveFocus(-1); }
  if ((k === "Enter" || k === " " || lower === "e") && S.focus) { e.preventDefault(); return openDetail(S.focus); }
  if (k === "Escape") { if (S.sel.size) { S.sel.clear(); refreshMarks(); return renderSel(); } $("#filters").classList.add("hidden"); renderFilters(); if (VIEW[S.route] === "v-gallery") renderGalbar(); }
});
window.addEventListener("hashchange", route);
function toggleSide() { const hid = document.documentElement.classList.toggle("noside"); store.set("sideHidden", hid); $("#sideToggle").title = hid ? "Show sidebar ([)" : "Hide sidebar ([)"; }
function themeLabel() { $("#themeLabel").textContent = getComputedStyle(document.documentElement).colorScheme === "dark" ? "Light Mode" : "Dark Mode"; }

// ---------- boot ----------
document.documentElement.style.setProperty("--cell", store.get("size", 290) + "px");
$("#size").value = store.get("size", 290);
themeLabel();
await Promise.all([loadFacets(), loadBoards()]);
await route();
