// App state and every action that changes it. Components read slices with useMoody(selector) and call the
// actions below; nothing else talks to the server. Preferences persist in localStorage under "moody:*",
// the same keys the old page used, so layout, sort, Liked and the last board carry over.
import { create } from "zustand";
import { toast } from "sonner";
import { api } from "./api";
import { copyText, plural } from "./format";
import type { Board, BoardWithItems, Facets, Item, ItemDetail, Selection, Size, Sort, Stack, View } from "./types";
import { itemHref, pageHref, readLocation, type Route } from "./routes";
import { SIZES } from "./layout";

// ---------- preferences ----------
export const prefs = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem("moody:" + k);
      return v == null ? d : (JSON.parse(v) as T) ?? d;
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem("moody:" + k, JSON.stringify(v));
    } catch {
      /* private mode */
    }
  },
};

function initialSize(): Size {
  const saved = prefs.get<Size | null>("cellSize", null);
  if (saved && saved in SIZES) return saved;
  const old = Number(prefs.get("size", 0)); // the old slider stored a pixel width: start from the nearest preset
  if (!old) return "medium";
  return (Object.entries(SIZES) as [Size, number][]).sort((a, b) => Math.abs(a[1] - old) - Math.abs(b[1] - old))[0][0];
}

// ---------- keys ----------
// On a project an image saved in two sections shows twice, once per section, so selection, focus and the
// detail view track "section:id"; everywhere else the key is just the item id.
export const keyOf = (it: Pick<Item, "id" | "key">) => it.key || it.id;
export const idOf = (key: string) => String(key).split(":").pop()!;

export interface Filters { /** one kind, or several with commas (see KIND_FILTERS) */ kind: string | null; project: string | null; tag: string | null; query: string }
export type PickerMode = "save" | "move" | "nest";
export interface Picker { mode: PickerMode; ids: string[]; rect: DOMRect | null }
export type Dialog =
  | { kind: "name"; title: string; description?: string; initial: string; confirmLabel: string; placeholder?: string; multiline?: boolean; resolve: (v: string | null) => void }
  | { kind: "confirm"; title: string; description: string; confirmLabel: string; resolve: (ok: boolean) => void };

export interface MoodyState {
  route: Route;
  f: Filters;
  /** what the gallery shows, in order */
  items: Item[];
  total: number;
  offset: number;
  loadingMore: boolean;
  boards: Board[];
  facets: Facets | null;
  pendingSection: string | null;
  folded: Set<string>;
  historyItems: Item[] | null;
  /** the open board, with every section's items (?deep=1) */
  boardData: BoardWithItems | null;
  /** storyboards inside the open project: each shows as one tile, and its panels stay out of the gallery */
  stacks: Stack[];
  /** how many panels across an open storyboard shows */
  sbCols: number;
  /** an open storyboard's panel, large, is stepping on by itself at each panel's seconds */
  sbPlaying: boolean;
  selData: Selection | null;
  sel: Set<string>;
  anchor: string | null;
  focus: string | null;
  detail: { id: string; key: string; version?: number } | null;
  detailItem: ItemDetail | null;
  picker: Picker | null;
  dialog: Dialog | null;
  /** bumps when the board list changes shape, so the Moodboards page refetches its covers */
  boardsVersion: number;
  /** bumps when a picture teaches the layout its shape */
  naturalVersion: number;
  openedFor: string | null;
  shuffleSeed: number;
  keysOpen: boolean;
  // preferences
  view: View;
  size: Size;
  sort: Sort;
  bsort: Sort;
  likedOnly: boolean;
  target: string | null;
  open: Set<string>;
  sideOpen: boolean;
  theme: "light" | "dark";
}

const initialTheme = (): "light" | "dark" =>
  document.documentElement.dataset.theme === "dark" ? "dark" : "light";

export const useMoody = create<MoodyState>(() => ({
  route: { name: location.hash || location.pathname.startsWith("/s/") ? "organize" : "journal" },
  f: { kind: null, project: null, tag: null, query: "" },
  items: [],
  total: 0,
  offset: 0,
  loadingMore: false,
  boards: [],
  facets: null,
  pendingSection: null,
  folded: new Set(),
  historyItems: null,
  boardData: null,
  stacks: [],
  sbCols: prefs.get("sbCols", 0) || (innerWidth < 900 ? 2 : 4),
  sbPlaying: false,
  selData: null,
  sel: new Set(),
  anchor: null,
  focus: null,
  detail: null,
  detailItem: null,
  picker: null,
  dialog: null,
  boardsVersion: 0,
  naturalVersion: 0,
  openedFor: null,
  shuffleSeed: 1 + Math.floor(Math.random() * 1e6),
  keysOpen: false,
  view: prefs.get<View>("view", "masonry"),
  size: initialSize(),
  sort: prefs.get<Sort>("sort", "new"),
  bsort: prefs.get<Sort>("bsort", "board"),
  likedOnly: prefs.get("likedOnly", false),
  target: prefs.get<string | null>("target", null),
  open: new Set(prefs.get<string[]>("openBoards", [])),
  sideOpen: !prefs.get("sideHidden", false),
  theme: initialTheme(),
}));

const get = useMoody.getState;
const set = useMoody.setState;

