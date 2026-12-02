// MoodyBoards page. Library (Lightroom grid + loupe + keyboard culling), Timeline (every week of work),
// Boards (Midjourney-style moodboards that export to the reMarkable).
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const api = async (path, opts = {}) => {
  const r = await fetch("/api" + path, { ...opts, headers: { "content-type": "application/json" }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
  return r.json();
};
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem("moody:" + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem("moody:" + k, JSON.stringify(v)); } catch {} } };
const KIND = { song: "Clip", video: "Video", image: "Image", poem: "Poem", audio: "Audio" };
const KIND_PL = { song: "Clips", video: "Videos", image: "Images", poem: "Poems", audio: "Audio" };
const COLORS = ["red", "yellow", "green", "blue", "purple"];
const day = (ms) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const PAGE = 240;

const S = {
  view: "all", kind: null, project: null, tag: null, board: null, minRating: 0, sort: "new", query: "",
  items: [], total: 0, sel: new Set(), anchor: null, focus: null, loupe: false,
  boards: [], target: store.get("target", null), facets: null, module: "library",
};

function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 1800); }

// ---------- data ----------
function queryParams(offset = 0) {
  const p = new URLSearchParams({ limit: PAGE, offset, sort: S.sort });
  if (S.query) p.set("query", S.query);
  if (S.kind) p.set("kind", S.kind);
  if (S.project) p.set("project", S.project);
  if (S.tag) p.set("tag", S.tag);
  if (S.minRating) p.set("min_rating", S.minRating);
  if (S.view === "inbox") p.set("unseen", 1);
  if (S.view === "picks") p.set("flag", 1);
  if (S.view === "rejected") p.set("flag", -1);
  if (S.view === "rediscover") { p.set("sort", "random"); p.set("until", Date.now() - 30 * 864e5); p.set("flag", 0); }
  return p;
}
async function loadItems(append = false) {
  const r = await api("/items?" + queryParams(append ? S.items.length : 0));
  S.items = append ? S.items.concat(r.items) : r.items;
  S.total = r.total;
  if (!append) { S.sel.clear(); S.focus = S.items[0]?.id || null; if (S.focus) S.sel.add(S.focus); }
  renderGrid(); renderCrumbs(); renderDetail();
}
async function loadFacets() {
  S.facets = await api("/facets");
  for (const el of $$("[data-count]")) el.textContent = S.facets[el.dataset.count] ?? "";
  $("#kinds").innerHTML = ["song", "video", "image", "poem", "audio"].map((k) => {
    const n = S.facets.kinds.find((x) => x.kind === k)?.n; if (!n) return "";
    return `<a class="nav ${S.kind === k ? "on" : ""}" data-kind="${k}">${KIND_PL[k]} <span>${n}</span></a>`;
  }).join("");
  renderProjects();
  $("#tags").innerHTML = S.facets.tags.map((t) => `<a data-tag="${esc(t.tag)}" class="${S.tag === t.tag ? "on" : ""}">${esc(t.tag)}</a>`).join("") || `<span class="hint">Tags you add show up here.</span>`;
  $("#tagGroup").classList.toggle("hidden", false);
}
function renderProjects() {
  const f = $("#projectFilter").value.toLowerCase();
  $("#projects").innerHTML = (S.facets?.projects || []).filter((p) => p.project.toLowerCase().includes(f))
    .map((p) => `<a class="nav ${S.project === p.project ? "on" : ""}" data-project="${esc(p.project)}">${esc(p.project)} <span>${p.n}</span></a>`).join("");
}
async function loadBoards() {
  S.boards = await api("/boards");
  if (S.target && !S.boards.some((b) => b.id === S.target)) { S.target = null; store.set("target", null); }
  $("#boardNav").innerHTML = S.boards.map((b) => `<a class="nav ${S.board === b.id && S.module === "board" ? "on" : ""}" href="#board/${b.id}">
    <span style="color:inherit;font-size:13px">${S.target === b.id ? '<b class="target">●</b>' : ""}${esc(b.name)}</span><span>${b.count}</span></a>`).join("")
    || `<p class="hint">No boards yet.</p>`;
}

