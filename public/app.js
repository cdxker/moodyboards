// MoodyBoards page: Explore (masonry), Organize (Lightroom grid), Timeline (day groups with words),
// Moodboards, and a detail view with actions. Same Lightroom keys everywhere.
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
const ICON = {
  heart: `<svg viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/></svg>`,
  down: `<svg viewBox="0 0 24 24"><path d="M9.5 14.5v4.2a2 2 0 0 0 2 2l.6-.1 3.4-6.1V4.5H7.4a1.8 1.8 0 0 0-1.8 1.5l-1.1 6.2a1.8 1.8 0 0 0 1.8 2.3zM15.5 4.5h3v10h-3"/></svg>`,
  caret: `<svg viewBox="0 0 24 24"><path d="m7 10 5 5 5-5"/></svg>`,
  plus: `<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>`,
  x: `<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  ext: `<svg viewBox="0 0 24 24"><path d="M14 4.5h5.5V10M19.5 4.5 11 13M18 14v4.5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1H10"/></svg>`,
  dl: `<svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14"/></svg>`,
  thread: `<svg viewBox="0 0 24 24"><path d="M5 5.5h14v10H9l-4 3.5z"/></svg>`,
  board: `<svg viewBox="0 0 24 24"><rect x="7.5" y="3.5" width="13" height="15" rx="2"/><path d="M4.5 7v11.5a2 2 0 0 0 2 2H16"/></svg>`,
  note: `<svg viewBox="0 0 24 24"><path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>`,
};