// ---------- derived ----------
export const currentBoard = (s: MoodyState) => s.route.name === "board" ? s.route.arg ?? null : null;
export const boardById = (id: string | null | undefined) => (id ? get().boards.find((b) => b.id === id) : undefined);
export const boardName = (id: string | null | undefined) => boardById(id)?.name;
export const boardPath = (id: string) => {
  const b = boardById(id);
  return b ? [...b.path, b.name].join(" / ") : "";
};
export const subtreeIds = (id: string) => {
  const out: string[] = [];
  const walk = (bid: string) => {
    out.push(bid);
    (boardById(bid)?.children || []).forEach(walk);
  };
  walk(id);
  return out;
};
export const isBoardLike = (r: Route) => r.name === "board" || r.name === "selection";
export const hasSections = (s: MoodyState = get()) => !s.historyItems && s.route.name === "board" && (s.boardData?.children.length || 0) > 0;
/** The open board is a storyboard. Known from the board list before its panels arrive, so the sheet opens at once. */
export const isStoryboard = (s: MoodyState = get()) =>
  s.route.name === "board" && !!s.route.arg && (s.boards.find((b) => b.id === s.route.arg)?.kind ?? (s.boardData?.id === s.route.arg ? s.boardData.kind : "")) === "storyboard";
export const selIds = (s: MoodyState = get()) => [...new Set([...s.sel].map(idOf))];
/** The tile under the pointer. Not state: nothing redraws as the pointer crosses the gallery. */
let hovered: string | null = null;
export const setHovered = (key: string | null) => { hovered = key; };
/** The one tile a key acts on: the tile under the pointer, or else the one the arrows are on. */
export const currentKey = (s: MoodyState = get()) => {
  if (hovered && !document.querySelector(`[data-key="${CSS.escape(hovered)}"]`)) hovered = null; // it has left the page
  return hovered ?? s.focus;
};
/** What a key or the selection bar acts on: the item open large, or the selection, or else the current tile. */
export const targetIds = () => {
  const s = get(), key = currentKey(s);
  return s.detail ? [s.detail.id] : s.sel.size ? selIds(s) : key ? [idOf(key)] : [];
};

/** Learned height/width of pictures the server hasn't measured yet. */
export const natural = new Map<string, number>();
let naturalRaf = 0;
export function learnRatio(id: string, r: number) {
  if (natural.has(id)) return;
  natural.set(id, r);
  cancelAnimationFrame(naturalRaf);
  naturalRaf = requestAnimationFrame(() => set((s) => ({ naturalVersion: s.naturalVersion + 1 })));
}
/** Pictures already shown once: on any redraw they appear at once, with no fade or blur. */
export const seenPics = new Set<string>();

// ---------- scrolling ----------
let mainEl: HTMLElement | null = null;
export const setMainEl = (el: HTMLElement | null) => { mainEl = el; };
export const scrollTop = () => mainEl?.scrollTo({ top: 0 });

// ---------- dialogs (in place of prompt() and confirm()) ----------
export const askName = (title: string, initial = "", opts: { description?: string; confirmLabel?: string; placeholder?: string; multiline?: boolean } = {}) =>
  new Promise<string | null>((resolve) =>
    set({ dialog: { kind: "name", title, initial, ...opts, confirmLabel: opts.confirmLabel || "Create", resolve } }));
export const askConfirm = (title: string, description: string, confirmLabel = "Delete") =>
  new Promise<boolean>((resolve) => set({ dialog: { kind: "confirm", title, description, confirmLabel, resolve } }));
export const closeDialog = () => set({ dialog: null });

// ---------- loading ----------
const PAGE = 120;
let itemsSeq = 0;

export async function loadFacets() {
  const facets = await api<Facets>("/facets");
  set({ facets });
}

export async function loadBoards() {
  const boards = await api<Board[]>("/boards");
  const s = get();
  const patch: Partial<MoodyState> = { boards };
  if (s.target && !boards.some((b) => b.id === s.target)) { patch.target = null; prefs.set("target", null); }
  // Opening a board shows its sections in the tree, once (you can fold it again).
  if (s.route.name === "board" && s.route.arg && s.route.arg !== s.openedFor) {
    const open = new Set(s.open);
    const byId = new Map(boards.map((b) => [b.id, b]));
    for (let b = byId.get(s.route.arg); b; b = b.parent_id ? byId.get(b.parent_id) : undefined) if (b.children.length) open.add(b.id);
    prefs.set("openBoards", [...open]);
    patch.open = open;
    patch.openedFor = s.route.arg;
  }
  set(patch);
}

async function fetchItems(append: boolean) {
  const s = get(), f = s.f, seq = ++itemsSeq;
  const p = new URLSearchParams({ limit: String(PAGE), sort: s.sort, offset: String(append ? s.offset : 0) });
  if (f.query) p.set("query", f.query);
  if (f.kind) p.set("kind", f.kind);
  if (f.project) p.set("project", f.project);
  if (f.tag) p.set("tag", f.tag);
  if (s.sort === "random") p.set("seed", String(s.shuffleSeed));
  if (s.likedOnly) p.set("flag", "1");
  const r = await api<{ items: Item[]; total: number }>("/items?" + p);
  if (seq !== itemsSeq || get().route.name !== "organize") return; // a newer query started; drop this one
  const cur = get();
  set({
    offset: (append ? cur.offset : 0) + r.items.length,
    items: append ? cur.items.concat(r.items) : r.items,
    total: r.total,
    ...(append ? {} : { sel: new Set<string>(), focus: null }),
  });
}

export async function loadMore() {
  const s = get();
  if (s.route.name !== "organize" || s.loadingMore || s.offset >= s.total) return;
  set({ loadingMore: true });
  try { await fetchItems(true); } finally { set({ loadingMore: false }); }
}

type Narrowing = Pick<MoodyState, "f" | "likedOnly">;
type Loaded = Pick<MoodyState, "route" | "boardData" | "historyItems" | "selData">;

