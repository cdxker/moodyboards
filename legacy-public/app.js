// MoodyBoards page: one gallery (Organize = the whole library, and every board), the Moodboards
// list, and a detail view. Every gallery has the same tiles, toolbar (filter, sort) and selection bar.
import { ICON } from "/icons.js?v=18";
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
  view: store.get("view", "masonry"),
  sort: store.get("sort", "new"), bsort: store.get("bsort", "board"), likedOnly: store.get("likedOnly", false), shuffleSeed: 1 + Math.floor(Math.random() * 1e6),
  boards: [], target: store.get("target", null), facets: null, board: null, detail: null, open: new Set(store.get("openBoards", [])),
};
// A tile's key: on a project an image saved in two sections shows twice, once per section, so selection, focus
// and the detail view track "section:id"; everywhere else the key is just the item id.
const keyOf = (it) => it.key || it.id;
const idOf = (key) => String(key).split(":").pop();
const selIds = () => [...new Set([...S.sel].map(idOf))];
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
  const extra = { sort: S.sort, offset: append ? S.offset : 0, ...(S.sort === "random" ? { seed: S.shuffleSeed } : {}) };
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
  return `<img class="pic${seenPics.has(it.id) ? " ok" : ""}" ${eager(it) ? `loading="eager" fetchpriority="high"` : `loading="lazy"`} decoding="async" src="/thumb/${it.id}" alt="" onerror="this.outerHTML='<div class=&quot;audiotile&quot;>${ICON.note.replace(/"/g, "&quot;")}</div>'">`;
}
// The first screenful loads first; everything below waits until it nears the viewport.
let eagerIds = new Set();
const seenPics = new Set(); // pictures already shown once: on any redraw they appear at once, no fade or blur
const eager = (it) => eagerIds.has(it.id);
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
const boardById = (id) => S.boards.find((b) => b.id === id);
const boardPath = (id) => { const b = boardById(id); return b ? [...b.path, b.name].join(" / ") : ""; };
const hasSections = () => S.route === "board" && boardData?.children?.length > 0;
function saveBar(it) {
  const tb = S.target && boardName(S.target) ? S.target : null;
  const saved = tb && (it.board_ids || []).includes(tb);
  return `<div class="savebar"><button class="btn ghost bpick" data-bpick="${it.id}" title="Choose a board"><span>${esc(tb ? boardName(tb) : "Board")}</span>${ICON.caret}</button>
    <button class="btn ${saved ? "on" : "primary"}" data-qsave="${it.id}" title="${saved ? "Saved. Click to remove" : "Save (B)"}">${saved ? "Saved" : "Save"}</button></div>`;
}
// The one tile, used by every gallery: a select circle, a heart, and the title (a caption field on boards).
// Height / width of the tile, known before the picture loads: the thumbnail's measured shape, else a stand-in by kind.
function ratio(it) {
  if (it.kind === "poem") return 1.25;
  if (it.kind === "email") return 0.8;
  if (it.kind === "audio" && !it.thumb_url) return 0.75;
  if (it.w > 0 && it.h > 0) return it.h / it.w;
  if (it.kind === "song") return 1;      // Suno cover art is square
  if (it.kind === "video") return 9 / 16;
  return natural.get(it.id) || 1;        // not measured yet: learn it when the picture arrives
}
const natural = new Map();
function tileHTML(it) {
  const onBoard = S.route === "board", key = keyOf(it), on = S.sel.has(key);
  const capBoard = onBoard ? it.section || S.board : null;
  const inner = it.kind === "video" ? `<video src="/file/${it.id}" poster="/thumb/${it.id}" muted loop playsinline preload="none"></video>` : media(it);
  const ph = it.lqip ? ` style="background-image:url(${it.lqip})"` : ""; // blurred preview until the picture fades in
  const drag = onBoard && S.bsort === "board" && !hasSections();
  const kind = it.kind !== "image" ? `<em>${kindName(it.kind)}</em>` : "";
  return `<div class="tile ${on ? "picked" : ""} ${S.focus === key ? "sel" : ""} ${seenPics.has(it.id) ? "ld" : ""}" ${drag ? `draggable="true"` : ""} data-id="${it.id}" data-key="${key}"${ph}>${inner}
    <button class="mbtn check start ${on ? "on" : ""}" data-tsel="${key}" title="Select (X)" aria-pressed="${on}">${on ? ICON.check : ""}</button>
    <button class="mbtn like end ${it.flag === 1 ? "on" : ""}" data-qlike="${it.id}" title="Like (L)" aria-pressed="${it.flag === 1}">${ICON.heart}</button>
    <div class="cap">${onBoard ? `<input data-cap="${it.id}" data-capb="${capBoard}" value="${esc(it.caption || "")}" placeholder="${esc(it.title || "Untitled")}">` : `<span>${esc(it.title || "Untitled")}</span>`}${kind}</div></div>`;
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
  const n = selIds().length, bar = $("#selBar");
  $("#gallery").classList.toggle("selecting", n > 0);
  bar.classList.toggle("hidden", !n);
  if (n) bar.innerHTML = `<b>${n} selected</b><button class="btn sm" data-bact="like">${ICON.heart}Like</button><button class="btn sm" data-bact="save">${ICON.board}Save to board</button><button class="btn sm" data-bact="link" title="Copy one link to these items for an agent">${ICON.ext}Copy link</button>${S.route === "board" ? `<button class="btn sm" data-bact="move" title="Take these off this board and put them on another, or into a section">${ICON.board}Move to…</button><button class="btn sm danger" data-bact="remove">Remove from board</button>` : ""}<button class="btn sm ghost" data-bact="all">Select all</button><button class="btn sm on" data-bact="clear">Done</button>`;
}
function emptyText() {
  if (S.f.query || S.f.kind || S.f.project || S.f.tag || S.likedOnly) return "Nothing matches. Turn off Liked or clear a filter chip in the search bar.";
  if (S.route === "board") return boardData?.children?.length ? "Nothing in these sections yet. In Organize, tap the circle on anything, then Save to board and pick a section." : "Nothing saved here yet. In Organize, tap the circle on anything, then Save to board. Agents can fill it too.";
  return "Nothing here yet.";
}
function paintGallery() {
  renderGalbar();
  const keys = new Set(S.items.map(keyOf)); for (const k of [...S.sel]) if (!keys.has(k)) S.sel.delete(k);
  eagerIds = new Set(S.items.slice(0, 16).map((x) => x.id));
  $("#gallery").innerHTML = hasSections() && S.bsort === "board" ? groupedHTML() : S.items.map(tileHTML).join("");
  layout();
  $("#galEmpty").textContent = emptyText();
  $("#galEmpty").classList.toggle("hidden", S.items.length > 0);
  renderSel();
}
// A board with sections, in board order: a header before each section's items, so a project reads top to bottom.
function groupedHTML() {
  const counts = new Map(); for (const it of S.items) counts.set(it.section, (counts.get(it.section) || 0) + 1);
  let last = null, html = "";
  for (const it of S.items) {
    if (it.section !== last) {
      last = it.section;
      const b = boardById(it.section), rel = b ? b.path.slice(boardData.path.length + 1).concat(it.section === S.board ? [] : [b.name]) : [];
      html += `<div class="ghead"><a href="#board/${it.section}">${rel.length ? rel.map((n, i) => i < rel.length - 1 ? `<span class="up">${esc(n)}</span>` : `<b>${esc(n)}</b>`).join(`<span class="sep">/</span>`) : `<b>On ${esc(boardData.name)}</b>`}</a><span class="n">${counts.get(it.section)}</span></div>`;
    }
    html += tileHTML(it);
  }
  return html;
}
// ---------- masonry ----------
// Pinterest-style: columns of --cell width, each tile goes to the shortest column, in reading order (left to right).
// Sizes come from ratio(), so a tile's place is final before its picture loads, and new tiles only add below.
const GAP = 2;
// Three layouts: masonry (staggered columns), square (an even grid, pictures cropped to squares) and full
// (even rows: every picture in a row shares one height and shows whole, like Midjourney's Full).
function place(el, x, y, w, h) {
  const pos = `${w}|${h}|${x}|${y}`;
  if (el._pos !== pos) { el._pos = pos; el.style.width = w + "px"; el.style.height = h + "px"; el.style.transform = `translate(${x}px,${y}px)`; }
}
function placeHead(el, W, top) { el.style.cssText = `position:absolute;left:0;width:${W}px;transform:translate(0,${top}px)`; return el.offsetHeight; }
function layout() {
  const g = $("#gallery"); if (!g || !g.children.length) { if (g) g.style.height = ""; return; }
  const W = g.clientWidth, cell = SIZES[S.size] || SIZES.medium;
  if (S.view === "full") return layoutRows(g, W, cell);
  const cols = innerWidth <= 640 ? 2 : Math.max(1, Math.floor((W + GAP) / (cell + GAP)));
  const cw = (W - GAP * (cols - 1)) / cols, heights = new Array(cols).fill(0);
  const byKey = new Map(S.items.map((x) => [keyOf(x), x]));
  for (const el of g.children) {
    if (el.classList.contains("ghead")) {         // a section header spans every column
      const top = Math.max(...heights);
      heights.fill(top + placeHead(el, W, top)); continue;
    }
    const it = byKey.get(el.dataset.key); if (!it) continue;
    let c = 0; for (let i = 1; i < cols; i++) if (heights[i] < heights[c] - 0.5) c = i;
    const h = Math.round(cw * (S.view === "square" ? 1 : ratio(it)));
    place(el, Math.round(c * (cw + GAP)), heights[c], cw, h); // only touches tiles whose place changed
    heights[c] += h + GAP;
  }
  g.style.height = Math.max(...heights) + "px";
}
// Even rows: fill a row at the target height until it is full, then scale the row to the exact width.
// A section's last row keeps the target height and sits left, so nothing gets blown up.
function layoutRows(g, W, cell) {
  const h0 = innerWidth <= 640 ? 130 : Math.round(cell * 0.75);
  const byKey = new Map(S.items.map((x) => [keyOf(x), x]));
  let top = 0, row = [], sum = 0;
  const flush = (last) => {
    if (!row.length) return;
    const h = last ? h0 : Math.min(h0 * 1.6, (W - GAP * (row.length - 1)) / sum);
    let x = 0;
    row.forEach((r, i) => {
      const x0 = Math.round(x), x1 = !last && i === row.length - 1 ? W : Math.round(x + r.a * h);
      place(r.el, x0, top, x1 - x0, Math.round(h)); x += r.a * h + GAP;
    });
    top += Math.round(h) + GAP; row = []; sum = 0;
  };
  for (const el of g.children) {
    if (el.classList.contains("ghead")) { flush(true); top += placeHead(el, W, top); continue; }
    const it = byKey.get(el.dataset.key); if (!it) continue;
    const a = Math.min(3, Math.max(0.4, 1 / ratio(it)));
    row.push({ el, a }); sum += a;
    if (sum * h0 + GAP * (row.length - 1) >= W) flush(false);
  }
  flush(true);
  g.style.height = Math.max(0, top - GAP) + "px";
}
// The next page loads by itself when the bottom of the gallery comes within a screen of view.
let loadingMore = false;
new IntersectionObserver((es) => {
  if (es.some((e) => e.isIntersecting) && S.route === "organize" && $("#loadMore") && !loadingMore) { loadingMore = true; renderOrganize(true); }
}, { root: $("#main"), rootMargin: "0px 0px 1200px 0px" }).observe($("#more"));
let layoutRaf = 0;
const relayout = () => { cancelAnimationFrame(layoutRaf); layoutRaf = requestAnimationFrame(layout); };
new ResizeObserver(relayout).observe($("#main"));
// Pictures fade in over their blurred preview. One not measured yet teaches the layout its shape (a one-time move).
document.addEventListener("load", (e) => {
  const img = e.target; if (!img.classList?.contains("pic")) return;
  img.classList.add("ok");
  const tile = img.closest(".tile"); if (tile) seenPics.add(tile.dataset.id); setTimeout(() => tile?.classList.add("ld"), 300); // after the fade
  const it = tile && S.items.find((x) => x.id === tile.dataset.id);
  if (it && !(it.w > 0) && !natural.has(it.id) && img.naturalWidth) { natural.set(it.id, img.naturalHeight / img.naturalWidth); relayout(); }
}, true);
async function renderOrganize(append = false) {
  $("#bhead").classList.add("hidden");
  const had = S.items.length;
  await fetchItems(append);
  if (append && $("#gallery").children.length) { // add the new page below; tiles already on screen stay untouched
    $("#gallery").insertAdjacentHTML("beforeend", S.items.slice(had).map(tileHTML).join(""));
    layout(); renderGalbar(); renderSel();
  } else paintGallery();
  $("#more").innerHTML = S.offset < S.total ? `<button class="btn" id="loadMore">Show more</button>` : "";
  loadingMore = false;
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
  boardData = await api("/boards/" + id + "?deep=1"); S.board = boardData.id;
  $("#bhead").classList.remove("hidden");
  $("#boardName").value = boardData.name; $("#boardDesc").value = boardData.description;
  await loadBoards(); // fresh tree: an agent may have added or moved sections since the last paint
  const anc = []; for (let b = boardById(boardData.parent_id); b; b = boardById(b.parent_id)) anc.unshift(b);
  $("#bcrumb").innerHTML = anc.length ? anc.map((b) => `<a href="#board/${b.id}">${esc(b.name)}</a>`).join(`<span class="sep">/</span>`) + `<span class="sep">/</span>` : "";
  $("#bcrumb").classList.toggle("hidden", !anc.length);
  const kids = boardData.children.map(boardById).filter(Boolean);
  $("#bsections").innerHTML = (kids.length ? `<span class="lbl">Sections</span>` : "") + kids.map((b) => `<a class="chip sect" href="#board/${b.id}">${esc(b.name)}<span class="count">${b.total}</span></a>`).join("")
    + `<button class="btn sm ghost" id="addSection">${ICON.plus}<span>${kids.length ? "Section" : "Add a section"}</span></button>`;
  $("#boardStatus").textContent = "";
  for (const it of boardData.items) { it.board_ids = it.in_boards || [it.section]; it.key = it.section + ":" + it.id; }
  // Board order on a project keeps each section whole (an image saved in two sections shows in both); other sorts show it once.
  S.items = boardView(boardData.items);
  if (!(hasSections() && S.bsort === "board")) { const seen = new Set(); S.items = S.items.filter((x) => !seen.has(x.id) && seen.add(x.id)); }
  S.total = new Set(S.items.map((x) => x.id)).size;
  paintGallery();
  $("#more").innerHTML = "";
}