const S = {
  route: "explore", tab: store.get("tab", "recent"), f: { kind: null, project: null, tag: null, query: "" },
  items: [], total: 0, offset: 0, sel: new Set(), anchor: null, focus: null, sort: "new",
  bsel: new Set(), boards: [], target: store.get("target", null), facets: null, board: null, detail: null,
};
const toast = (msg) => { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 1900); };
const ago = (ms) => {
  const d = (Date.now() - ms) / 1000;
  if (d < 3600) return Math.max(1, Math.round(d / 60)) + "m"; if (d < 86400) return Math.round(d / 3600) + "h";
  if (d < 86400 * 30) return Math.round(d / 86400) + "d"; return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const dayLabel = (ms) => {
  const d = new Date(ms), t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return "Today"; if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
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
function routeQuery() {
  const r = S.route;
  if (r === "inbox") return { unseen: 1, sort: "new" };
  if (r === "picks") return { flag: 1, sort: "new" };
  if (r === "rediscover") return { sort: "random", until: Date.now() - 30 * 864e5, flag: 0 };
  if (r === "organize") return { sort: S.sort };
  if (r === "timeline") return { sort: "new" };
  return { recent: { sort: "new" }, random: { sort: "random" }, liked: { sort: "new", flag: 1 } }[S.tab] || { sort: "new" };
}
async function fetchItems(append) {
  const r = await api("/items?" + params({ ...routeQuery(), offset: append ? S.offset : 0 }));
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
// Pinterest-style tile: board picker and Save on top, like and dislike at the bottom.
const boardName = (id) => S.boards.find((b) => b.id === id)?.name;
function saveBar(it) {
  const tb = S.target && boardName(S.target) ? S.target : null;
  const saved = tb && (it.board_ids || []).includes(tb);
  return `<div class="savebar"><button class="bpick" data-bpick="${it.id}" title="Choose a board">${esc(tb ? boardName(tb) : "Board")}${ICON.caret}</button>
    <button class="savebtn ${saved ? "saved" : ""}" data-qsave="${it.id}" title="${saved ? "Saved. Click to remove" : "Save (B)"}">${saved ? "Saved" : "Save"}</button></div>`;
}
function tileHTML(it, extra = "") {
  const mark = it.flag === 1 ? `<span class="liked" title="Liked">${ICON.heart}</span>` : !it.seen && S.route === "inbox" ? `<span class="newdot" title="New, in your Inbox"></span>` : "";
  return `<div class="tile ${S.focus === it.id ? "sel" : ""}" data-id="${it.id}">${media(it)}${it.kind !== "image" && it.kind !== "poem" ? `<span class="tag">${kindName(it.kind)}</span>` : ""}${mark}${saveBar(it)}
    <div class="hov"><div class="tt">${esc(it.title || "Untitled")}<small>${esc(it.project || "")}</small></div>
    <button data-qlike="${it.id}" class="${it.flag === 1 ? "on" : ""}" title="Like (L)">${ICON.heart}</button>
    <button data-qdislike="${it.id}" class="${it.flag === -1 ? "on" : ""}" title="Dislike (D)">${ICON.down}</button></div>${extra}</div>`;
}
function cellHTML(it) {
  return `<div class="cell ${S.sel.has(it.id) ? "sel" : ""} ${it.flag === -1 ? "rej" : ""}" data-id="${it.id}">
    <div class="th">${media(it, "cell")}</div>${it.kind !== "image" ? `<span class="tag">${kindName(it.kind)}</span>` : ""}
    ${it.flag === 1 ? `<span class="liked">${ICON.heart}</span>` : !it.seen ? `<span class="newdot"></span>` : ""}
    <div class="cm"><div class="t">${esc(it.title || "Untitled")}</div>
    <div class="s"><span>${esc(it.project || "")}</span></div></div></div>`;
}

// ---------- views ----------
async function renderExplore(append = false) {
  await fetchItems(append);
  const tabs = S.route === "explore"
    ? [["recent", "Recent"], ["random", "Shuffle"], ["liked", "Liked"]].map(([k, l]) => `<button data-tab="${k}" class="${S.tab === k ? "on" : ""}">${l}</button>`).join("")
    : `<button class="on">${{ inbox: "Inbox", picks: "Liked", rediscover: "Rediscover" }[S.route]}</button>`;
  const note = { inbox: "New work since you last looked. Opening something marks it seen.", picks: "Everything you liked.", rediscover: "Older than a month, never liked or disliked, shuffled.", explore: "" }[S.route];
  $("#tabs").innerHTML = tabs + `<span class="tabnote">${note ? esc(note) + " · " : ""}${S.total.toLocaleString()}</span>` +
    (S.route === "inbox" && S.items.length ? `<button class="act" id="markSeen" style="flex:none">Mark all seen</button>` : "") +
    (S.route === "rediscover" ? `<button class="act" id="reshuffle" style="flex:none">Shuffle again</button>` : "");
  $("#masonry").innerHTML = S.items.map((i) => tileHTML(i)).join("") || `<p class="lede empty">${emptyText()}</p>`;
  $("#more").innerHTML = S.offset < S.total && S.route !== "rediscover" ? `<button class="act" style="flex:none;padding:8px 18px" id="loadMore">Show more</button>` : "";
}
function emptyText() {
  const filtered = S.f.query || S.f.kind || S.f.project || S.f.tag;
  if (filtered) return "Nothing matches these filters. Clear a chip in the search bar to see more.";
  if (S.route === "inbox") return "Your Inbox is empty. New work lands here when agents file it or a rescan finds it.";
  if (S.route === "picks") return "Nothing liked yet. Tap the heart on anything you love, or press L.";
  if (S.route === "rediscover") return "Nothing older than a month is waiting. Check back later.";
  return "Nothing here yet.";
}
async function renderOrganize(append = false) {
  await fetchItems(append);
  if (!append && S.items[0]) { S.focus = S.items[0].id; S.sel = new Set([S.focus]); S.anchor = S.focus; }
  $("#orgCount").textContent = `${S.total.toLocaleString()} items`;
  $("#sort").value = S.sort;
  $("#grid").innerHTML = S.items.map(cellHTML).join("");
  $("#moreGrid").innerHTML = S.items.length < S.total ? `<button class="act" style="flex:none;padding:8px 18px" id="loadMoreGrid">Show more</button>` : "";
}
function groupWords(g) {
  const lead = g.items.find((i) => i.kind === "song") || g.items.find((i) => i.kind === "poem") || g.items.find((i) => i.kind === "email") || g.items[0];
  const counts = Object.entries(g.items.reduce((a, i) => ((a[i.kind] = (a[i.kind] || 0) + 1), a), {}))
    .map(([k, n]) => `<span class="pill">${n} ${kindName(k, n).toLowerCase()}</span>`).join("");
  const style = lead.kind === "song" && lead.meta?.style ? lead.meta.style : "";
  const stylePills = style ? style.split(/,\s*/).filter(Boolean).slice(0, 5).map((s) => `<span class="pill">${esc(s.slice(0, 32))}</span>`).join("") : "";
  const ex = lead.body ? lead.body.replace(/\[[^\]]*\]/g, "").replace(/\n{2,}/g, "\n").trim().slice(0, 420) : lead.title;
  return `<div class="words"><div class="proj">${esc(g.project || "Loose work")}</div><div class="ex">${esc(ex)}</div><div class="pills">${counts}${stylePills}</div></div>`;
}
let tlGroups = [];
async function renderTimeline(append = false) {
  const prev = append ? S.items.length : 0;
  await fetchItems(append);
  // songs need style for the pills; the list endpoint trims meta, so fetch it for group leads lazily
  const groups = [];
  for (const it of S.items) {
    const day = new Date(it.created_at).toDateString();
    const last = groups[groups.length - 1];
    if (last && last.day === day && last.project === it.project) last.items.push(it);
    else groups.push({ day, ms: it.created_at, project: it.project, items: [it] });
  }
  tlGroups = groups;
  let html = "", curDay = null;
  for (const g of groups) {
    if (g.day !== curDay) { if (curDay) html += "</div>"; html += `<div class="day"><h2>${dayLabel(g.ms)}</h2>`; curDay = g.day; }
    const big = g.items.length <= 2 && g.items.every((i) => i.kind === "video" || i.kind === "image");
    const shown = g.items.slice(0, 8);
    html += `<div class="grp" data-g="${groups.indexOf(g)}"><div class="tiles ${big ? "big" : ""}">${shown.map((i) => tileHTML(i)).join("")}</div>${groupWords(g)}</div>`;
    if (g.items.length > 8) html += `<div class="grp"><div class="pills" style="margin:-2px 0 10px"><span class="pill more" data-gproject="${esc(g.project || "")}">+${g.items.length - 8} more from ${esc(g.project || "this day")}</span></div><div></div></div>`;
  }
  if (curDay) html += "</div>";
  $("#days").innerHTML = html;
  $("#moreDays").innerHTML = S.items.length < S.total ? `<button class="act" style="flex:none;padding:8px 18px" id="loadMoreDays">Earlier work</button>` : "";
  // Fill style pills for song groups (meta isn't in list rows).
  groups.forEach(async (g, gi) => {
    const lead = g.items.find((i) => i.kind === "song"); if (!lead || lead.meta) return;
    const full = await api("/items/" + lead.id); lead.meta = full.meta;
    const el = $(`.grp[data-g="${gi}"] .words`); if (el) el.outerHTML = groupWords(g);
  });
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
let boardData = null;
// Board tiles: only a select circle and a heart. Removing lives in the selection bar.
function boardTileHTML(it) {
  const inner = it.kind === "video" ? `<video src="/file/${it.id}" poster="/thumb/${it.id}" muted loop playsinline preload="none"></video>` : media(it);
  const on = S.bsel.has(it.id);
  return `<div class="tile ${on ? "picked" : ""}" draggable="true" data-id="${it.id}">${inner}
    <button class="bsel ${on ? "on" : ""}" data-bsel="${it.id}" title="Select">${on ? `<svg viewBox="0 0 24 24"><path d="m6 12.5 4 4 8-9"/></svg>` : ""}</button>
    <button class="blike ${it.flag === 1 ? "on" : ""}" data-qlike="${it.id}" title="Like (L)">${ICON.heart}</button>
    <div class="cap"><input data-cap="${it.id}" value="${esc(it.caption)}" placeholder="${esc(it.title)}"></div></div>`;
}
function renderBsel() {
  const n = S.bsel.size, bar = $("#bselBar");
  $("#boardItems").classList.toggle("selecting", n > 0);
  bar.classList.toggle("hidden", !n);
  if (n) bar.innerHTML = `<b>${n} selected</b><button class="act" data-bact="like">Like</button><button class="act" data-bact="move">Save to another board</button><button class="act danger" data-bact="remove">Remove from board</button><button class="act" data-bact="all">Select all</button><button class="act" data-bact="clear">Done</button>`;
}
async function renderBoard(id) {
  boardData = await api("/boards/" + id); S.board = boardData.id;
  if (S.shuffled && S.shuffled.board === id) { const rank = new Map(S.shuffled.order.map((x, i) => [x, i])); boardData.items.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9)); }
  S.items = boardData.items; S.total = S.items.length;
  const sh = S.shuffled?.board === id;
  $("#boardShuffle span").textContent = sh ? "Shuffle again" : "Shuffle";
  $("#boardOrder").classList.toggle("hidden", !sh);
  $("#boardItems").classList.toggle("shuffled", sh);
  $("#boardName").value = boardData.name; $("#boardDesc").value = boardData.description;
  $("#bstrip").innerHTML = boardData.items.slice(0, 14).map((it) => `<div class="mini">${miniHTML(it)}</div>`).join("");
  for (const id of [...S.bsel]) if (!boardData.items.some((i) => i.id === id)) S.bsel.delete(id);
  $("#boardItems").innerHTML = boardData.items.map(boardTileHTML).join("");
  if (sh) $$("#boardItems .tile").forEach((t) => (t.draggable = false));
  renderBsel();
  $("#boardEmpty").classList.toggle("hidden", boardData.items.length > 0);
  $("#boardStatus").textContent = "";
  loadBoards();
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
  else if (it.kind === "song") stage = `<div class="songbig"><img src="/thumb/${it.id}" alt="">${it.audio ? `<audio src="/audio/${it.id}" controls preload="none"></audio>` : `<a class="act" style="flex:none;padding:8px 18px" href="${esc(it.url)}" target="_blank" rel="noopener">Listen on Suno</a>`}</div>`;
  else stage = `<div class="audiobig">${ICON.note}<audio src="/file/${it.id}" controls preload="none"></audio></div>`;
  $("#dstage").innerHTML = blur + stage;
  // Keys pressed inside the email frame still close and step the detail view.
  const frame = $("#dstage iframe");
  if (frame) frame.addEventListener("load", () => { try { frame.contentWindow.addEventListener("keydown", (ev) => { if (["Escape", "ArrowLeft", "ArrowRight"].includes(ev.key)) document.dispatchEvent(new KeyboardEvent("keydown", { key: ev.key })); }); } catch {} });
  const links = [
    it.url ? `<a href="${esc(it.url)}" target="_blank" rel="noopener" title="${it.url.includes("suno") ? "Open on Suno" : it.url.includes("poetry") ? "Open in Poetry Studio" : "Open link"}">${ICON.ext}</a>` : "",
    it.thread ? `<a href="${esc(it.thread)}" title="Thread that made it">${ICON.thread}</a>` : "",
    it.path ? `<a href="/file/${it.id}" download title="Download file">${ICON.dl}</a>` : "",
  ].join("");
  const body = it.kind === "song" ? it.body : it.kind === "poem" ? null : it.note ? null : null;
  const style = it.kind === "song" && it.meta?.style ? it.meta.style.split(/,\s*/).filter(Boolean).slice(0, 10) : [];
  $("#dpanel").innerHTML = `
    <div class="dsave"><button class="dlike ${it.flag === 1 ? "on" : ""}" data-dflag="1" title="Like (L)">${ICON.heart}</button><button class="dlike down ${it.flag === -1 ? "on" : ""}" data-dflag="-1" title="Dislike (D)">${ICON.down}</button>
      <span class="sp"></span>${saveBar({ ...it, board_ids: it.boards.map((b) => b.id) })}</div>
    <div class="dh"><b>${kindName(it.kind)}</b><span class="age">${ago(it.created_at)}</span><span class="icons">${links}</span></div>
    <h2>${esc(it.title || "Untitled")}</h2>
    <div class="proj">${it.project ? `<a href="#" data-goproject="${esc(it.project)}">${esc(it.project)}</a> · ` : ""}${new Date(it.created_at).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}</div>
    ${body ? `<div class="body">${esc(body)}</div>` : ""}
    ${style.length || it.tags.length ? `<div class="pills">${style.map((s) => `<span class="pill">${esc(s)}</span>`).join("")}${it.tags.map((t) => `<span class="pill" style="color:var(--accent-text);background:var(--accent-soft)">#${esc(t)}<button data-untag="${esc(t)}">×</button></span>`).join("")}</div>` : ""}
    <textarea id="noteIn" placeholder="Note to future you: why this one matters">${esc(it.note)}</textarea>
    <div class="acts">
      <h4>Saved to</h4>
      <div class="onboards">${it.boards.map((b) => `<span class="pill"><a href="#board/${b.id}">${esc(b.name)}</a><button data-dunboard="${b.id}" title="Remove from ${esc(b.name)}">×</button></span>`).join("") || `<span class="muted" style="font-size:13px">No board yet</span>`}</div>
      <div class="arow"><span>Tag</span><input class="tagin" id="tagIn" placeholder="add a tag, Enter"></div>
      ${it.path ? `<div class="path">${esc(it.path)}</div>` : ""}
    </div>`;
  // filmstrip of neighbours
  const idx = S.items.findIndex((x) => x.id === id);
  const lo = Math.max(0, idx - 12), near = S.items.slice(lo, idx + 13);
  $("#dfilm").innerHTML = near.map((n) => `<button data-film="${n.id}" class="${n.id === id ? "on" : ""}">${miniHTML(n, 90)}</button>`).join("");
  $("#dfilm .on")?.scrollIntoView({ block: "center" });
  if (location.hash !== "#item/" + id) history.replaceState(null, "", location.hash.startsWith("#item/") ? "#item/" + id : location.hash);
}
function closeDetail() { if (!S.detail) return; S.detail = null; $("#detail").classList.add("hidden"); $("#dstage").innerHTML = ""; if (location.hash.startsWith("#item/")) history.replaceState(null, "", "#" + S.route); refreshMarks(); }
function stepDetail(d) { const i = S.items.findIndex((x) => x.id === S.detail); const n = S.items[i + d]; if (n) openDetail(n.id); }

// ---------- edits ----------
const targetIds = () => S.detail ? [S.detail] : S.route === "organize" ? (S.sel.size ? [...S.sel] : S.focus ? [S.focus] : []) : S.focus ? [S.focus] : [];
async function patch(ids, body) {
  if (!ids.length) return;
  await Promise.all(ids.map((id) => api("/items/" + id, { method: "PATCH", body })));
  for (const id of ids) { const it = S.items.find((x) => x.id === id); if (it) Object.assign(it, body); }
  if (S.detail) openDetail(S.detail);
  refreshMarks();
  if ("flag" in body) loadFacets();
  const what = "flag" in body ? ({ 1: "Liked", "-1": "Disliked, hidden from your library", 0: "Cleared" })[body.flag] : null;
  if (what) toast(ids.length > 1 ? `${what} · ${ids.length} items` : what);
}
function refreshMarks() {
  for (const el of $$("#boardItems .tile")) { const it = S.items.find((x) => x.id === el.dataset.id); if (it) { const n = document.createElement("div"); n.innerHTML = boardTileHTML(it); el.replaceWith(n.firstElementChild); } }
  for (const el of $$("#masonry .tile, #days .tile")) { const it = S.items.find((x) => x.id === el.dataset.id); if (it) { const n = document.createElement("div"); n.innerHTML = tileHTML(it); el.replaceWith(n.firstElementChild); } }
  for (const el of $$("#grid .cell")) { const it = S.items.find((x) => x.id === el.dataset.id); if (it) { const n = document.createElement("div"); n.innerHTML = cellHTML(it); el.replaceWith(n.firstElementChild); } }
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
  pk.innerHTML = `<div class="pkh">Save to board</div><input id="pkSearch" placeholder="Search boards" autocomplete="off"><div class="pklist" id="pkList"></div>
    <button class="pknew" data-pknew>${ICON.plus}<span>Create board</span></button>`;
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
  $("#pkList").innerHTML = list.map((b) => `<button class="pkrow" data-pkboard="${b.id}"><span class="pkcov">${b.cover_id ? `<img src="/thumb/${b.cover_id}" alt="" onerror="this.remove()">` : ""}</span><span class="pkname">${esc(b.name)}</span>${ids.has(b.id) ? `<span class="pksaved">Saved</span>` : `<span class="pkgo">Save</span>`}</button>`).join("")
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
  $("#chips").innerHTML = chips.map(([k, l]) => `<span class="chip">${esc(l)}<button data-unf="${k}" aria-label="Remove filter">×</button></span>`).join("");
  $("#filterBtn").classList.toggle("on", !$("#filters").classList.contains("hidden") || chips.length > 0);
}
function setFilter(k, v) { S.f[k] = v; $("#main").scrollTop = 0; renderFilters(); if (["boards", "board"].includes(S.route)) location.hash = "explore"; else render(); }

// ---------- routing ----------
const VIEW = { explore: "v-explore", inbox: "v-explore", picks: "v-explore", rediscover: "v-explore", organize: "v-organize", timeline: "v-timeline", boards: "v-boards", board: "v-board" };
async function render(append = false) {
  for (const v of new Set(Object.values(VIEW))) $("#" + v).classList.toggle("hidden", v !== VIEW[S.route]);
  $$(".side nav > .nav").forEach((a) => a.classList.toggle("on", a.dataset.route === S.route || (S.route === "board" && a.dataset.route === "boards")));
  if (VIEW[S.route] === "v-explore") await renderExplore(append);
  else if (S.route === "organize") await renderOrganize(append);
  else if (S.route === "timeline") await renderTimeline(append);
  else if (S.route === "boards") await renderBoards();
  else if (S.route === "board") await renderBoard(S.board);
}
async function route() {
  const [head, arg] = location.hash.slice(1).split("/");
  if (head === "item" && arg) { if (!S.items.length) { S.route = "explore"; await render(); } if (!S.items.some((x) => x.id === arg)) { const it = await api("/items/" + arg).catch(() => null); if (it) S.items.unshift(it); } openDetail(arg); return; }
  closeDetail();
  S.route = VIEW[head] ? head : "explore";
  if (head === "board") S.board = arg;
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
  if (c("[data-bsel]")) { e.stopPropagation(); const id = c("[data-bsel]").dataset.bsel; S.bsel.has(id) ? S.bsel.delete(id) : S.bsel.add(id); refreshMarks(); return renderBsel(); }
  if (c("#boardItems.selecting .tile") && !c("input,.cap,[data-qlike]")) { const id = c(".tile").dataset.id; S.bsel.has(id) ? S.bsel.delete(id) : S.bsel.add(id); refreshMarks(); return renderBsel(); }
  if (c("[data-bact]")) {
    const a = c("[data-bact]").dataset.bact, ids = [...S.bsel];
    if (a === "clear") { S.bsel.clear(); refreshMarks(); return renderBsel(); }
    if (a === "all") { S.items.forEach((x) => S.bsel.add(x.id)); refreshMarks(); return renderBsel(); }
    if (a === "like") return patch(ids, { flag: 1 });
    if (a === "move") return openPicker(c("[data-bact]"), ids);
    if (a === "remove") { await api(`/boards/${S.board}/items`, { method: "DELETE", body: { ids } }); S.bsel.clear(); toast(`Removed ${ids.length} from ${boardData.name}`); return renderBoard(S.board); }
  }
  if (c("[data-tab]")) { S.tab = c("[data-tab]").dataset.tab; store.set("tab", S.tab); $("#main").scrollTop = 0; return render(); }
  if (c(".tile") && !c("input,video[controls],audio,.cap") && !c("#v-board .tile video")) { S.focus = c(".tile").dataset.id; return openDetail(S.focus); }
  if (c("#v-board .tile video")) { const v = c("video"); v.paused ? v.play() : v.pause(); return; }
  if (c(".cell")) {
    const id = c(".cell").dataset.id, ids = S.items.map((x) => x.id);
    if (e.shiftKey && S.anchor) { const [a, b] = [ids.indexOf(S.anchor), ids.indexOf(id)].sort((x, y) => x - y); S.sel = new Set(ids.slice(a, b + 1)); }
    else if (e.metaKey || e.ctrlKey) { S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); S.anchor = id; }
    else { S.sel = new Set([id]); S.anchor = id; }
    S.focus = id; $$(".cell").forEach((el) => el.classList.toggle("sel", S.sel.has(el.dataset.id))); return;
  }
  if (c("[data-film]")) return openDetail(c("[data-film]").dataset.film);
  if (c("#dclose")) return closeDetail();
  if (c("[data-dflag]")) { const f = Number(c("[data-dflag]").dataset.dflag); const it = await api("/items/" + S.detail); return patch([S.detail], { flag: it.flag === f ? 0 : f }); }
  if (c("[data-untag]")) { const it = await api("/items/" + S.detail); await patch([S.detail], { tags: it.tags.filter((x) => x !== c("[data-untag]").dataset.untag) }); return loadFacets(); }
  if (c("[data-dunboard]")) { const bid = c("[data-dunboard]").dataset.dunboard; await api(`/boards/${bid}/items`, { method: "DELETE", body: { ids: [S.detail] } }); const it = S.items.find((x) => x.id === S.detail); if (it) it.board_ids = (it.board_ids || []).filter((x) => x !== bid); loadBoards(); return openDetail(S.detail); }
  if (c("[data-goproject]")) { e.preventDefault(); closeDetail(); S.f.project = c("[data-goproject]").dataset.goproject; location.hash = "timeline"; renderFilters(); return render(); }
  if (c("[data-gproject]")) { S.f.project = c("[data-gproject]").dataset.gproject || null; location.hash = "explore"; renderFilters(); return; }
  if (c("[data-fkind]")) return setFilter("kind", c("[data-fkind]").dataset.fkind || null);
  if (c("[data-fproject]")) { const p = c("[data-fproject]").dataset.fproject; return setFilter("project", S.f.project === p ? null : p); }
  if (c("[data-ftag]")) { const g = c("[data-ftag]").dataset.ftag; return setFilter("tag", S.f.tag === g ? null : g); }
  if (c("[data-unf]")) { const k = c("[data-unf]").dataset.unf; return setFilter(k, null); }
  if (c("#filterBtn")) { $("#filters").classList.toggle("hidden"); return renderFilters(); }
  if (c("#loadMore")) return renderExplore(true);
  if (c("#loadMoreGrid")) return renderOrganize(true);
  if (c("#loadMoreDays")) return renderTimeline(true);
  if (c("#markSeen")) { // every unseen item that matches the current filters, not just the loaded page
    const all = await api("/items?" + params({ unseen: 1, limit: 2000, offset: 0 }));
    await api("/items/seen", { method: "POST", body: { ids: all.items.map((x) => x.id) } });
    toast(`${all.items.length.toLocaleString()} marked seen`); loadFacets(); return render();
  }
  if (c("#reshuffle")) return render();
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
  if (c("#boardOrder")) { S.shuffled = null; return renderBoard(S.board); }
  if (c("#boardShuffle")) { // a fresh random order each press; dragging is off while shuffled so the saved order stays yours
    const ids = boardData.items.map((i) => i.id);
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    S.shuffled = { board: S.board, order: ids }; $("#main").scrollTop = 0; return renderBoard(S.board);
  }
  if (c("#keysBtn")) return $("#keys").classList.remove("hidden");
  if (c("#keysClose") || t.id === "keys") return $("#keys").classList.add("hidden");
});
document.addEventListener("dblclick", (e) => { const cell = e.target.closest(".cell"); if (cell) openDetail(cell.dataset.id); });
document.addEventListener("change", (e) => {
  if (e.target.id === "sort") { S.sort = e.target.value; render(); }
  if (e.target.dataset.cap) api(`/boards/${S.board}/caption`, { method: "PUT", body: { id: e.target.dataset.cap, caption: e.target.value } });
});
document.addEventListener("focusout", (e) => { if (e.target.id === "noteIn" && S.detail) api("/items/" + S.detail, { method: "PATCH", body: { note: e.target.value } }); });
$("#boardName").addEventListener("change", async (e) => { await api("/boards/" + S.board, { method: "PATCH", body: { name: e.target.value } }); loadBoards(); });
$("#boardDesc").addEventListener("change", (e) => api("/boards/" + S.board, { method: "PATCH", body: { description: e.target.value } }));
let searchT;
$("#search").addEventListener("input", (e) => { clearTimeout(searchT); searchT = setTimeout(() => { S.f.query = e.target.value.trim(); $("#main").scrollTop = 0; if (["boards", "board"].includes(S.route)) location.hash = "explore"; else render(); }, 230); });
$("#projectFilter").addEventListener("input", renderFilters);
document.addEventListener("input", (e) => { if (e.target.id === "pkSearch") renderPickerList(e.target.value); });
$("#size").addEventListener("input", (e) => { document.documentElement.style.setProperty("--cell", e.target.value + "px"); store.set("size", e.target.value); });
// hover-play videos on boards
$("#boardItems").addEventListener("mouseover", (e) => { const v = e.target.closest(".tile")?.querySelector("video"); if (v && v.paused) v.play().catch(() => {}); });
$("#boardItems").addEventListener("mouseout", (e) => { const tile = e.target.closest(".tile"); if (tile && !tile.contains(e.relatedTarget)) tile.querySelector("video")?.pause(); });
// drag to reorder a board
let dragId = null;
$("#boardItems").addEventListener("dragstart", (e) => { const tl = e.target.closest(".tile"); if (!tl) return; dragId = tl.dataset.id; tl.classList.add("dragging"); });
$("#boardItems").addEventListener("dragover", (e) => { e.preventDefault(); $$("#boardItems .over").forEach((x) => x.classList.remove("over")); e.target.closest(".tile")?.classList.add("over"); });
$("#boardItems").addEventListener("drop", async (e) => {
  e.preventDefault(); const over = e.target.closest(".tile"); $$("#boardItems .tile").forEach((x) => x.classList.remove("over", "dragging"));
  if (!over || !dragId || over.dataset.id === dragId) return;
  const all = boardData.items.map((i) => i.id), from = all.indexOf(dragId);
  const ids = all.filter((i) => i !== dragId), to = ids.indexOf(over.dataset.id);
  ids.splice(from < all.indexOf(over.dataset.id) ? to + 1 : to, 0, dragId); // land where the target was
  await api(`/boards/${S.board}/order`, { method: "PUT", body: { ids } }); renderBoard(S.board);
});
$("#boardItems").addEventListener("dragend", () => $$("#boardItems .tile").forEach((x) => x.classList.remove("over", "dragging")));