/** The test a board or selection runs on each item. `skip` leaves one filter out. */
function matcher({ f, likedOnly }: Narrowing, skip?: "kind" | "project" | "tag") {
  const terms = (f.query || "").toLowerCase().split(/\s+/).filter(Boolean);
  const kinds = skip === "kind" ? null : f.kind?.split(",");
  const project = skip === "project" ? null : f.project, tag = skip === "tag" ? null : f.tag;
  return (it: Item) =>
    it.flag >= 0 && (!likedOnly || it.flag === 1) && (!kinds || kinds.includes(it.kind)) && (!project || it.project === project) && (!tag || it.tags.includes(tag))
    && terms.every((t) => `${it.title} ${it.project || ""} ${it.body || ""} ${it.tags.join(" ")} ${it.caption || ""}`.toLowerCase().includes(t));
}

/** Everything a board or shared selection has loaded, before any filter. While History is open, that is History's media. */
const loadedItems = (s: Loaded) =>
  s.route.name === "selection" ? s.selData?.items : s.route.name === "board" ? s.historyItems ?? s.boardData?.items : undefined;

/** The choices Filter offers. In Organize they cover the library. On a board or shared selection they cover only what it
 *  holds: each count is what choosing that row would show, with search, Liked and the other two filters left as they are. */
export function viewFacets(s: Loaded & Narrowing & Pick<MoodyState, "facets">): Facets | null {
  const pool = loadedItems(s);
  if (!pool) return s.facets;
  const tally = <K extends string>(skip: "kind" | "project" | "tag", keys: (it: Item) => K[], on?: K | null) => {
    const ok = matcher(s, skip), seen = new Set<string>(), n = new Map<K, number>();
    for (const it of pool) {
      if (seen.has(it.id) || !ok(it)) continue; // an item saved in two sections counts once, as in the board's total
      seen.add(it.id);
      for (const k of keys(it)) n.set(k, (n.get(k) || 0) + 1);
    }
    if (on && !n.has(on)) n.set(on, 0); // the one that is on stays listed, so it can be turned off
    return { n, total: seen.size };
  };
  const kinds = tally("kind", (it) => [it.kind]);
  const projects = tally("project", (it) => (it.project ? [it.project] : []), s.f.project);
  const tags = tally("tag", (it) => it.tags, s.f.tag);
  // Projects keep the library's order, newest work first, whatever else is filtered.
  const latest = new Map<string, number>();
  for (const it of pool) if (it.project) latest.set(it.project, Math.max(latest.get(it.project) || 0, it.created_at));
  return {
    total: kinds.total,
    kinds: [...kinds.n].map(([kind, n]) => ({ kind, n })),
    projects: [...projects.n].map(([project, n]) => ({ project, n })).sort((a, b) => (latest.get(b.project) || 0) - (latest.get(a.project) || 0)),
    tags: [...tags.n].map(([tag, n]) => ({ tag, n })).sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag)),
  };
}

/** Boards and selections load whole; filters, Liked and sort run here so they behave the same as in Organize. */
function boardView(items: Item[]) {
  const { bsort, shuffleSeed } = get();
  const out = items.filter(matcher(get()));
  if (bsort === "new") out.sort((a, b) => b.created_at - a.created_at);
  if (bsort === "old") out.sort((a, b) => a.created_at - b.created_at);
  if (bsort === "random") {
    const h = (id: string) => { let x = shuffleSeed; for (const ch of id) x = (x * 31 + ch.charCodeAt(0)) % 1000003; return x; };
    out.sort((a, b) => h(a.id) - h(b.id));
  }
  return out;
}

// Folded sections still contribute to board totals and filtered heading counts.
export function visibleItems(s: MoodyState) {
  if (!s.folded.size || !hasSections(s) || s.bsort !== "board") return s.items;
  return s.items.filter((item) => !s.folded.has(item.section!));
}

export function toggleSection(section: string) {
  const s = get();
  if (!s.route.arg || !hasSections(s) || s.bsort !== "board") return;
  const folded = new Set(s.folded);
  if (folded.has(section)) folded.delete(section);
  else folded.add(section);
  prefs.set("folded:" + s.route.arg, [...folded]);
  set({ folded, ...pruneSel(visibleItems({ ...s, folded })) });
}

function pruneSel(items: Item[]) {
  const keys = new Set(items.map(keyOf)), sel = new Set([...get().sel].filter((k) => keys.has(k)));
  const { focus, anchor } = get();
  return {
    ...(sel.size === get().sel.size ? {} : { sel }),
    focus: focus && keys.has(focus) ? focus : null,
    anchor: anchor && keys.has(anchor) ? anchor : null,
  };
}

/** Re-derive the gallery from the loaded board or selection (after a filter, sort or Liked change). */
export function showHistory(items: Item[] | null) {
  set({historyItems:items,focus:null,sel:new Set()});
  applyBoardView();
}