function collage(items) {
  const three = items.slice(0, 3);
  return `<div class="col">${three.map((it) => `<div>${miniHTML(it, 240)}</div>`).join("")}${"<div></div>".repeat(Math.max(0, 3 - three.length))}</div>`;
}
async function renderBoards() {
  await loadBoards();
  const top = S.boards.filter((b) => !b.parent_id);
  const full = await Promise.all(top.map((b) => api("/boards/" + b.id + "?deep=1")));
  $("#boardGrid").innerHTML = full.map((b) => `<div class="bcard" data-board="${b.id}">${collage(b.items)}
    <div class="bm"><b>${esc(b.name)}</b><span>${b.total} saved${b.children.length ? ` · ${b.children.length} ${b.children.length === 1 ? "section" : "sections"}` : ""} · ${ago(b.updated_at)}</span></div>
    ${b.children.length ? `<div class="bsecs">${b.children.map((id) => `<a class="chip" href="#board/${id}">${esc(boardName(id))}</a>`).join("")}</div>` : b.description ? `<div class="desc">${esc(b.description)}</div>` : ""}</div>`).join("");
}

// ---------- detail ----------
async function openDetail(id, key) {
  if (!id) return;
  key = key || (S.detailKey && idOf(S.detailKey) === id ? S.detailKey : keyOf(S.items.find((x) => x.id === id) || { id }));
  S.detail = id; S.detailKey = key; S.focus = key;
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
  const idx = S.items.findIndex((x) => keyOf(x) === key);
  const lo = Math.max(0, idx - 12), near = S.items.slice(lo, idx + 13);
  $("#dfilm").innerHTML = near.map((n) => `<button data-film="${keyOf(n)}" class="${keyOf(n) === key ? "on" : ""}">${miniHTML(n, 90)}</button>`).join("");
  $("#dfilm .on")?.scrollIntoView({ block: "center" });
  if (location.hash !== "#item/" + id) history.replaceState(null, "", location.hash.startsWith("#item/") ? "#item/" + id : location.hash);
}
function closeDetail() { if (!S.detail) return; S.detail = null; $("#detail").classList.add("hidden"); $("#dstage").innerHTML = ""; if (location.hash.startsWith("#item/")) history.replaceState(null, "", S.route === "selection" ? location.pathname : "#" + S.route + (S.route === "board" ? "/" + S.board : "")); refreshMarks(); }
function stepDetail(d) { const i = S.items.findIndex((x) => keyOf(x) === S.detailKey); const n = S.items[i + d]; if (n) openDetail(n.id, keyOf(n)); }