// ---------- rendering: grid ----------
function thumbHTML(it, opts = {}) {
  const badge = `<span class="badge">${KIND[it.kind]}</span>`;
  const isNew = !it.seen && !opts.noNew ? `<span class="new" title="In your Inbox"></span>` : "";
  if (it.kind === "poem") return `<div class="thumb poem">${badge}${esc((it.body || "").slice(0, 420))}</div>`;
  if (it.kind === "audio" && !it.thumb_url) return `<div class="thumb">${badge}${isNew}<span style="font-size:32px;color:#555">♪</span></div>`;
  return `<div class="thumb">${badge}${isNew}<img loading="lazy" src="/thumb/${it.id}" alt="" onerror="this.replaceWith(Object.assign(document.createElement('span'),{textContent:'♪',style:'font-size:32px;color:#555'}))"></div>`;
}
function cellHTML(it) {
  const flag = it.flag === 1 ? `<span class="flag pick">Pick</span>` : it.flag === -1 ? `<span class="flag reject">✕</span>` : "";
  return `<div class="cell ${S.sel.has(it.id) ? "sel" : ""} ${it.flag === -1 && S.view !== "rejected" ? "dim" : ""}" data-id="${it.id}" tabindex="-1">
    ${thumbHTML(it)}${flag}
    <div class="meta ${it.color ? "c-" + it.color : ""}"><div class="t" title="${esc(it.title)}">${esc(it.title || "Untitled")}</div>
    <div class="s"><span class="p">${esc(it.project || "")}</span><span class="stars">${"★".repeat(it.rating)}</span></div></div></div>`;
}
function renderGrid() {
  $("#grid").innerHTML = S.items.map(cellHTML).join("") || `<p class="empty" style="padding:30px 4px">${S.view === "inbox" ? "Inbox is empty. New work agents file lands here." : "Nothing matches."}</p>`;
  $("#more").innerHTML = S.items.length < S.total ? `<button class="ghost" id="loadMore">Show more (${S.total - S.items.length} left)</button>` : S.total ? `${S.total} items` : "";
  $("#markSeen").classList.toggle("hidden", S.view !== "inbox" || !S.items.length);
}
function updateCell(id) {
  const it = S.items.find((x) => x.id === id); const el = $(`.cell[data-id="${id}"]`);
  if (it && el) el.outerHTML = cellHTML(it);
}
function renderCrumbs() {
  const v = { all: "All work", inbox: "Inbox", picks: "Picks", rediscover: "Rediscover · older than a month, shuffled", rejected: "Rejected" }[S.view];
  const bits = [`<b>${v}</b>`];
  if (S.kind) bits.push(KIND_PL[S.kind]);
  if (S.project) bits.push(esc(S.project));
  if (S.tag) bits.push("#" + esc(S.tag));
  if (S.query) bits.push(`“${esc(S.query)}”`);
  $("#crumbs").innerHTML = bits.join(" › ") + ` · ${S.total}` + (S.kind || S.project || S.tag ? ` <a href="#" id="clearF" style="color:var(--accent);margin-left:6px">clear</a>` : "");
  $$("#left .nav[data-view]").forEach((a) => a.classList.toggle("on", a.dataset.view === S.view && S.module === "library"));
  $("#minRating").innerHTML = [1, 2, 3, 4, 5].map((n) => `<i data-r="${n}" class="${n <= S.minRating ? "on" : ""}">★</i>`).join("");
}