function applyBoardView() {
  const s = get();
  if (s.route.name === "selection" && s.selData) {
    const items = boardView(s.selData.items);
    return set({ items, total: items.length, ...pruneSel(items) });
  }
  if (s.route.name !== "board" || !s.boardData) return;
  // A storyboard is its panels in order: search, filters, Liked and sort do not apply to it.
  if (s.boardData.kind === "storyboard" && !s.historyItems) {
    const panels = s.boardData.items;
    return set({ items: panels, total: panels.length, stacks: [], ...pruneSel(panels) });
  }
  // Storyboards inside a project show as one tile each. Their panels stay out of the gallery, and the tiles step
  // aside while anything narrows the page, since a storyboard is not one of the things being looked for.
  const kinds = new Map(s.boards.map((b) => [b.id, b]));
  const inStack = (it: Item) => !!it.section && it.section !== s.route.arg && kinds.get(it.section)?.kind === "storyboard";
  const narrowed = !!(s.f.query || s.f.kind || s.f.project || s.f.tag || s.likedOnly);
  const stacks: Stack[] = [];
  if (!s.historyItems) for (const it of s.boardData.items) {
    if (!inStack(it)) continue;
    let st = stacks.find((x) => x.board.id === it.section);
    if (!st) stacks.push(st = { board: kinds.get(it.section!)!, panels: [] });
    st.panels.push(it);
  }
  set({ stacks: narrowed ? [] : stacks });
  let items = boardView(s.historyItems ?? s.boardData.items.filter((it) => !inStack(it)));
  // Board order on a project keeps each section whole (an image saved in two sections shows in both); other sorts show it once.
  if (!(hasSections(s) && s.bsort === "board")) {
    const seen = new Set<string>();
    items = items.filter((x) => !seen.has(x.id) && !!seen.add(x.id));
  }
  set({ items, total: new Set(items.map((x) => x.id)).size, ...pruneSel(visibleItems({ ...s, items })) });
}

let boardSeq = 0;
export async function renderBoard(id: string) {
  if (currentBoard(get()) !== id) return;
  const seq = ++boardSeq;
  const bd = await api<BoardWithItems>(`/boards/${encodeURIComponent(id)}?deep=1`);
  for (const it of bd.items) { it.board_ids = it.in_boards || [it.section!]; it.key = it.section + ":" + it.id; }
  const folded = new Set(prefs.get<string[]>("folded:" + bd.id, []));
  if (seq !== boardSeq || currentBoard(get()) !== id) return;
  set({ folded, boardData: bd });
  await loadBoards(); // fresh tree: an agent may have added or moved sections since the last paint
  if (seq === boardSeq && currentBoard(get()) === id) applyBoardView();
}

async function renderSelection(id: string) {
  const s = get();
  if (!s.selData || s.selData.id !== id) {
    const selData = await api<Selection>("/selections/" + id).catch(() => ({ id, items: [] as Item[] }));
    if (get().route.name !== "selection" || get().route.arg !== id) return;
    set({ selData });
  }
  applyBoardView();
}

export async function render() {
  const r = get().route;
  if (r.name === "organize") return fetchItems(false);
  if (r.name === "boards") { await loadBoards(); return set((s) => ({ boardsVersion: s.boardsVersion + 1 })); }
  if (r.name === "board" && r.arg) return renderBoard(r.arg);
  if (r.name === "selection" && r.arg) return renderSelection(r.arg);
}

// ---------- routing ----------
// Both native links and History API writes arrive here. Only a page change needs a new gallery.
let routeSeq = 0;
let pageReady = false;
export async function route() {
  const seq = ++routeSeq;
  const { page, item, version } = readLocation(location);
  // Some browsers trust loopback but not *.localhost. Switch before the first
  // viewing so asking for the mic never reloads a clip or advances the queue.
  if (page.name === "shorts" && page.arg !== "analytics" && location.origin === "http://moody.localhost" &&
      !window.isSecureContext && !navigator.mediaDevices?.getUserMedia) {
    const local = new URL(location.href);
    local.host = "127.0.0.1:5230";
    return location.replace(local.href);
  }
  if (page.name !== "selection" && location.pathname.startsWith("/s/")) {
    history.replaceState(null, "", "/" + location.hash);
  }
  const cur = get().route;
  const changed = page.name !== cur.name || page.arg !== cur.arg;
  if (!pageReady || changed) {
    pageReady = false;
    const restore = storyboardTransition(page);
    hovered = null;
    ++itemsSeq; // A late Organize response must not replace this board's tiles.
    set({
      route: page, sel: new Set(), focus: null, anchor: null, historyItems: null,
      boardData: null, stacks: [], items: [], offset: 0, total: 0, pendingSection: null,
      detail: null, detailItem: null, sbPlaying: false,
      ...(page.section ? { bsort: "board" } : {}),
    });
    if (changed) scrollTop(); // not on first load, when the journal may already be back at its saved place
    await render();
    if (seq !== routeSeq) return;
    pageReady = true;
    if (restore) requestAnimationFrame(() => requestAnimationFrame(() => {
      if (seq === routeSeq) mainEl?.scrollTo({ top: restore });
    }));
    if (page.section || item) revealDestination(page.section, item, version);
  } else if (page.section !== cur.section) {
    set({ route: page, pendingSection: null });
    if (!item && !get().detail && page.section) {
      set({ historyItems: null, bsort: "board" });
      applyBoardView();
      revealDestination(page.section);
    }
  }

  if (!item) {
    set({ detail: null, detailItem: null, sbPlaying: false });
    return;
  }
  const items = get().items;
  const tile = items.find((it) => it.id === item && (!page.section || it.section === page.section))
    ?? items.find((it) => it.id === item);
  return loadDetail(item, tile?.key ?? item, version);
}

function revealDestination(anchor?: string, item?: string, version?: number) {
  const s = get();
  if (!s.boardData) return;
  const tiles = s.boardData.items;
  const matches = item && version == null ? tiles.filter((it) => it.id === item) : [];
  const tile = matches.find((it) => it.section === anchor) ?? matches[0];
  const section = anchor && hasSections(s) && tiles.some((it) => it.section === anchor && it.flag >= 0) ? anchor : null;
  if (anchor && !section) toast("This section is empty or no longer on this board.");
  // Reveal a linked tile or section without changing saved filter and fold preferences.
  const hiddenTile = tile && tile.flag >= 0 && !s.items.some((it) => it.id === item);
  const hiddenSection = section && !s.items.some((it) => it.section === section);
  if (hiddenTile || hiddenSection) {
    set({ likedOnly: false, f: { kind: null, project: null, tag: null, query: "" } });
    applyBoardView();
  }
  const folded = new Set(s.folded);
  if (section) folded.delete(section);
  if (tile?.section) folded.delete(tile.section);
  set({ folded, pendingSection: section });
}