function moveFocus(d) {
  const ids = S.items.map((x) => x.id); if (!ids.length) return;
  let i = ids.indexOf(S.focus); i = i < 0 ? 0 : Math.max(0, Math.min(ids.length - 1, i + d));
  S.focus = ids[i];
  if (S.route === "organize") { S.sel = new Set([S.focus]); S.anchor = S.focus; $$(".cell").forEach((el) => el.classList.toggle("sel", S.sel.has(el.dataset.id))); $(`.cell[data-id="${S.focus}"]`)?.scrollIntoView({ block: "nearest" }); }
  else { $$(".tile.sel").forEach((el) => el.classList.remove("sel")); const el = $(`.tile[data-id="${S.focus}"]`); el?.classList.add("sel"); el?.scrollIntoView({ block: "nearest" }); }
}
const cols = () => S.route === "organize" ? Math.max(1, getComputedStyle($("#grid")).gridTemplateColumns.split(" ").length) : 1;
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
  if (e.metaKey || e.ctrlKey || e.altKey) { if (e.key === "a" && S.route === "organize") { e.preventDefault(); S.sel = new Set(S.items.map((x) => x.id)); $$(".cell").forEach((c) => c.classList.add("sel")); } return; }
  const k = e.key, ids = targetIds();
  if (k === "/") { e.preventDefault(); return $("#search").focus(); }
  if (k === "?") return $("#keys").classList.remove("hidden");
  if (k === "[") return toggleSide();
  if (["boards", "board"].includes(S.route) && !S.detail) return;
  const lower = k.toLowerCase();
  if (lower === "l" || lower === "p") return patch(ids, { flag: 1 });
  if (lower === "d" || lower === "x") return patch(ids, { flag: -1 });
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
  if (k === "ArrowDown") { e.preventDefault(); return moveFocus(cols()); }
  if (k === "ArrowUp") { e.preventDefault(); return moveFocus(-cols()); }
  if ((k === "Enter" || k === " " || lower === "e") && S.focus) { e.preventDefault(); return openDetail(S.focus); }
  if (k === "Escape") { $("#filters").classList.add("hidden"); renderFilters(); }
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