// ---------- rendering: detail panel ----------
function previewHTML(it, big = false) {
  if (it.kind === "video") return `<video src="/file/${it.id}" controls preload="metadata" poster="/thumb/${it.id}"></video>`;
  if (it.kind === "image") return `<img src="/file/${it.id}" alt="">`;
  if (it.kind === "poem") return big ? `<div class="ptxt">${esc(it.body || "")}</div>` : esc(it.body || "");
  if (it.kind === "song") {
    const audio = it.audio ? `<audio src="/audio/${it.id}" controls preload="none"></audio>` : "";
    if (big) return `<div class="songbig"><div><img src="/thumb/${it.id}" alt="">${audio}</div>${it.body ? `<div class="lyrics">${esc(it.body)}</div>` : ""}</div>`;
    return `<img src="/thumb/${it.id}" alt="">${audio}`;
  }
  if (it.kind === "audio") return `<audio src="/${it.path ? "file" : "audio"}/${it.id}" controls preload="none"></audio>`;
  return "";
}
async function renderDetail() {
  const box = $("#detail");
  if (S.sel.size > 1) {
    box.innerHTML = `<h2>${S.sel.size} selected</h2><p class="multi">Keys work on all of them: <kbd>1</kbd>–<kbd>5</kbd> rate, <kbd>P</kbd> pick, <kbd>X</kbd> reject, <kbd>U</kbd> clear flag, <kbd>6</kbd>–<kbd>0</kbd> color, <kbd>B</kbd> target board.</p>
      <div class="row"><select id="addBoardSel"><option value="">Add to board…</option>${S.boards.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join("")}<option value="__new">New board…</option></select></div>
      <div class="row"><input type="text" id="bulkTag" placeholder="Add a tag to all, press Enter"></div>`;
    return;
  }
  const id = S.focus; if (!id) { box.innerHTML = `<p class="empty">Select something to see it here.</p>`; return; }
  const it = await api("/items/" + id);
  if (S.focus !== id) return;
  if (!it.seen) { api("/items/" + id, { method: "PATCH", body: { seen: 1 } }); const l = S.items.find((x) => x.id === id); if (l) l.seen = 1; }
  const links = [
    it.url ? `<a href="${esc(it.url)}" target="_blank" rel="noopener">${it.url.includes("suno.com") ? "Open on Suno" : it.url.includes("poetry") ? "Open in Poetry Studio" : "Open link"} ↗</a>` : "",
    it.thread ? `<a href="${esc(it.thread)}">Thread that made it ↗</a>` : "",
    it.path ? `<a href="/file/${it.id}" target="_blank">Open file ↗</a>` : "",
  ].join("");
  box.innerHTML = `
    <div class="preview ${it.kind === "poem" ? "poem" : ""}">${previewHTML(it)}</div>
    <h2>${esc(it.title || "Untitled")}</h2>
    <div class="sub">${KIND[it.kind]}${it.project ? ` · <a href="#" data-goproject="${esc(it.project)}">${esc(it.project)}</a>` : ""} · ${day(it.created_at)}</div>
    <div class="row"><span class="k">Rating</span><span class="rate">${[1, 2, 3, 4, 5].map((n) => `<i data-rate="${n}" class="${n <= it.rating ? "on" : ""}">★</i>`).join("")}</span></div>
    <div class="row"><span class="k">Flag</span><span class="flagbtns">
      <button class="ghost pick ${it.flag === 1 ? "on" : ""}" data-flag="1">Pick <kbd>P</kbd></button>
      <button class="ghost reject ${it.flag === -1 ? "on" : ""}" data-flag="-1">Reject <kbd>X</kbd></button></span></div>
    <div class="row"><span class="k">Color</span><span class="colors"><i class="none ${!it.color ? "on" : ""}" data-color="" title="None"></i>${COLORS.map((c) => `<i data-color="${c}" class="${it.color === c ? "on" : ""}" style="background:var(--${c})" title="${c}"></i>`).join("")}</span></div>
    <div class="row"><span class="k">Boards</span><span>${it.boards.map((b) => `<span class="pill"><a href="#board/${b.id}">${esc(b.name)}</a><button data-unboard="${b.id}" title="Remove from board">×</button></span>`).join("")}
      <select id="addBoardSel"><option value="">Add to…</option>${S.boards.filter((b) => !it.boards.some((x) => x.id === b.id)).map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join("")}<option value="__new">New board…</option></select></span></div>
    <div class="row"><span class="k">Tags</span><span style="flex:1">${it.tags.map((t) => `<span class="pill">${esc(t)}<button data-untag="${esc(t)}">×</button></span>`).join("")}
      <input type="text" id="tagIn" placeholder="add tag, Enter"></span></div>
    <div class="row" style="display:block"><textarea id="noteIn" placeholder="Note to future you: why this one matters">${esc(it.note)}</textarea></div>
    <div class="links">${links}</div>
    ${it.kind === "song" && it.meta?.style ? `<div class="row"><span class="k">Style</span><span class="path" style="flex:1">${esc(it.meta.style)}</span></div>` : ""}
    ${it.kind === "song" && it.body ? `<div class="lyrics">${esc(it.body)}</div>` : ""}
    ${it.path ? `<p class="path">${esc(it.path)}</p>` : ""}`;
  $("#right").dataset.item = id;
}