export const go = (hash: string) => { location.hash = hash; };

// Opening creates one entry over the gallery. Stepping replaces it, so Back always returns in one click.
export function openDetail(id: string, key?: string, version?: number) {
  const s = get();
  const href = itemHref(s.route, id, key, version);
  if (s.detail) history.replaceState(history.state, "", href);
  else history.pushState({ viewer: true }, "", href);
  return route();
}

export function closeDetail() {
  if (!get().detail) return;
  if (history.state?.viewer) return history.back();
  // A pasted link has no gallery entry underneath it.
  history.replaceState(null, "", pageHref(readLocation(location).page));
  void route();
}

// ---------- storyboards ----------
function storyboardTransition(page: Route) {
  const base = pageHref(page);
  const opening = page.name === "board" && boardById(page.arg)?.kind === "storyboard";
  if (opening && lastHash !== base && !sheetBack) sheetBack = { hash: lastHash, sheet: base, top: mainEl?.scrollTop || 0 };
  const restore = sheetBack && base === sheetBack.hash && lastHash === sheetBack.sheet ? sheetBack.top : null;
  if (!opening) sheetBack = null;
  lastHash = base;
  return restore;
}
let lastHash = pageHref(readLocation(location).page);
/** Where an open storyboard was opened from, and how far down that page was. */
let sheetBack: { hash: string; sheet: string; top: number } | null = null;
export const SB_STEPS = [1, 2, 3, 4, 6, 8];
/** Close the open storyboard: back to the page it was opened over, or else up to its project. */
export function closeStoryboard() {
  const s = get();
  if (sheetBack && sheetBack.sheet === location.hash) return history.back();
  const parent = boardById(s.route.arg)?.parent_id;
  go(parent ? "board/" + parent : "boards");
}
/** dir 1: more panels across (smaller); -1: fewer (larger). */
export function zoomStoryboard(dir: number) {
  const k = SB_STEPS.indexOf(get().sbCols), n = SB_STEPS[(k < 0 ? 3 : k) + dir];
  if (!n) return;
  prefs.set("sbCols", n);
  set({ sbCols: n });
}
/** Run the open storyboard from the panel that is open large. From the last panel it starts over. */
export function playStoryboard(on = !get().sbPlaying) {
  const s = get(), items = visibleItems(s);
  if (on && s.detail && items.length > 1 && keyOf(items[items.length - 1]) === s.detail.key) openDetail(items[0].id, keyOf(items[0]));
  set({ sbPlaying: on });
}
/** Turn a board into a storyboard, or back into an ordinary board. Its items and their order stay as they are. */
export async function setBoardKind(id: string, kind: "storyboard" | "") {
  await api("/boards/" + id, { method: "PATCH", body: { kind } });
  await refreshBoards();
}

// ---------- detail ----------
export const positionKey = (board: string, version: number) => "position:" + board + ":" + version;

async function loadDetail(id: string, key: string, version?: number) {
  const detail = { id, key, version };
  set({ detail, detailItem: null, focus: version == null ? key : get().focus });
  let it: ItemDetail;
  try {
    it = await api<ItemDetail>("/items/" + id);
  } catch (error) {
    if (get().detail === detail) {
      closeDetail();
      toast.error((error as Error).message);
    }
    return;
  }
  if (get().detail !== detail) return;
  // A standalone item link can point beyond the first page of Organize.
  const s = get();
  if (s.route.name === "organize" && !s.items.some((x) => x.id === id)) set({ items: [it, ...s.items] });
  set({ detailItem: it });
  if (!it.seen) {
    api("/items/" + id, { method: "PATCH", body: { seen: 1 } }).then(loadFacets).catch(() => {});
  }
}
export async function refreshDetail() {
  const d = get().detail;
  if (!d) return;
  const it = await api<ItemDetail>("/items/" + d.id);
  if (get().detail?.id === d.id) set({ detailItem: it });
}
export function stepDetail(d: number) {
  const s = get();
  if (s.detail?.version != null) return;
  const items = visibleItems(s);
  const i = items.findIndex((x) => keyOf(x) === s.detail?.key);
  const n = items[i + d];
  if (n) openDetail(n.id, keyOf(n));
}

// ---------- selection and focus ----------
export function toggleSel(key: string, range = false) {
  const s = get(), keys = visibleItems(s).map(keyOf), sel = new Set(s.sel);
  let anchor = s.anchor;
  // A range needs something already picked: the first shift-click of a selection picks one tile.
  if (range && s.sel.size && anchor && keys.includes(anchor)) {
    const [a, b] = [keys.indexOf(anchor), keys.indexOf(key)].sort((x, y) => x - y);
    keys.slice(a, b + 1).forEach((x) => sel.add(x));
  } else {
    if (sel.has(key)) sel.delete(key); else sel.add(key);
    anchor = key;
  }
  set({ sel, anchor });
}
export const selectAll = () => set((s) => ({ sel: new Set(visibleItems(s).map(keyOf)) }));
export const clearSel = () => set({ sel: new Set() });
export function moveFocus(d: number) {
  const s = get(), keys = visibleItems(s).map(keyOf);
  if (!keys.length) return;
  // The arrows start from the tile under the pointer, then keep their own place until the pointer moves again.
  const from = currentKey(s);
  hovered = null;
  let i = from ? keys.indexOf(from) : -1;
  i = i < 0 ? 0 : Math.max(0, Math.min(keys.length - 1, i + d));
  set({ focus: keys[i] });
  // The gallery draws only tiles near the view, so the one the arrows reach may appear only on the next frame.
  const tile = () => document.querySelector(`[data-key="${CSS.escape(keys[i])}"]`);
  const now = tile();
  if (now) now.scrollIntoView({ block: "nearest" });
  else requestAnimationFrame(() => tile()?.scrollIntoView({ block: "nearest" }));
}