// ---------- edits ----------
const targetIds = () => S.detail ? [S.detail] : S.sel.size ? selIds() : S.focus ? [idOf(S.focus)] : [];
async function patch(ids, body) {
  if (!ids.length) return;
  await Promise.all(ids.map((id) => api("/items/" + id, { method: "PATCH", body })));
  for (const it of S.items) if (ids.includes(it.id)) Object.assign(it, body); // every copy on a project
  if (S.detail) openDetail(S.detail, S.detailKey);
  if ("flag" in body && (body.flag === -1 || (S.likedOnly && body.flag === 0)) && !S.detail) { // gone from this view
    S.items = S.items.filter((x) => !ids.includes(x.id)); for (const k of [...S.sel]) if (ids.includes(idOf(k))) S.sel.delete(k); S.total = Math.max(0, S.total - ids.length); paintGallery();
  } else refreshMarks();
  if ("flag" in body) loadFacets();
  const what = "flag" in body ? ({ 1: "Liked", "-1": "Disliked, hidden from your library", 0: "Cleared" })[body.flag] : null;
  if (what) toast(ids.length > 1 ? `${what} · ${ids.length} items` : what);
}
// Update marks in place (never rebuild a tile: that would reload its picture and make it flash).
function refreshMarks() {
  const byKey = new Map(S.items.map((x) => [keyOf(x), x]));
  for (const el of $$("#gallery .tile")) {
    const it = byKey.get(el.dataset.key); if (!it) continue;
    const on = S.sel.has(el.dataset.key), liked = it.flag === 1;
    el.classList.toggle("picked", on); el.classList.toggle("sel", S.focus === el.dataset.key);
    const ck = el.querySelector("[data-tsel]"); if (ck) { ck.classList.toggle("on", on); ck.setAttribute("aria-pressed", on); ck.innerHTML = on ? ICON.check : ""; }
    const lk = el.querySelector("[data-qlike]"); if (lk) { lk.classList.toggle("on", liked); lk.setAttribute("aria-pressed", liked); }
  }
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
  for (const it of S.items) if (ids.includes(it.id)) { const set = new Set(it.board_ids || []); remove ? set.delete(boardId) : set.add(boardId); it.board_ids = [...set]; }
  setTarget(boardId);
  await loadBoards(); refreshMarks(); if (S.detail) openDetail(S.detail, S.detailKey);
  toast(`${remove ? "Removed from" : "Saved to"} ${boardName(boardId) || "board"}${ids.length > 1 ? ` · ${ids.length} items` : ""}`);
}
async function quickSave(ids) {
  if (S.target && boardName(S.target)) return saveTo(S.target, ids, { toggle: true });
  openPicker(null, ids);
}
// Board picker popover
let pickerIds = [], pickerMode = "save";
const PICK_TITLE = { save: "Save to board", move: "Move to board", nest: "Put this board inside" };
function openPicker(anchor, ids, mode = "save") {
  pickerIds = ids; pickerMode = mode;
  const pk = $("#picker");
  pk.innerHTML = `<div class="pkh">${PICK_TITLE[mode]}</div><input class="field sm" id="pkSearch" placeholder="Search boards" autocomplete="off"><div class="pklist" id="pkList"></div>
    ${mode === "nest" ? `<button class="pkrow pknew" data-pktop><span class="pkcov">${ICON.grid}</span><span class="pkname">Top level, not inside anything</span></button>` : `<button class="pkrow pknew" data-pknew><span class="pkcov">${ICON.plus}</span><span class="pkname">Create board</span></button>`}`;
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
  const ql = q.toLowerCase();
  const skip = pickerMode === "nest" ? new Set(subtreeIds(pickerIds[0])) : new Set();
  const list = S.boards.filter((b) => !skip.has(b.id) && (!ql || boardPath(b.id).toLowerCase().includes(ql)));
  const verb = { save: "Save", move: "Move", nest: "Put here" }[pickerMode];
  $("#pkList").innerHTML = list.map((b) => `<button class="pkrow" data-pkboard="${b.id}" style="padding-left:${q ? 4 : 4 + b.depth * 16}px"><span class="pkcov">${b.cover_id ? `<img src="/thumb/${b.cover_id}" alt="" onerror="this.remove()">` : ""}</span><span class="pkname"><span class="pkn">${esc(b.name)}</span>${q && b.path.length ? `<span class="pkpath">in ${esc(b.path.join(" / "))}</span>` : ""}</span>${pickerMode === "save" && ids.has(b.id) ? `<span class="pksaved">Saved</span>` : `<span class="btn sm primary">${verb}</span>`}</button>`).join("")
    || `<p class="muted" style="font-size:13px;padding:8px 10px">No board called that yet.</p>`;
}
const subtreeIds = (id) => { const out = []; const walk = (bid) => { out.push(bid); (boardById(bid)?.children || []).forEach(walk); }; walk(id); return out; };
// Move items: take them off this board (and its sections), then save them to the chosen board.
// Take the selected tiles off the section each one sits in (only that copy: the same image in another section stays).
async function removeSelected() {
  const bySec = new Map();
  for (const k of S.sel) { const sec = k.includes(":") ? k.split(":")[0] : S.board; if (!bySec.has(sec)) bySec.set(sec, []); bySec.get(sec).push(idOf(k)); }
  for (const [sec, ids] of bySec) await api(`/boards/${sec}/items`, { method: "DELETE", body: { ids } });
  return [...bySec.keys()];
}
async function moveItems(target, ids) {
  const from = await removeSelected();
  await api(`/boards/${target}/items`, { method: "POST", body: { ids } });
  S.sel.clear(); toast(`Moved ${ids.length} from ${from.length === 1 ? boardName(from[0]) : from.length + " sections"} to ${boardPath(target)}`);
  return renderBoard(S.board);
}
async function nestBoard(id, parent) {
  try { await api("/boards/" + id, { method: "PATCH", body: { parent } }); } catch (err) { return toast(err.message); }
  if (parent) { S.open.add(parent); store.set("openBoards", [...S.open]); }
  await loadBoards(); toast(parent ? `Moved into ${boardPath(parent)}` : "Moved to the top level");
  if (S.route === "board") renderBoard(S.board); else if (S.route === "boards") renderBoards();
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
  // ancestors of the open board stay expanded
  if (S.route === "board" && S.board !== S.openedFor) { // opening a board shows its sections in the tree, once (you can fold it again)
    S.openedFor = S.board;
    for (let b = boardById(S.board); b; b = boardById(b.parent_id)) if (b.children.length) S.open.add(b.id);
    store.set("openBoards", [...S.open]);
  }
  const shown = S.boards.filter((b) => { for (let p = boardById(b.parent_id); p; p = boardById(p.parent_id)) if (!S.open.has(p.id)) return false; return true; });
  $("#boardNav").innerHTML = shown.map((b) => `<a class="nav ${S.route === "board" && S.board === b.id ? "on" : ""}" href="#board/${b.id}" draggable="true" data-bnav="${b.id}" style="--depth:${b.depth}">${b.children.length ? `<button class="caret ${S.open.has(b.id) ? "open" : ""}" data-btoggle="${b.id}" aria-label="${S.open.has(b.id) ? "Collapse" : "Expand"}">${ICON.caret}</button>` : `<span class="dot ${S.target === b.id ? "target" : ""}" title="${S.target === b.id ? "Last board you saved to (B saves here)" : ""}"></span>`}<span class="bn" title="${esc(boardPath(b.id))}">${esc(b.name)}</span><span class="n">${b.total}</span></a>`).join("")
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
    if (c("[data-pkboard]")) { const ids = pickerIds, mode = pickerMode, bid = c("[data-pkboard]").dataset.pkboard; closePicker();
      if (mode === "move") return moveItems(bid, ids); if (mode === "nest") return nestBoard(ids[0], bid); return saveTo(bid, ids); }
    if (c("[data-pktop]")) { const ids = pickerIds; closePicker(); return nestBoard(ids[0], null); }
    if (c("[data-pknew]")) { const ids = pickerIds, mode = pickerMode; const name = prompt("Name the new board", $("#pkSearch")?.value || ""); if (!name) return; closePicker(); const b = await api("/boards", { method: "POST", body: { name } }); await loadBoards(); return mode === "move" ? moveItems(b.id, ids) : saveTo(b.id, ids); }
    return;
  }
  if (!$("#picker").classList.contains("hidden")) { closePicker(); if (!c("[data-bpick]")) return; }
  if (c("[data-bpick]")) { e.stopPropagation(); const id = c("[data-bpick]").dataset.bpick; return openPicker(c("[data-bpick]"), [id]); }
  if (c("[data-qsave]")) { e.stopPropagation(); return quickSave([c("[data-qsave]").dataset.qsave]); }
  if (c("[data-qlike]") || c("[data-qdislike]")) { e.stopPropagation(); const el = c("[data-qlike]") || c("[data-qdislike]"); const id = el.dataset.qlike || el.dataset.qdislike; const f = el.dataset.qlike ? 1 : -1; const it = S.items.find((x) => x.id === id); return patch([id], { flag: it?.flag === f ? 0 : f }); }
  if (c("[data-tsel]")) { e.stopPropagation(); return toggleSel(c("[data-tsel]").dataset.tsel, e.shiftKey); }
  if (c("#gallery.selecting .tile") && !c("input,.cap input,[data-qlike]")) return toggleSel(c(".tile").dataset.key, e.shiftKey);
  if (c("[data-bact]")) {
    const a = c("[data-bact]").dataset.bact, ids = selIds();
    if (a === "clear") { S.sel.clear(); refreshMarks(); return renderSel(); }
    if (a === "all") { S.items.forEach((x) => S.sel.add(keyOf(x))); refreshMarks(); return renderSel(); }
    if (a === "like") return patch(ids, { flag: 1 });
    if (a === "save") return openPicker(c("[data-bact]"), ids);
    if (a === "link") return copySelection(ids);
    if (a === "move") return openPicker(c("[data-bact]"), ids, "move");
    if (a === "remove") { const from = await removeSelected(); S.sel.clear(); toast(`Removed ${ids.length} from ${from.length === 1 ? boardName(from[0]) : from.length + " sections"}`); return renderBoard(S.board); }
  }
  if (c("[data-btoggle]")) { e.preventDefault(); e.stopPropagation(); const id = c("[data-btoggle]").dataset.btoggle; S.open.has(id) ? S.open.delete(id) : S.open.add(id); store.set("openBoards", [...S.open]); return loadBoards(); }
  if (c("#addSection")) { const name = prompt(`Name the new section inside “${boardData.name}”`); if (!name) return; await api("/boards", { method: "POST", body: { name, parent: S.board } }); S.open.add(S.board); store.set("openBoards", [...S.open]); await loadBoards(); return renderBoard(S.board); }
  if (c("#boardMove")) return openPicker(c("#boardMove"), [S.board], "nest");
  if (c("#copySelLink")) return copyText(location.origin + location.pathname).then(() => toast("Link copied"));
  if (c("#likedOnly")) { S.likedOnly = !S.likedOnly; store.set("likedOnly", S.likedOnly); $("#main").scrollTop = 0; return render(); }
  if (c("#filterBtn")) { $("#filters").classList.toggle("hidden"); renderFilters(); return renderGalbar(); }
  if (c("#reshuffle")) { S.shuffleSeed++; $("#main").scrollTop = 0; return render(); }
  if (c(".tile") && !c("input,video[controls],audio")) { S.focus = c(".tile").dataset.key; return openDetail(c(".tile").dataset.id, S.focus); }
  if (c("[data-film]")) { const k = c("[data-film]").dataset.film; return openDetail(idOf(k), k); }
  if (c("#dclose")) return closeDetail();
  if (c("[data-dflag]")) { const f = Number(c("[data-dflag]").dataset.dflag); const it = await api("/items/" + S.detail); return patch([S.detail], { flag: it.flag === f ? 0 : f }); }
  if (c("[data-untag]")) { const it = await api("/items/" + S.detail); await patch([S.detail], { tags: it.tags.filter((x) => x !== c("[data-untag]").dataset.untag) }); return loadFacets(); }
  if (c("[data-dunboard]")) { const bid = c("[data-dunboard]").dataset.dunboard; await api(`/boards/${bid}/items`, { method: "DELETE", body: { ids: [S.detail] } }); const it = S.items.find((x) => x.id === S.detail); if (it) it.board_ids = (it.board_ids || []).filter((x) => x !== bid); loadBoards(); return openDetail(S.detail); }
  if (c("[data-goproject]")) { e.preventDefault(); const p = c("[data-goproject]").dataset.goproject; closeDetail(); S.f.project = p; renderFilters(); if (S.route === "organize") return render(); location.hash = "organize"; return; }
  if (c("[data-fkind]")) return setFilter("kind", c("[data-fkind]").dataset.fkind || null);
  if (c("[data-fproject]")) { const p = c("[data-fproject]").dataset.fproject; return setFilter("project", S.f.project === p ? null : p); }
  if (c("[data-ftag]")) { const g = c("[data-ftag]").dataset.ftag; return setFilter("tag", S.f.tag === g ? null : g); }
  if (c("[data-unf]")) { const k = c("[data-unf]").dataset.unf; return setFilter(k, null); }
  if (c("#loadMore")) { if (loadingMore) return; loadingMore = true; return renderOrganize(true); }
  if (c(".bcard a")) return;
  if (c(".bcard")) { location.hash = "board/" + c(".bcard").dataset.board; return; }
  if (c("#newBoard")) { const name = prompt("Name the new board"); if (!name) return; const b = await api("/boards", { method: "POST", body: { name } }); setTarget(b.id); location.hash = "board/" + b.id; return; }
  if (c("#boardDelete")) { if (!confirm(`Delete “${boardData.name}”? The work stays in your library${boardData.children.length ? ", and its sections move up a level" : ""}.`)) return; await api("/boards/" + S.board, { method: "DELETE" }); location.hash = "boards"; return; }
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
  if (c("#sideToggle") || c("#sideShow")) return toggleSide();
  if (c("#keysBtn")) return $("#keys").classList.remove("hidden");
  if (c("#keysClose") || t.id === "keys") return $("#keys").classList.add("hidden");
});
function toggleSel(key, range) {
  const keys = S.items.map(keyOf);
  if (range && S.anchor && keys.includes(S.anchor)) { const [a, b] = [keys.indexOf(S.anchor), keys.indexOf(key)].sort((x, y) => x - y); keys.slice(a, b + 1).forEach((x) => S.sel.add(x)); }
  else { S.sel.has(key) ? S.sel.delete(key) : S.sel.add(key); S.anchor = key; }
  refreshMarks(); renderSel();
}
document.addEventListener("change", (e) => {
  if (e.target.id === "sort") { if (S.route === "board" || S.route === "selection") { S.bsort = e.target.value; store.set("bsort", S.bsort); } else { S.sort = e.target.value; store.set("sort", S.sort); } $("#main").scrollTop = 0; render(); }
  if (e.target.dataset.cap) api(`/boards/${e.target.dataset.capb || S.board}/caption`, { method: "PUT", body: { id: e.target.dataset.cap, caption: e.target.value } });
});
document.addEventListener("focusout", (e) => { if (e.target.id === "noteIn" && S.detail) api("/items/" + S.detail, { method: "PATCH", body: { note: e.target.value } }); });
$("#boardName").addEventListener("change", async (e) => { await api("/boards/" + S.board, { method: "PATCH", body: { name: e.target.value } }); loadBoards(); });
$("#boardDesc").addEventListener("change", (e) => api("/boards/" + S.board, { method: "PATCH", body: { description: e.target.value } }));
let searchT;
$("#search").addEventListener("input", (e) => { clearTimeout(searchT); searchT = setTimeout(() => { S.f.query = e.target.value.trim(); $("#main").scrollTop = 0; if (S.route === "boards") location.hash = "organize"; else render(); }, 230); });
$("#projectFilter").addEventListener("input", renderFilters);
document.addEventListener("input", (e) => { if (e.target.id === "pkSearch") renderPickerList(e.target.value); });
// ---------- layout + size menu ----------
const SIZES = { tiny: 150, small: 210, medium: 300, large: 460 };
function setView(view, size) {
  if (view) { S.view = view; store.set("view", view); }
  if (size) { S.size = size; store.set("cellSize", size); document.documentElement.style.setProperty("--cell", SIZES[size] + "px"); }
  for (const b of document.querySelectorAll("#viewbox [data-view]")) { b.classList.toggle("on", b.dataset.view === S.view); b.setAttribute("aria-checked", b.dataset.view === S.view); }
  for (const b of document.querySelectorAll("#viewbox [data-size]")) { b.classList.toggle("on", b.dataset.size === S.size); b.setAttribute("aria-checked", b.dataset.size === S.size); }
  layout();
}
function viewMenu(open) { $("#viewMenu").classList.toggle("hidden", !open); $("#viewMenuBtn").setAttribute("aria-expanded", open); }
document.addEventListener("click", (e) => {
  const t = e.target.closest("#viewbox [data-view], #viewbox [data-size], #viewMenuBtn");
  if (!t) { if (!e.target.closest("#viewMenu")) viewMenu(false); return; }
  if (t.id === "viewMenuBtn") return viewMenu($("#viewMenu").classList.contains("hidden"));
  setView(t.dataset.view, t.dataset.size);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#viewMenu").classList.contains("hidden")) { viewMenu(false); $("#viewMenuBtn").focus(); } }, true);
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
  const all = boardData.items.filter((i) => i.section === S.board).map((i) => i.id), from = all.indexOf(dragId);
  const ids = all.filter((i) => i !== dragId), to = ids.indexOf(over.dataset.id);
  ids.splice(from < all.indexOf(over.dataset.id) ? to + 1 : to, 0, dragId); // land where the target was
  dragId = null; await api(`/boards/${S.board}/order`, { method: "PUT", body: { ids } }); renderBoard(S.board);
});
$("#gallery").addEventListener("dragend", () => { dragId = null; $$("#gallery .tile").forEach((x) => x.classList.remove("over", "dragging")); });