// ---------- editing ----------
async function patch(ids, body) {
  await Promise.all(ids.map((id) => api("/items/" + id, { method: "PATCH", body })));
  for (const id of ids) { const it = S.items.find((x) => x.id === id); if (it) Object.assign(it, body, body.tags ? {} : {}); updateCell(id); }
  if (S.module === "library") renderDetail();
  if ("flag" in body) loadFacets();
}
const selIds = () => (S.sel.size ? [...S.sel] : S.focus ? [S.focus] : []);
async function toggleTarget() {
  if (!S.target) { toast("No target board yet. Open a board and click “Set as target”."); return; }
  const ids = selIds(); if (!ids.length) return;
  const board = await api("/boards/" + S.target);
  const inIt = new Set(board.items.map((i) => i.id));
  const allIn = ids.every((id) => inIt.has(id));
  if (allIn) await api(`/boards/${S.target}/items`, { method: "DELETE", body: { ids } });
  else await api(`/boards/${S.target}/items`, { method: "POST", body: { ids } });
  toast(`${allIn ? "Removed from" : "Added to"} ${board.name}`);
  loadBoards(); renderDetail();
}
async function addToBoard(boardId, ids) {
  if (boardId === "__new") {
    const name = prompt("Name the new board"); if (!name) return;
    boardId = (await api("/boards", { method: "POST", body: { name } })).id;
  }
  const r = await api(`/boards/${boardId}/items`, { method: "POST", body: { ids } });
  await loadBoards();
  toast(`Added ${r.added} to ${S.boards.find((b) => b.id === boardId)?.name}`);
  renderDetail();
}

// ---------- selection & loupe ----------
function select(id, e) {
  const ids = S.items.map((x) => x.id);
  if (e?.shiftKey && S.anchor) {
    const [a, b] = [ids.indexOf(S.anchor), ids.indexOf(id)].sort((x, y) => x - y);
    S.sel = new Set(ids.slice(a, b + 1));
  } else if (e?.metaKey || e?.ctrlKey) {
    S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); S.anchor = id;
  } else { S.sel = new Set([id]); S.anchor = id; }
  S.focus = id;
  $$(".cell").forEach((c) => c.classList.toggle("sel", S.sel.has(c.dataset.id)));
  $(`.cell[data-id="${id}"]`)?.scrollIntoView({ block: "nearest" });
  renderDetail();
  if (S.loupe) renderLoupe();
}
function move(delta) {
  const ids = S.items.map((x) => x.id); if (!ids.length) return;
  let i = ids.indexOf(S.focus) + delta;
  if (i >= ids.length && S.items.length < S.total) { loadItems(true); return; }
  i = Math.max(0, Math.min(ids.length - 1, i));
  select(ids[i]);
}
function colsPerRow() { const g = $("#grid"); return Math.max(1, getComputedStyle(g).gridTemplateColumns.split(" ").length); }
async function renderLoupe() {
  const it = await api("/items/" + S.focus);
  $("#loupeStage").innerHTML = previewHTML(it, true);
  const v = $("#loupeStage video"); if (v) v.autoplay = true;
  $("#loupeBar").innerHTML = `<b>${esc(it.title)}</b><span>${KIND[it.kind]} · ${esc(it.project || "")} · ${day(it.created_at)}</span>
    <span class="stars">${"★".repeat(it.rating)}</span>${it.flag === 1 ? "<span>Pick</span>" : it.flag === -1 ? "<span style='color:var(--reject)'>Rejected</span>" : ""}
    <span style="margin-left:auto">${S.items.findIndex((x) => x.id === it.id) + 1} / ${S.total} · <kbd>←</kbd><kbd>→</kbd> move · <kbd>1</kbd>–<kbd>5</kbd> rate · <kbd>P</kbd>/<kbd>X</kbd> · <kbd>Esc</kbd> grid</span>`;
}
function openLoupe() { if (!S.focus) return; S.loupe = true; $("#loupe").classList.remove("hidden"); renderLoupe(); }
function closeLoupe() { S.loupe = false; $("#loupe").classList.add("hidden"); $("#loupeStage").innerHTML = ""; }