// ---------- edits ----------
const withPatch = (items: Item[], ids: string[], body: Partial<Item>) =>
  items.map((it) => (ids.includes(it.id) ? { ...it, ...body } : it));

// Keep the heart responsive while serializing writes to the same item.
// Each view (including repeated tiles and the open viewer) sees the same pending choice.
type FlagEdit = { flag: number; failed?: boolean };
const useFlagEdits = create<Map<string, FlagEdit>>(() => new Map());
const writes = new Map<string, Promise<void>>();

export function useRating(it: Item) {
  const edit = useFlagEdits((edits) => edits.get(it.id));
  return { flag: edit && !edit.failed ? edit.flag : it.flag, failed: edit?.failed && edit.flag !== -1, dislikeFailed: edit?.failed && edit.flag === -1 };
}

function applyPatch(ids: string[], body: Partial<Item>) {
  const s = get();
  const next: Partial<MoodyState> = { items: withPatch(s.items, ids, body) };
  if (s.historyItems) next.historyItems = withPatch(s.historyItems, ids, body);
  if (s.boardData) next.boardData = { ...s.boardData, items: withPatch(s.boardData.items, ids, body) };
  if (s.selData) next.selData = { ...s.selData, items: withPatch(s.selData.items, ids, body) };
  if (s.detailItem && ids.includes(s.detailItem.id)) next.detailItem = { ...s.detailItem, ...body };
  if (!s.detail && (body.flag === -1 || (s.likedOnly && body.flag === 0))) {
    const edits = useFlagEdits.getState();
    const removed = new Set(s.items.filter((x) => ids.includes(x.id) && edits.get(x.id)?.flag === body.flag).map((x) => x.id));
    next.items = next.items!.filter((x) => !removed.has(x.id));
    next.sel = new Set([...s.sel].filter((k) => !removed.has(idOf(k))));
    next.total = Math.max(0, s.total - removed.size);
    if (s.route.name === "organize") next.offset = Math.max(0, s.offset - removed.size);
  }
  set(next);
}

export async function patch(ids: string[], body: Partial<Item>) {
  if (!ids.length) return;
  const save = (id: string) => api("/items/" + id, { method: "PATCH", body });
  if (body.flag == null) {
    await Promise.all(ids.map(save));
    applyPatch(ids, body);
    return;
  }

  const edit = { flag: body.flag };
  const edits = new Map(useFlagEdits.getState());
  for (const id of ids) edits.set(id, edit);
  useFlagEdits.setState(edits, true);
  const pending = ids.map((id) => writes.get(id));
  const done = Promise.allSettled(ids.map(async (id, i) => {
    await pending[i];
    return save(id);
  })).then((results) => {
    const saved = ids.filter((_, i) => results[i].status === "fulfilled");
    if (saved.length) applyPatch(saved, body);
    const next = new Map(useFlagEdits.getState());
    ids.forEach((id, i) => {
      if (next.get(id) !== edit) return;
      writes.delete(id);
      if (results[i].status === "rejected") next.set(id, { ...edit, failed: true });
      else next.delete(id);
    });
    useFlagEdits.setState(next, true);
    if (body.flag === -1 && saved.length) void loadFacets();
  });
  for (const id of ids) writes.set(id, done);
  return done;
}

export function setFlag(id: string, f: 1 | -1) {
  const s = get();
  const it = s.detailItem?.id === id ? s.detailItem : s.items.find((x) => x.id === id);
  const edit = useFlagEdits.getState().get(id);
  const flag = edit && !edit.failed ? edit.flag : it?.flag;
  return patch([id], { flag: flag === f ? 0 : f });
}
export const toggleLike = (id: string) => setFlag(id, 1);
export async function addTag(id: string, tag: string) {
  const it = await api<ItemDetail>("/items/" + id);
  if (it.tags.includes(tag)) return;
  await patch([id], { tags: [...it.tags, tag] });
  loadFacets();
}
export async function removeTag(id: string, tag: string) {
  const it = await api<ItemDetail>("/items/" + id);
  await patch([id], { tags: it.tags.filter((x) => x !== tag) });
  loadFacets();
}

// ---------- boards ----------
// Save, like Pinterest: the Save button uses the last board you saved to; the board name opens the picker.
export function setTarget(id: string | null) { set({ target: id }); prefs.set("target", id); }

export async function saveTo(boardId: string, ids: string[], { toggle = false } = {}) {
  if (!ids.length) return;
  let remove = false;
  if (toggle) {
    const board = await api<BoardWithItems>("/boards/" + boardId);
    const have = new Set(board.items.map((i) => i.id));
    remove = ids.every((id) => have.has(id));
  }
  await api(`/boards/${boardId}/items`, { method: remove ? "DELETE" : "POST", body: { ids } });
  set((s) => ({
    items: s.items.map((it) => {
      if (!ids.includes(it.id)) return it;
      const b = new Set(it.board_ids || []);
      if (remove) b.delete(boardId); else b.add(boardId);
      return { ...it, board_ids: [...b] };
    }),
  }));
  setTarget(boardId);
  await loadBoards();
  if (get().detail) refreshDetail();
  toast(`${remove ? "Removed from" : "Saved to"} ${boardName(boardId) || "board"}${ids.length > 1 ? ` · ${ids.length} items` : ""}`);
}
export function quickSave(ids: string[]) {
  const t = get().target;
  if (t && boardName(t)) return saveTo(t, ids, { toggle: true });
  openPicker(null, ids);
}