let dragBoard = null;
$("#side").addEventListener("dragstart", (e) => { const a = e.target.closest?.("[data-bnav]"); if (!a) return; dragBoard = a.dataset.bnav; e.dataTransfer.effectAllowed = "move"; a.classList.add("dragging"); });
$("#side").addEventListener("dragover", (e) => { if (!dragBoard) return; const a = e.target.closest("[data-bnav]") || e.target.closest("#boardsTop"); if (!a || subtreeIds(dragBoard).includes(a.dataset.bnav)) return; e.preventDefault(); $$("#side .over").forEach((x) => x.classList.remove("over")); a.classList.add("over"); });
$("#side").addEventListener("dragleave", (e) => e.target.closest?.(".over")?.classList.remove("over"));
$("#side").addEventListener("drop", (e) => { if (!dragBoard) return; e.preventDefault(); const a = e.target.closest("[data-bnav]"), id = dragBoard; dragBoard = null; $$("#side .over, #side .dragging").forEach((x) => x.classList.remove("over", "dragging"));
  if (a && a.dataset.bnav !== id) return nestBoard(id, a.dataset.bnav); if (e.target.closest("#boardsTop")) return nestBoard(id, null); });
$("#side").addEventListener("dragend", () => { dragBoard = null; $$("#side .over, #side .dragging").forEach((x) => x.classList.remove("over", "dragging")); });