// ---------- timeline ----------
async function renderTimeline() {
  const rows = await api("/timeline");
  const weeks = new Map();
  for (const r of rows) { if (!weeks.has(r.wk)) weeks.set(r.wk, { start: r.start, counts: {} }); const w = weeks.get(r.wk); w.counts[r.kind] = r.n; w.start = Math.min(w.start, r.start); }
  $("#weeks").innerHTML = [...weeks.entries()].map(([wk, w]) => {
    const d = new Date(w.start); const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7)); mon.setHours(0, 0, 0, 0);
    const counts = Object.entries(w.counts).map(([k, n]) => `${n} ${n === 1 ? KIND[k].toLowerCase() : KIND_PL[k].toLowerCase()}`).join(" · ");
    return `<div class="week" data-from="${mon.getTime()}" data-to="${mon.getTime() + 7 * 864e5}"><h2>Week of ${mon.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</h2>
      <div class="counts">${counts}</div><div class="strip"></div></div>`;
  }).join("");
  const io = new IntersectionObserver((ents) => ents.forEach(async (e) => {
    if (!e.isIntersecting) return; io.unobserve(e.target);
    const w = e.target; const sort = "rating";
    const r = await api(`/items?since=${w.dataset.from}&until=${w.dataset.to}&limit=80&sort=${sort}`);
    w.querySelector(".strip").innerHTML = r.items.map(cellHTML).join("");
    w._items = r.items;
  }), { rootMargin: "400px" });
  $$(".week").forEach((w) => io.observe(w));
}

// ---------- boards ----------
function collageHTML(items) {
  const four = items.slice(0, 3);
  return `<div class="collage">${four.map((it) => it.kind === "poem" ? `<div class="ptxt">${esc((it.body || "").slice(0, 200))}</div>` : `<div><img loading="lazy" src="/thumb/${it.id}" alt=""></div>`).join("")}${"<div></div>".repeat(Math.max(0, 3 - four.length))}</div>`;
}
async function renderBoards() {
  await loadBoards();
  const full = await Promise.all(S.boards.map((b) => api("/boards/" + b.id)));
  $("#boardGrid").innerHTML = full.map((b) => `<div class="bcard" data-board="${b.id}">${collageHTML(b.items)}<div class="bm"><b>${esc(b.name)}</b>
    <div>${b.items.length} items${S.target === b.id ? " · target" : ""}${b.description ? " · " + esc(b.description) : ""}</div></div></div>`).join("")
    || `<p class="empty" style="padding:0">No boards yet. A board gathers work around one feeling: a song, a period, a project. Make one, then press <kbd>B</kbd> in the Library to add to it.</p>`;
}
let boardData = null;
function boardCardHTML(it) {
  let body;
  if (it.kind === "poem") body = `<div class="ptxt">${esc(it.body || "")}</div>`;
  else if (it.kind === "song") body = `<div class="songc"><img src="/thumb/${it.id}" alt=""><div><div style="color:#eee">${esc(it.title)}</div><div class="path">${esc(it.meta?.style || "").slice(0, 90)}</div>
    ${it.audio ? `<audio src="/audio/${it.id}" controls preload="none" style="width:100%;margin-top:6px"></audio>` : `<a href="${esc(it.url)}" target="_blank" style="color:var(--accent)">Open on Suno ↗</a>`}</div></div>`;
  else if (it.kind === "video") body = `<video src="/file/${it.id}" poster="/thumb/${it.id}" muted loop preload="none" playsinline></video>`;
  else if (it.kind === "audio") body = `<div class="songc"><audio src="/file/${it.id}" controls preload="none" style="width:100%"></audio></div>`;
  else body = `<img loading="lazy" src="/thumb/${it.id}" alt="">`;
  return `<div class="mcard" draggable="true" data-id="${it.id}">${body}<button class="rm" data-rm="${it.id}" title="Remove from board">×</button>
    <div class="cap"><div class="t">${esc(it.title)}${it.flag === 1 ? " · Pick" : ""}</div><input data-cap="${it.id}" value="${esc(it.caption)}" placeholder="caption"></div></div>`;
}
async function renderBoard(id) {
  boardData = await api("/boards/" + id);
  S.board = boardData.id;
  $("#boardName").value = boardData.name;
  $("#boardDesc").value = boardData.description;
  $("#boardTarget").textContent = S.target === boardData.id ? "● Target board" : "Set as target";
  $("#boardItems").innerHTML = boardData.items.map(boardCardHTML).join("");
  $("#boardEmpty").classList.toggle("hidden", boardData.items.length > 0);
  $("#boardStatus").textContent = "";
  loadBoards();
}