export const openPicker = (rect: DOMRect | null, ids: string[], mode: PickerMode = "save") => set({ picker: { rect, ids, mode } });
export const closePicker = () => set({ picker: null });

/** Take the selected tiles off the section each one sits in (only that copy: the same image in another section stays). */
async function removeSelected() {
  const s = get(), bySec = new Map<string, string[]>();
  for (const k of s.sel) {
    const sec = k.includes(":") ? k.split(":")[0] : s.route.arg!;
    if (!bySec.has(sec)) bySec.set(sec, []);
    bySec.get(sec)!.push(idOf(k));
  }
  for (const [sec, ids] of bySec) await api(`/boards/${sec}/items`, { method: "DELETE", body: { ids } });
  return [...bySec.keys()];
}
export async function removeFromBoard() {
  const n = selIds().length, from = await removeSelected();
  set({ sel: new Set() });
  toast(`Removed ${n} from ${from.length === 1 ? boardName(from[0]) : from.length + " sections"}`);
  return refreshBoards();
}
export async function moveItems(target: string, ids: string[]) {
  const from = await removeSelected();
  await api(`/boards/${target}/items`, { method: "POST", body: { ids } });
  set({ sel: new Set() });
  toast(`Moved ${ids.length} from ${from.length === 1 ? boardName(from[0]) : from.length + " sections"} to ${boardPath(target)}`);
  return refreshBoards();
}
export async function nestBoard(id: string, parent: string | null) {
  try {
    await api("/boards/" + id, { method: "PATCH", body: { parent } });
  } catch (err) {
    return void toast.error((err as Error).message);
  }
  if (parent) {
    const open = new Set(get().open).add(parent);
    prefs.set("openBoards", [...open]);
    set({ open });
  }
  await loadBoards();
  toast(parent ? `Moved into ${boardPath(parent)}` : "Moved to the top level");
  const r = get().route;
  if (r.name === "board" && r.arg) renderBoard(r.arg);
  else if (r.name === "boards") set((s) => ({ boardsVersion: s.boardsVersion + 1 }));
}
export async function pickBoard(boardId: string) {
  const p = get().picker;
  if (!p) return;
  closePicker();
  if (p.mode === "move") return moveItems(boardId, p.ids);
  if (p.mode === "nest") return nestBoard(p.ids[0], boardId);
  return saveTo(boardId, p.ids);
}
export async function pickTopLevel() {
  const p = get().picker;
  closePicker();
  if (p) return nestBoard(p.ids[0], null);
}
export async function pickNewBoard(initial: string) {
  const p = get().picker;
  if (!p) return;
  closePicker();
  const name = await askName("Create board", initial);
  if (!name) return;
  const b = await api<Board>("/boards", { method: "POST", body: { name } });
  await loadBoards();
  return p.mode === "move" ? moveItems(b.id, p.ids) : saveTo(b.id, p.ids);
}
export function toggleOpen(id: string) {
  const open = new Set(get().open);
  if (open.has(id)) open.delete(id); else open.add(id);
  prefs.set("openBoards", [...open]);
  set({ open });
}
export async function createBoard() {
  const name = await askName("Create board", "", { description: "A board gathers work around one feeling." });
  if (!name) return;
  const b = await api<Board>("/boards", { method: "POST", body: { name } });
  setTarget(b.id);
  go("board/" + b.id);
}
// Every board action takes the board's id, so it works from the sidebar on any board, open or not.
/** After a board changed: redraw the open board, or the Moodboards page's covers. */
async function refreshBoards() {
  const r = get().route;
  if (r.name === "board" && r.arg) return renderBoard(r.arg);
  await loadBoards();
  if (r.name === "boards") set((s) => ({ boardsVersion: s.boardsVersion + 1 }));
}
export async function addSection(id: string) {
  const b = boardById(id);
  if (!b) return;
  const name = await askName(`New section in “${b.name}”`, "", { confirmLabel: "Add section" });
  if (!name) return;
  await api("/boards", { method: "POST", body: { name, parent: id } });
  const open = new Set(get().open).add(id);
  prefs.set("openBoards", [...open]);
  set({ open });
  await refreshBoards();
}
export async function deleteBoard(id: string) {
  const b = boardById(id);
  if (!b) return;
  const ok = await askConfirm(`Delete “${b.name}”?`, `The work stays in your library${b.children.length ? ", and its sections move up a level" : ""}.`);
  if (!ok) return;
  await api("/boards/" + id, { method: "DELETE" });
  const wasOpen = get().route.name === "board" && get().route.arg === id;
  // Drop it locally first so the Moodboards page never asks for the deleted board.
  set((st) => ({ boards: st.boards.filter((x) => x.id !== id), ...(wasOpen ? { boardData: null } : {}) }));
  if (!wasOpen) return refreshBoards();
  await loadBoards();
  go("boards");
}
export async function renameBoard(id: string) {
  const b = boardById(id);
  if (!b) return;
  const name = await askName("Rename board", b.name, { confirmLabel: "Rename" });
  if (!name || name === b.name) return;
  await api("/boards/" + id, { method: "PATCH", body: { name } });
  await refreshBoards();
}
export async function describeBoard(id: string) {
  const b = boardById(id);
  if (!b) return;
  const description = await askName(b.name, b.description, { confirmLabel: "Save", placeholder: "What this board feels like", multiline: true });
  if (description == null || description === b.description) return;
  await api("/boards/" + id, { method: "PATCH", body: { description } });
  await refreshBoards();
}
export async function setCaption(itemId: string, boardId: string, caption: string) {
  await api(`/boards/${boardId}/caption`, { method: "PUT", body: { id: itemId, caption } });
}
/** Drag to reorder a board without sections: drop `dragId` where `overId` was. */
export async function reorder(dragId: string, overId: string) {
  const s = get();
  if (!s.boardData || dragId === overId) return;
  const board = s.boardData.id;
  const all = s.boardData.items.filter((i) => i.section === board).map((i) => i.id), from = all.indexOf(dragId);
  const ids = all.filter((i) => i !== dragId), to = ids.indexOf(overId);
  ids.splice(from < all.indexOf(overId) ? to + 1 : to, 0, dragId);
  await api(`/boards/${board}/order`, { method: "PUT", body: { ids } });
  return renderBoard(board);
}
/** Make a board's PDF, and send it to the reMarkable if asked. The toast stays until closed, with the link to open it. */
export async function exportBoard(id: string, send: boolean) {
  const name = boardName(id) || "board";
  const t = toast.loading(send ? `Making the PDF of ${name} and sending it to the reMarkable…` : `Making the PDF of ${name}…`);
  try {
    const r = await api<{ pdf: string; download: string; remarkable?: string }>(`/boards/${id}/export`, { method: "POST", body: { send } });
    const href = r.download.replace("http://moody.localhost", "");
    toast.success(r.pdf.split("/").pop()! + (r.remarkable ? " · " + r.remarkable : ""), {
      id: t, duration: Infinity, closeButton: true, action: { label: "Open", onClick: () => window.open(href, "_blank", "noreferrer") },
    });
  } catch (err) {
    toast.error("Export failed: " + (err as Error).message, { id: t });
  }
}