function moveFocus(d) {
  const keys = S.items.map(keyOf); if (!keys.length) return;
  let i = keys.indexOf(S.focus); i = i < 0 ? 0 : Math.max(0, Math.min(keys.length - 1, i + d));
  S.focus = keys[i];
  $$("#gallery .tile.sel").forEach((el) => el.classList.remove("sel")); const el = $(`#gallery .tile[data-key="${S.focus}"]`); el?.classList.add("sel"); el?.scrollIntoView({ block: "nearest" });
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
  if (e.metaKey || e.ctrlKey || e.altKey) { if (e.key === "a" && VIEW[S.route] === "v-gallery" && !S.detail) { e.preventDefault(); S.items.forEach((x) => S.sel.add(keyOf(x))); refreshMarks(); renderSel(); } return; }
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
  if ((k === "Enter" || k === " " || lower === "e") && S.focus) { e.preventDefault(); return openDetail(idOf(S.focus), S.focus); }
  if (k === "Escape") { if (S.sel.size) { S.sel.clear(); refreshMarks(); return renderSel(); } $("#filters").classList.add("hidden"); renderFilters(); if (VIEW[S.route] === "v-gallery") renderGalbar(); }
});
window.addEventListener("hashchange", route);
function toggleSide() { const hid = document.documentElement.classList.toggle("noside"); store.set("sideHidden", hid); (hid ? $("#sideShow") : $("#sideToggle")).focus({ preventScroll: true }); }
function themeLabel() { $("#themeLabel").textContent = getComputedStyle(document.documentElement).colorScheme === "dark" ? "Light Mode" : "Dark Mode"; }

// ---------- boot ----------
{ // the old slider stored a pixel width: start from the nearest preset
  const old = Number(store.get("size", 0)), near = old ? Object.entries(SIZES).sort((a, b) => Math.abs(a[1] - old) - Math.abs(b[1] - old))[0][0] : "medium";
  setView(null, store.get("cellSize", near));
}
themeLabel();
await Promise.all([loadFacets(), loadBoards()]);
await route();