// ---------- routing ----------
function show(mod) {
  S.module = mod;
  for (const m of ["library", "timeline", "boards", "board"]) $("#" + m).classList.toggle("hidden", m !== mod);
  $$(".modules a").forEach((a) => a.classList.toggle("on", a.dataset.mod === (mod === "board" ? "boards" : mod)));
}
async function route() {
  const [head, arg] = location.hash.slice(1).split("/");
  if (head === "timeline") { show("timeline"); renderTimeline(); }
  else if (head === "boards") { show("boards"); renderBoards(); }
  else if (head === "board" && arg) { show("board"); renderBoard(arg); }
  else if (head === "item" && arg) {
    show("library"); S.view = "all"; S.kind = S.project = S.tag = null; S.query = ""; $("#search").value = "";
    await loadItems();
    if (!S.items.some((x) => x.id === arg)) { const it = await api("/items/" + arg).catch(() => null); if (it) { S.items.unshift(it); renderGrid(); } }
    select(arg);
  } else { show("library"); if (!S.items.length) loadItems(); }
}

// ---------- events ----------
document.addEventListener("click", async (e) => {
  const t = e.target;
  const cell = t.closest(".cell");
  if (cell && !t.closest("a")) {
    if (S.module === "timeline") {
      const w = cell.closest(".week"); S.items = w._items || []; S.total = S.items.length; S.focus = cell.dataset.id; S.sel = new Set([S.focus]); openLoupe(); return;
    }
    select(cell.dataset.id, e); return;
  }
  const nav = t.closest("[data-view]");
  if (nav) { e.preventDefault(); S.view = nav.dataset.view; if (location.hash && !location.hash.startsWith("#library")) location.hash = "library"; show("library"); loadItems(); return; }
  if (t.closest("[data-kind]")) { const k = t.closest("[data-kind]").dataset.kind; S.kind = S.kind === k ? null : k; show("library"); if (location.hash !== "#library") history.replaceState(null, "", "#library"); loadFacets(); loadItems(); return; }
  if (t.closest("[data-project]")) { const p = t.closest("[data-project]").dataset.project; S.project = S.project === p ? null : p; show("library"); history.replaceState(null, "", "#library"); renderProjects(); loadItems(); return; }
  if (t.closest("[data-goproject]")) { e.preventDefault(); S.project = t.closest("[data-goproject]").dataset.goproject; S.view = "all"; renderProjects(); loadItems(); return; }
  if (t.closest("[data-tag]")) { const g = t.closest("[data-tag]").dataset.tag; S.tag = S.tag === g ? null : g; show("library"); history.replaceState(null, "", "#library"); loadFacets(); loadItems(); return; }
  if (t.id === "clearF") { e.preventDefault(); S.kind = S.project = S.tag = null; loadFacets(); loadItems(); return; }
  if (t.dataset.r) { const r = Number(t.dataset.r); S.minRating = S.minRating === r ? 0 : r; loadItems(); return; }
  if (t.dataset.rate) { const r = Number(t.dataset.rate); const it = S.items.find((x) => x.id === S.focus); patch([S.focus], { rating: it?.rating === r ? 0 : r }); return; }
  if (t.closest("[data-flag]")) { const f = Number(t.closest("[data-flag]").dataset.flag); const it = S.items.find((x) => x.id === S.focus); patch([S.focus], { flag: it?.flag === f ? 0 : f }); return; }
  if (t.dataset.color !== undefined && t.closest(".colors")) { patch([S.focus], { color: t.dataset.color || null }); return; }
  if (t.dataset.untag) { const it = await api("/items/" + S.focus); patch([S.focus], { tags: it.tags.filter((x) => x !== t.dataset.untag) }); loadFacets(); return; }
  if (t.dataset.unboard) { await api(`/boards/${t.dataset.unboard}/items`, { method: "DELETE", body: { ids: [S.focus] } }); loadBoards(); renderDetail(); return; }
  if (t.id === "loadMore") { loadItems(true); return; }
  if (t.id === "markSeen") { await api("/items/seen", { method: "POST", body: { ids: S.items.map((x) => x.id) } }); toast("Inbox cleared"); loadFacets(); loadItems(); return; }
  if (t.closest(".bcard")) { location.hash = "board/" + t.closest(".bcard").dataset.board; return; }
  if (t.id === "newBoard" || t.id === "newBoard2") {
    const name = prompt("Name the new board"); if (!name) return;
    const b = await api("/boards", { method: "POST", body: { name } });
    S.target = b.id; store.set("target", b.id); location.hash = "board/" + b.id; return;
  }
  if (t.id === "boardTarget") { S.target = S.target === S.board ? null : S.board; store.set("target", S.target); renderBoard(S.board); return; }
  if (t.id === "boardDelete") { if (!confirm(`Delete the board “${boardData.name}”? The work in it stays in the Library.`)) return; await api("/boards/" + S.board, { method: "DELETE" }); location.hash = "boards"; return; }
  if (t.id === "boardPdf" || t.id === "boardSend") {
    const send = t.id === "boardSend";
    $("#boardStatus").textContent = send ? "Rendering the PDF and sending it to the reMarkable…" : "Rendering the PDF…";
    try {
      const r = await api(`/boards/${S.board}/export`, { method: "POST", body: { send } });
      $("#boardStatus").innerHTML = `PDF ready: <a href="${r.download.replace("http://moody.localhost", "")}" target="_blank" style="text-decoration:underline">${esc(r.pdf.split("/").pop())}</a>${r.remarkable ? " · reMarkable: " + esc(r.remarkable) : ""}`;
    } catch (err) { $("#boardStatus").textContent = "Export failed: " + err.message; }
    return;
  }
  if (t.dataset.rm) { await api(`/boards/${S.board}/items`, { method: "DELETE", body: { ids: [t.dataset.rm] } }); renderBoard(S.board); return; }
  const mc = t.closest(".mcard");
  if (mc && !t.closest("input,audio,a,button")) {
    const v = mc.querySelector("video"); if (v && t === v) { v.paused ? v.play() : v.pause(); return; }
    S.items = boardData.items; S.total = S.items.length; S.focus = mc.dataset.id; S.sel = new Set([S.focus]); openLoupe();
  }
});
document.addEventListener("dblclick", (e) => { if (e.target.closest(".cell") && S.module === "library") openLoupe(); });
document.addEventListener("change", async (e) => {
  if (e.target.id === "addBoardSel" && e.target.value) addToBoard(e.target.value, selIds());
  if (e.target.id === "sort") { S.sort = e.target.value; loadItems(); }
});
document.addEventListener("keydown", async (e) => {
  const typing = e.target.closest?.("input,textarea,select");
  if (typing) {
    if (e.key === "Enter" && e.target.id === "tagIn" && e.target.value.trim()) {
      const it = await api("/items/" + S.focus); await patch([S.focus], { tags: [...it.tags, e.target.value.trim()] }); loadFacets(); $("#tagIn")?.focus();
    }
    if (e.key === "Enter" && e.target.id === "bulkTag" && e.target.value.trim()) {
      const tag = e.target.value.trim();
      for (const id of selIds()) { const it = await api("/items/" + id); await api("/items/" + id, { method: "PATCH", body: { tags: [...it.tags, tag] } }); }
      toast(`Tagged ${S.sel.size} with ${tag}`); loadFacets(); e.target.value = "";
    }
    if (e.key === "Escape") e.target.blur();
    return;
  }
  if (S.module !== "library" && !S.loupe) return;
  const k = e.key;
  if (e.metaKey || e.ctrlKey) { if (k === "a" && S.module === "library") { e.preventDefault(); S.sel = new Set(S.items.map((x) => x.id)); $$(".cell").forEach((c) => c.classList.add("sel")); renderDetail(); } return; }
  const ids = selIds();
  if (k >= "0" && k <= "5" && !(k === "0" && false)) { if (k === "0") return patch(ids, { rating: 0 }); return patch(ids, { rating: Number(k) }); }
  if (k >= "6" && k <= "9") return patch(ids, { color: COLORS[Number(k) - 6] });
  const map = {
    p: () => patch(ids, { flag: 1 }), x: () => patch(ids, { flag: -1 }), u: () => patch(ids, { flag: 0 }), b: toggleTarget,
    ArrowRight: () => move(1), ArrowLeft: () => move(-1), ArrowDown: () => move(S.loupe ? 1 : colsPerRow()), ArrowUp: () => move(S.loupe ? -1 : -colsPerRow()),
    e: openLoupe, Enter: openLoupe, " ": () => (S.loupe ? closeLoupe() : openLoupe()), Escape: closeLoupe, g: closeLoupe,
  };
  const fn = map[k] || map[k.toLowerCase?.()];
  if (fn) { e.preventDefault(); fn(); if (S.loupe && "pxu12345".includes(k.toLowerCase())) setTimeout(renderLoupe, 120); }
});
let searchT;
$("#search").addEventListener("input", (e) => { clearTimeout(searchT); searchT = setTimeout(() => { S.query = e.target.value.trim(); show("library"); if (location.hash && location.hash !== "#library") history.replaceState(null, "", "#library"); loadItems(); }, 220); });
$("#projectFilter").addEventListener("input", renderProjects);
$("#size").addEventListener("input", (e) => { document.documentElement.style.setProperty("--cell", e.target.value + "px"); store.set("size", e.target.value); });
$("#reindex").addEventListener("click", async () => { toast("Rescanning…"); const r = await api("/reindex", { method: "POST" }); toast(`Found ${r.found} items`); loadFacets(); loadItems(); });
$("#loupeClose").onclick = closeLoupe; $("#loupePrev").onclick = () => move(-1); $("#loupeNext").onclick = () => move(1);
$("#detail").addEventListener("focusout", (e) => { if (e.target.id === "noteIn") api("/items/" + S.focus, { method: "PATCH", body: { note: e.target.value } }); });
$("#boardName").addEventListener("change", async (e) => { await api("/boards/" + S.board, { method: "PATCH", body: { name: e.target.value } }); loadBoards(); });
$("#boardDesc").addEventListener("change", (e) => api("/boards/" + S.board, { method: "PATCH", body: { description: e.target.value } }));
$("#boardItems").addEventListener("change", (e) => { if (e.target.dataset.cap) api(`/boards/${S.board}/caption`, { method: "PUT", body: { id: e.target.dataset.cap, caption: e.target.value } }); });
$("#boardItems").addEventListener("mouseover", (e) => { const v = e.target.closest(".mcard")?.querySelector("video"); if (v && v.paused) v.play().catch(() => {}); });
$("#boardItems").addEventListener("mouseout", (e) => { const v = e.target.closest(".mcard")?.querySelector("video"); if (v && !e.relatedTarget?.closest?.(".mcard")) v.pause(); });
// Drag to reorder a board.
let dragId = null;
$("#boardItems").addEventListener("dragstart", (e) => { const c = e.target.closest(".mcard"); if (!c) return; dragId = c.dataset.id; c.classList.add("dragging"); });
$("#boardItems").addEventListener("dragover", (e) => { e.preventDefault(); $$(".mcard.over").forEach((x) => x.classList.remove("over")); e.target.closest(".mcard")?.classList.add("over"); });
$("#boardItems").addEventListener("drop", async (e) => {
  e.preventDefault(); const over = e.target.closest(".mcard"); $$(".mcard").forEach((x) => x.classList.remove("over", "dragging"));
  if (!over || !dragId || over.dataset.id === dragId) return;
  const ids = boardData.items.map((i) => i.id).filter((i) => i !== dragId);
  ids.splice(ids.indexOf(over.dataset.id), 0, dragId);
  await api(`/boards/${S.board}/order`, { method: "PUT", body: { ids } }); renderBoard(S.board);
});
$("#boardItems").addEventListener("dragend", () => $$(".mcard").forEach((x) => x.classList.remove("over", "dragging")));
window.addEventListener("hashchange", route);

// ---------- boot ----------
document.documentElement.style.setProperty("--cell", store.get("size", 200) + "px");
$("#size").value = store.get("size", 200);
await Promise.all([loadFacets(), loadBoards()]);
await route();