// ---------- selections (/s/<id>): one link to many items, for agents ----------
// From a storyboard the link comes with its panel numbers in front, so the agent knows which panels are meant.
export async function copySelection(ids: string[]) {
  const s = get(), sb = isStoryboard(s) && s.boardData?.id === s.route.arg ? s.boardData : null;
  const nums = sb ? sb.items.map((it, i) => (ids.includes(it.id) ? i + 1 : 0)).filter(Boolean) : [];
  if (sb) ids = sb.items.filter((it) => ids.includes(it.id)).map((it) => it.id); // in panel order
  const r = await api<{ id: string; count: number }>("/selections", { method: "POST", body: { ids } });
  const link = `${location.origin}/s/${r.id}`;
  await copyText(nums.length ? `${sb!.name}, ${nums.length === 1 ? "panel" : "panels"} ${nums.join(", ")}: ${link}` : link);
  toast(nums.length ? `Link copied · ${plural(nums.length, "panel")}` : `Link copied · ${plural(r.count, "item")}`);
}

// ---------- toolbar ----------
export function setFilter<K extends keyof Filters>(k: K, v: Filters[K]) {
  set((s) => ({ f: { ...s.f, [k]: v } }));
  scrollTop();
  if (get().route.name === "boards") return go("organize");
  refresh();
}
/** Kind, project and tag off; what you typed in search stays. */
export function clearFilters() {
  set((s) => ({ f: { ...s.f, kind: null, project: null, tag: null } }));
  scrollTop();
  refresh();
}
/** Re-run the current view after a filter, sort or Liked change: boards re-filter locally, Organize refetches. */
function refresh() {
  if (isBoardLike(get().route)) applyBoardView();
  else if (get().route.name === "organize") fetchItems(false);
}
export function setSort(v: Sort) {
  if (isBoardLike(get().route)) { set({ bsort: v }); prefs.set("bsort", v); }
  else { set({ sort: v }); prefs.set("sort", v); }
  scrollTop();
  refresh();
}
export function toggleLiked() {
  const likedOnly = !get().likedOnly;
  set({ likedOnly });
  prefs.set("likedOnly", likedOnly);
  scrollTop();
  refresh();
}
export function reshuffle() {
  set((s) => ({ shuffleSeed: s.shuffleSeed + 1 }));
  scrollTop();
  refresh();
}
export function goProject(p: string) {
  set((s) => ({ f: { ...s.f, project: p } }));
  if (get().route.name === "organize") refresh();
  go("organize");
}
export function setView(view: View) { set({ view }); prefs.set("view", view); }
export function setSize(size: Size) { set({ size }); prefs.set("cellSize", size); }
export function setSideOpen(open: boolean) { set({ sideOpen: open }); prefs.set("sideHidden", !open); }
export const toggleSide = () => setSideOpen(!get().sideOpen);
export function toggleTheme() {
  const theme = get().theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  prefs.set("theme", theme);
  set({ theme });
}
export async function reindex() {
  const t = toast.loading("Rescanning…");
  try {
    const r = await api<{ found: number }>("/reindex", { method: "POST" });
    toast.success(`${r.found.toLocaleString()} items`, { id: t });
  } catch (err) {
    toast.error("Rescan failed: " + (err as Error).message, { id: t });
  }
  loadFacets();
  render();
}

// Dev only: the store on window, for poking at state from the browser console.
if (import.meta.env.DEV) (window as unknown as { __moody: typeof useMoody }).__moody = useMoody;
