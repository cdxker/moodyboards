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
const COLORS = ["red", "yellow", "green", "blue", "purple"];
const PAGE = 120;
const ICON = {
  flag: `<svg viewBox="0 0 24 24"><path d="M6 20.5V4.5M6 5h11l-2.5 4L17 13H6"/></svg>`,
  x: `<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  ext: `<svg viewBox="0 0 24 24"><path d="M14 4.5h5.5V10M19.5 4.5 11 13M18 14v4.5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1H10"/></svg>`,
  dl: `<svg viewBox="0 0 24 24"><path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 19.5h14"/></svg>`,
  thread: `<svg viewBox="0 0 24 24"><path d="M5 5.5h14v10H9l-4 3.5z"/></svg>`,
  board: `<svg viewBox="0 0 24 24"><rect x="7.5" y="3.5" width="13" height="15" rx="2"/><path d="M4.5 7v11.5a2 2 0 0 0 2 2H16"/></svg>`,
  note: `<svg viewBox="0 0 24 24"><path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>`,
};

const S = {
  route: "explore", tab: store.get("tab", "recent"), f: { kind: null, minRating: 0, color: null, project: null, tag: null, query: "" },
  items: [], total: 0, offset: 0, sel: new Set(), anchor: null, focus: null, sort: "new",
  boards: [], target: store.get("target", null), facets: null, board: null, detail: null,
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
  if (f.tag) p.set("tag", f.tag); if (f.minRating) p.set("min_rating", f.minRating); if (f.color) p.set("color", f.color);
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
  return { recent: { sort: "new" }, random: { sort: "random" }, top: { sort: "rating", min_rating: Math.max(1, S.f.minRating) }, unrated: { sort: "new", flag: 0 } }[S.tab] || { sort: "new" };
}
async function fetchItems(append) {
  const r = await api("/items?" + params({ ...routeQuery(), offset: append ? S.offset : 0 }));
  S.offset = (append ? S.offset : 0) + r.items.length; // raw rows read, so paging stays right when Unrated drops rows
  if (S.route === "explore" && S.tab === "unrated") r.items = r.items.filter((i) => !i.rating);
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
function tileHTML(it, extra = "") {
  const flag = it.flag === 1 ? `<span class="flagged">Pick</span>` : !it.seen && S.route === "inbox" ? `<span class="newdot" title="New, in your Inbox"></span>` : "";
  const color = it.color ? `<span class="colorbar" style="background:var(--${it.color})"></span>` : "";
  return `<div class="tile ${S.focus === it.id ? "sel" : ""}" data-id="${it.id}">${media(it)}${it.kind !== "image" && it.kind !== "poem" ? `<span class="tag">${kindName(it.kind)}</span>` : ""}${flag}${color}
    <div class="hov"><div class="tt">${esc(it.title || "Untitled")}<small>${esc(it.project || "")}${it.rating ? " · " + "★".repeat(it.rating) : ""}</small></div>
    <button data-qpick="${it.id}" class="${it.flag === 1 ? "picked" : ""}" title="Pick (P)">${ICON.flag}</button>
    <button data-qboard="${it.id}" title="Add to target board (B)">${ICON.board}</button></div>${extra}</div>`;
}
function cellHTML(it) {
  return `<div class="cell ${S.sel.has(it.id) ? "sel" : ""} ${it.flag === -1 ? "rej" : ""}" data-id="${it.id}">
    <div class="th">${media(it, "cell")}</div>${it.kind !== "image" ? `<span class="tag">${kindName(it.kind)}</span>` : ""}
    ${it.flag === 1 ? `<span class="flagged">Pick</span>` : !it.seen ? `<span class="newdot"></span>` : ""}
    <div class="cm" ${it.color ? `style="box-shadow: inset 0 3px 0 var(--${it.color})"` : ""}><div class="t">${esc(it.title || "Untitled")}</div>
    <div class="s"><span>${esc(it.project || "")}</span><span class="stars">${"★".repeat(it.rating)}</span></div></div></div>`;
}

// ---------- views ----------
async function renderExplore(append = false) {
  await fetchItems(append);
  const tabs = S.route === "explore"
    ? [["recent", "Recent"], ["random", "Random"], ["top", "Top rated"], ["unrated", "Unrated"]].map(([k, l]) => `<button data-tab="${k}" class="${S.tab === k ? "on" : ""}">${l}</button>`).join("")
    : `<button class="on">${{ inbox: "Inbox", picks: "Picks", rediscover: "Rediscover" }[S.route]}</button>`;
  const note = { inbox: "New work since you last looked. Opening something marks it seen.", picks: "Only what you chose.", rediscover: "Older than a month, never picked or rejected, shuffled.", explore: "" }[S.route];
  const unrated = S.route === "explore" && S.tab === "unrated";
  $("#tabs").innerHTML = tabs + `<span class="tabnote">${note ? esc(note) + " · " : ""}${unrated ? "" : S.total.toLocaleString()}</span>` +
    (S.route === "inbox" && S.items.length ? `<button class="act" id="markSeen" style="flex:none">Mark all seen</button>` : "") +
    (S.route === "rediscover" ? `<button class="act" id="reshuffle" style="flex:none">Shuffle again</button>` : "");
  $("#masonry").innerHTML = S.items.map((i) => tileHTML(i)).join("") || `<p class="lede empty">${emptyText()}</p>`;
  $("#more").innerHTML = S.offset < S.total && S.route !== "rediscover" ? `<button class="act" style="flex:none;padding:8px 18px" id="loadMore">Show more</button>` : "";
}
function emptyText() {
  const filtered = S.f.query || S.f.kind || S.f.project || S.f.tag || S.f.color || S.f.minRating;
  if (filtered) return "Nothing matches these filters. Clear a chip in the search bar to see more.";
  if (S.route === "inbox") return "Your Inbox is empty. New work lands here when agents file it or a rescan finds it.";
  if (S.route === "picks") return "No Picks yet. Press P on anything you choose.";
  if (S.route === "rediscover") return "Nothing older than a month is waiting. Check back later.";
  if (S.tab === "top") return "Nothing rated yet. Press 1–5 on anything to rate it.";
  if (S.tab === "unrated") return "Everything here is rated.";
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
    <div class="bm"><b>${esc(b.name)}</b><span>${b.items.length} items${S.target === b.id ? " · target" : ""}</span></div>${b.description ? `<div class="desc">${esc(b.description)}</div>` : ""}</div>`).join("");
}
let boardData = null;
async function renderBoard(id) {
  boardData = await api("/boards/" + id); S.board = boardData.id;
  S.items = boardData.items; S.total = S.items.length;
  $("#boardName").value = boardData.name; $("#boardDesc").value = boardData.description;
  $("#boardTarget").textContent = S.target === boardData.id ? "Target board" : "Set as target";
  $("#boardTarget").classList.toggle("on", S.target === boardData.id);
  $("#bstrip").innerHTML = boardData.items.slice(0, 14).map((it) => `<div class="mini">${miniHTML(it)}</div>`).join("");
  $("#boardItems").innerHTML = boardData.items.map((it) => {
    const inner = it.kind === "video" ? `<video src="/file/${it.id}" poster="/thumb/${it.id}" muted loop playsinline preload="none"></video>` : media(it);
    return `<div class="tile" draggable="true" data-id="${it.id}">${inner}<button class="rm" data-rm="${it.id}" title="Remove from board">${ICON.x}</button>
      <div class="cap"><input data-cap="${it.id}" value="${esc(it.caption)}" placeholder="${esc(it.title)}"></div></div>`;
  }).join("");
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
    `<button data-dflag="1" class="${it.flag === 1 ? "picked" : ""}" title="Pick (P)">${ICON.flag}</button>`,
  ].join("");
  const body = it.kind === "song" ? it.body : it.kind === "poem" ? null : it.note ? null : null;
  const style = it.kind === "song" && it.meta?.style ? it.meta.style.split(/,\s*/).filter(Boolean).slice(0, 10) : [];
  $("#dpanel").innerHTML = `
    <div class="dh"><b>${kindName(it.kind)}</b><span class="age">${ago(it.created_at)}</span><span class="icons">${links}</span></div>
    <h2>${esc(it.title || "Untitled")}</h2>
    <div class="proj">${it.project ? `<a href="#" data-goproject="${esc(it.project)}">${esc(it.project)}</a> · ` : ""}${new Date(it.created_at).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}</div>
    ${body ? `<div class="body">${esc(body)}</div>` : ""}
    ${style.length || it.tags.length ? `<div class="pills">${style.map((s) => `<span class="pill">${esc(s)}</span>`).join("")}${it.tags.map((t) => `<span class="pill" style="color:var(--accent-text);background:var(--accent-soft)">#${esc(t)}<button data-untag="${esc(t)}">×</button></span>`).join("")}</div>` : ""}
    <textarea id="noteIn" placeholder="Note to future you: why this one matters">${esc(it.note)}</textarea>
    <div class="acts">
      <h4>Curate <span>${it.boards.length ? "On " + it.boards.map((b) => `<a href="#board/${b.id}">${esc(b.name)}</a>`).join(", ") : "Not on a board yet"}</span></h4>
      <div class="arow"><span>Rating</span><div class="stars-in">${[1, 2, 3, 4, 5].map((n) => `<button data-drate="${n}" class="${n <= it.rating ? "on" : ""}">★</button>`).join("")}</div></div>
      <div class="arow"><span>Flag</span><button class="act ${it.flag === 1 ? "on" : ""}" data-dflag="1">Pick</button><button class="act ${it.flag === -1 ? "on" : ""}" data-dflag="-1">Reject</button></div>
      <div class="arow"><span>Color</span><div class="colors"><button class="none ${!it.color ? "on" : ""}" data-dcolor="" title="None"></button>${COLORS.map((c) => `<button data-dcolor="${c}" class="${it.color === c ? "on" : ""}" style="background:var(--${c})" title="${c}"></button>`).join("")}</div></div>
      <div class="arow"><span>Board</span><select id="dBoard"><option value="">Add to…</option>${S.boards.filter((b) => !it.boards.some((x) => x.id === b.id)).map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join("")}<option value="__new">New moodboard…</option></select>
        ${it.boards.length ? `<button class="act" style="flex:none" data-dunboard="${it.boards[0].id}" title="Remove from ${esc(it.boards[0].name)}">Remove</button>` : ""}</div>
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
  const what = "rating" in body ? (body.rating ? "★".repeat(body.rating) : "Rating cleared") : "flag" in body ? ({ 1: "Picked", "-1": "Rejected", 0: "Flag cleared" })[body.flag] : "color" in body ? (body.color ? body.color + " label" : "Label cleared") : null;
  if (what) toast(ids.length > 1 ? `${what} · ${ids.length} items` : what);
}
function refreshMarks() {
  for (const el of $$("#masonry .tile, #days .tile")) { const it = S.items.find((x) => x.id === el.dataset.id); if (it) { const n = document.createElement("div"); n.innerHTML = tileHTML(it); el.replaceWith(n.firstElementChild); } }
  for (const el of $$("#grid .cell")) { const it = S.items.find((x) => x.id === el.dataset.id); if (it) { const n = document.createElement("div"); n.innerHTML = cellHTML(it); el.replaceWith(n.firstElementChild); } }
}
async function toggleTarget(ids = targetIds()) {
  if (!S.target) { toast("Pick a target board first: open a moodboard and click “Set as target”."); return; }
  if (!ids.length) return;
  const board = await api("/boards/" + S.target);
  const inIt = new Set(board.items.map((i) => i.id)), allIn = ids.every((id) => inIt.has(id));
  await api(`/boards/${S.target}/items`, { method: allIn ? "DELETE" : "POST", body: { ids } });
  toast(`${allIn ? "Removed from" : "Added to"} ${board.name}`);
  loadBoards(); if (S.detail) openDetail(S.detail);
}
async function addToBoard(boardId, ids) {
  if (boardId === "__new") { const name = prompt("Name the new moodboard"); if (!name) return; boardId = (await api("/boards", { method: "POST", body: { name } })).id; }
  const r = await api(`/boards/${boardId}/items`, { method: "POST", body: { ids } });
  await loadBoards(); toast(`Added ${r.added} to ${S.boards.find((b) => b.id === boardId)?.name}`);
  if (S.detail) openDetail(S.detail);
}

// ---------- chrome: facets, boards, filters ----------
async function loadFacets() {
  S.facets = await api("/facets");
  for (const el of $$("[data-count]")) el.textContent = S.facets[el.dataset.count] || "";
  renderFilters();
}
async function loadBoards() {
  S.boards = await api("/boards");
  if (S.target && !S.boards.some((b) => b.id === S.target)) { S.target = null; store.set("target", null); }
  $("#boardNav").innerHTML = S.boards.map((b) => `<a class="nav ${S.route === "board" && S.board === b.id ? "on" : ""}" href="#board/${b.id}"><span class="dot ${S.target === b.id ? "target" : ""}" title="${S.target === b.id ? "Target board (B adds here)" : ""}"></span><span class="bn">${esc(b.name)}</span><span class="n">${b.count}</span></a>`).join("")
    || `<p class="muted" style="font-size:12.5px;padding:0 12px">None yet</p>`;
}
function renderFilters() {
  const f = S.f, fc = S.facets; if (!fc) return;
  $("#fKind").innerHTML = `<button data-fkind="" class="${!f.kind ? "on" : ""}">All</button>` + fc.kinds.map((x) => x.kind).sort((a, b) => ["song", "video", "image", "poem", "audio", "email"].indexOf(a) - ["song", "video", "image", "poem", "audio", "email"].indexOf(b)).map((k) => `<button data-fkind="${k}" class="${f.kind === k ? "on" : ""}">${kindName(k, 2)}</button>`).join("");
  $("#fRating").innerHTML = [0, 1, 2, 3, 4, 5].map((n) => `<button data-frating="${n}" class="${f.minRating === n ? "on" : ""}">${n ? n + "★" : "Any"}</button>`).join("");
  $("#fColor").innerHTML = `<button data-fcolor="" class="${!f.color ? "on" : ""}">Any</button>` + COLORS.map((c) => `<button data-fcolor="${c}" class="${f.color === c ? "on" : ""}"><span class="sw" style="background:var(--${c})"></span></button>`).join("");
  const q = $("#projectFilter").value.toLowerCase();
  $("#projects").innerHTML = fc.projects.filter((p) => p.project.toLowerCase().includes(q)).map((p) => `<button data-fproject="${esc(p.project)}" class="${f.project === p.project ? "on" : ""}">${esc(p.project)}<span>${p.n}</span></button>`).join("");
  $("#tags").innerHTML = fc.tags.map((t) => `<button data-ftag="${esc(t.tag)}" class="${f.tag === t.tag ? "on" : ""}">#${esc(t.tag)}</button>`).join("") || `<span class="muted" style="font-size:13px">Tags you add show up here.</span>`;
  const chips = [];
  if (f.kind) chips.push(["kind", kindName(f.kind, 2)]); if (f.minRating) chips.push(["minRating", f.minRating + "★+"]);
  if (f.color) chips.push(["color", f.color]); if (f.project) chips.push(["project", f.project]); if (f.tag) chips.push(["tag", "#" + f.tag]);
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
  if (c("[data-qpick]")) { e.stopPropagation(); const id = c("[data-qpick]").dataset.qpick; const it = S.items.find((x) => x.id === id); return patch([id], { flag: it?.flag === 1 ? 0 : 1 }); }
  if (c("[data-qboard]")) { e.stopPropagation(); return toggleTarget([c("[data-qboard]").dataset.qboard]); }
  if (c("[data-rm]")) { await api(`/boards/${S.board}/items`, { method: "DELETE", body: { ids: [c("[data-rm]").dataset.rm] } }); return renderBoard(S.board); }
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
  if (c("[data-drate]")) { const n = Number(c("[data-drate]").dataset.drate); const it = S.items.find((x) => x.id === S.detail); const cur = it?.rating ?? 0; return patch([S.detail], { rating: cur === n ? 0 : n }); }
  if (c("[data-dflag]")) { const f = Number(c("[data-dflag]").dataset.dflag); const it = await api("/items/" + S.detail); return patch([S.detail], { flag: it.flag === f ? 0 : f }); }
  if (c("[data-dcolor]")) return patch([S.detail], { color: c("[data-dcolor]").dataset.dcolor || null });
  if (c("[data-untag]")) { const it = await api("/items/" + S.detail); await patch([S.detail], { tags: it.tags.filter((x) => x !== c("[data-untag]").dataset.untag) }); return loadFacets(); }
  if (c("[data-dunboard]")) { await api(`/boards/${c("[data-dunboard]").dataset.dunboard}/items`, { method: "DELETE", body: { ids: [S.detail] } }); loadBoards(); return openDetail(S.detail); }
  if (c("[data-goproject]")) { e.preventDefault(); closeDetail(); S.f.project = c("[data-goproject]").dataset.goproject; location.hash = "timeline"; renderFilters(); return render(); }
  if (c("[data-gproject]")) { S.f.project = c("[data-gproject]").dataset.gproject || null; location.hash = "explore"; renderFilters(); return; }
  if (c("[data-fkind]")) return setFilter("kind", c("[data-fkind]").dataset.fkind || null);
  if (c("[data-frating]")) return setFilter("minRating", Number(c("[data-frating]").dataset.frating));
  if (c("[data-fcolor]")) return setFilter("color", c("[data-fcolor]").dataset.fcolor || null);
  if (c("[data-fproject]")) { const p = c("[data-fproject]").dataset.fproject; return setFilter("project", S.f.project === p ? null : p); }
  if (c("[data-ftag]")) { const g = c("[data-ftag]").dataset.ftag; return setFilter("tag", S.f.tag === g ? null : g); }
  if (c("[data-unf]")) { const k = c("[data-unf]").dataset.unf; return setFilter(k, k === "minRating" ? 0 : null); }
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
  if (c("#newBoard")) { const name = prompt("Name the new moodboard"); if (!name) return; const b = await api("/boards", { method: "POST", body: { name } }); S.target = b.id; store.set("target", b.id); location.hash = "board/" + b.id; return; }
  if (c("#boardTarget")) { S.target = S.target === S.board ? null : S.board; store.set("target", S.target); return renderBoard(S.board); }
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
  if (c("#keysBtn")) return $("#keys").classList.remove("hidden");
  if (c("#keysClose") || t.id === "keys") return $("#keys").classList.add("hidden");
});
document.addEventListener("dblclick", (e) => { const cell = e.target.closest(".cell"); if (cell) openDetail(cell.dataset.id); });
document.addEventListener("change", (e) => {
  if (e.target.id === "dBoard" && e.target.value) addToBoard(e.target.value, [S.detail]);
  if (e.target.id === "sort") { S.sort = e.target.value; render(); }
  if (e.target.dataset.cap) api(`/boards/${S.board}/caption`, { method: "PUT", body: { id: e.target.dataset.cap, caption: e.target.value } });
});
document.addEventListener("focusout", (e) => { if (e.target.id === "noteIn" && S.detail) api("/items/" + S.detail, { method: "PATCH", body: { note: e.target.value } }); });
$("#boardName").addEventListener("change", async (e) => { await api("/boards/" + S.board, { method: "PATCH", body: { name: e.target.value } }); loadBoards(); });
$("#boardDesc").addEventListener("change", (e) => api("/boards/" + S.board, { method: "PATCH", body: { description: e.target.value } }));
let searchT;
$("#search").addEventListener("input", (e) => { clearTimeout(searchT); searchT = setTimeout(() => { S.f.query = e.target.value.trim(); $("#main").scrollTop = 0; if (["boards", "board"].includes(S.route)) location.hash = "explore"; else render(); }, 230); });
$("#projectFilter").addEventListener("input", renderFilters);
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
    if (e.key === "Escape") e.target.blur();
    return;
  }
  if (!$("#keys").classList.contains("hidden")) { if (e.key === "Escape") $("#keys").classList.add("hidden"); return; }
  if (e.metaKey || e.ctrlKey || e.altKey) { if (e.key === "a" && S.route === "organize") { e.preventDefault(); S.sel = new Set(S.items.map((x) => x.id)); $$(".cell").forEach((c) => c.classList.add("sel")); } return; }
  const k = e.key, ids = targetIds();
  if (k === "/") { e.preventDefault(); return $("#search").focus(); }
  if (k === "?") return $("#keys").classList.remove("hidden");
  if (["boards", "board"].includes(S.route) && !S.detail) return;
  if (k >= "0" && k <= "5") return patch(ids, { rating: Number(k) });
  if (k >= "6" && k <= "9") return patch(ids, { color: COLORS[Number(k) - 6] });
  const lower = k.toLowerCase();
  if (lower === "p") return patch(ids, { flag: 1 });
  if (lower === "x") return patch(ids, { flag: -1 });
  if (lower === "u") return patch(ids, { flag: 0 });
  if (lower === "b") return toggleTarget(ids);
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
function themeLabel() { $("#themeLabel").textContent = getComputedStyle(document.documentElement).colorScheme === "dark" ? "Light Mode" : "Dark Mode"; }

// ---------- boot ----------
document.documentElement.style.setProperty("--cell", store.get("size", 290) + "px");
$("#size").value = store.get("size", 290);
themeLabel();
await Promise.all([loadFacets(), loadBoards()]);
await route();
