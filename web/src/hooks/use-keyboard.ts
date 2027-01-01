// Keyboard shortcuts for the gallery and the large view. The keys themselves are in lib/shortcuts.ts; this says what
// each one does and when. "[" (sidebar) is handled by the shadcn SidebarProvider, and Enter by the comment line.
//
// Keys act on the selection, or the item open large, or else the tile under the pointer or the one the arrows are on:
// rest on a picture and press L.
import { useEffect } from "react";
import {
  clearFilters, clearSel, closeDetail, closeStoryboard, copySelection, currentKey, go, idOf, isBoardLike, isStoryboard, moveFocus, openDetail, openPicker, patch,
  playStoryboard, quickSave, selectAll, setHovered, setView, stepDetail, targetIds, toggleLiked, toggleSel, toggleTheme, useMoody, zoomStoryboard, type MoodyState,
} from "@/lib/store";
import { shortsKeys } from "@/lib/shorts";
import { playerOwns } from "@/lib/player-keys";
import { SHORTCUTS, type ShortcutId } from "@/lib/shortcuts";

interface Press {
  s: MoodyState;
  e: KeyboardEvent;
  /** what the key acts on */
  ids: string[];
  /** a gallery is showing, with nothing open over it */
  gallery: boolean;
}
/** Returns false when the key is not for this moment, so another shortcut on the same key, or the browser, gets it. */
type Action = (p: Press) => boolean | void;

const commentBox = (within: string) => document.querySelector<HTMLTextAreaElement>(within + " [data-comment-box]");
/** The video open large. Its player owns play, mute and fullscreen, so those keys are handed to it. */
const toPlayer = (key: string) => {
  const video = document.querySelector(".video-player[data-detail] video");
  return !!video && video.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
};
/** A key for the short on screen, while the feed is open. */
const short = (key: keyof NonNullable<typeof shortsKeys.current>): Action => ({ s }) => (s.detail || !shortsKeys.current ? false : shortsKeys.current[key]());
const rate = (flag: number): Action => ({ ids }) => (ids.length ? void patch(ids, { flag }) : false);

const ACTIONS: Record<ShortcutId, Action | null> = {
  search: ({ s }) => (s.detail ? false : document.getElementById("search")?.focus()),
  journal: ({ s }) => (s.detail ? false : go("journal")),
  shorts: ({ s }) => (s.detail ? false : go("shorts")),
  organize: ({ s }) => (s.detail ? false : go("organize")),
  boards: ({ s }) => (s.detail ? false : go("boards")),
  sidebar: null,
  theme: toggleTheme,
  help: () => useMoody.setState({ keysOpen: true }),

  next: ({ s, gallery }) => (s.detail ? stepDetail(1) : gallery ? moveFocus(1) : false),
  prev: ({ s, gallery }) => (s.detail ? stepDetail(-1) : gallery ? moveFocus(-1) : false),
  // Enter and Space open the tile the arrows are on. E also opens the one under the pointer, so Space still scrolls.
  open: ({ s, e, gallery }) => {
    const key = e.key.toLowerCase() === "e" ? currentKey(s) : s.focus;
    return gallery && key ? void openDetail(idOf(key), key) : false;
  },
  filter: ({ gallery }) => (gallery ? document.getElementById("filter")?.click() : false),
  clearFilters: ({ s, gallery }) => (gallery && (s.f.kind || s.f.project || s.f.tag) ? clearFilters() : false),
  liked: ({ gallery }) => (gallery ? toggleLiked() : false),
  staggered: ({ gallery }) => (gallery ? setView("masonry") : false),
  square: ({ gallery }) => (gallery ? setView("square") : false),
  full: ({ gallery }) => (gallery ? setView("full") : false),
  zoomIn: ({ s, gallery }) => (gallery && isStoryboard(s) ? zoomStoryboard(-1) : false),
  zoomOut: ({ s, gallery }) => (gallery && isStoryboard(s) ? zoomStoryboard(1) : false),

  select: ({ s, gallery }) => {
    // A storyboard panel open large is picked where it is, so a run of panels can be picked while stepping through.
    if (s.detail && isStoryboard(s)) return toggleSel(s.detail.key);
    const key = currentKey(s);
    return gallery && key ? toggleSel(key) : false;
  },
  selectClick: null,
  selectRange: null,
  selectAll: ({ gallery }) => (gallery ? selectAll() : false),
  done: ({ s, gallery }) => (gallery && s.sel.size ? clearSel() : false),

  like: rate(1),
  dislike: rate(-1),
  unrate: rate(0),
  save: ({ ids }) => (ids.length ? void quickSave(ids) : false),
  pick: ({ ids }) => (ids.length ? openPicker(null, ids) : false),
  comment: ({ s, gallery }) => {
    if (s.detail) return commentBox("[role=dialog]")?.focus();
    if (!gallery) return false;
    const bar = document.getElementById("selection-comment"), key = currentKey(s);
    if (bar) return bar.getAttribute("aria-expanded") === "true" ? commentBox("[role=toolbar]")?.focus() : bar.click();
    // The tile under the pointer, or the one the arrows are on, takes its comment in a card on the tile.
    const bubble = key && document.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"] [data-comment-button]`);
    if (bubble) return bubble.click();
    // Otherwise the line under a board's player.
    const box = commentBox("#main");
    if (!box) return false;
    box.focus();
    box.scrollIntoView({ block: "nearest" });
  },
  // The line under the item open large, or under a board's player.
  voice: ({ s, gallery }) => {
    const mic = (s.detail || gallery) && document.querySelector<HTMLElement>((s.detail ? "[role=dialog]" : "#main") + " [data-voice-button]");
    return mic ? mic.click() : false;
  },
  post: null,
  copyLink: ({ ids }) => (ids.length ? void copySelection(ids) : false),
  moveTo: ({ s, gallery }) => (gallery && s.route.name === "board" && !s.historyItems && s.sel.size ? openPicker(null, targetIds(), "move") : false),

  close: ({ s, e }) => (s.detail ? closeDetail() : isStoryboard(s) && e.key === "Escape" ? closeStoryboard() : false),
  play: ({ s }) => {
    if (!s.detail) return false;
    if (isStoryboard(s) && s.detail.version == null) return playStoryboard();
    if (toPlayer(" ")) return;
    const audio = document.querySelector<HTMLAudioElement>("[role=dialog] audio");
    if (!audio) return false;
    if (audio.paused) void audio.play().catch(() => {}); else audio.pause();
  },
  mute: ({ s }) => (s.detail ? toPlayer("m") : false),
  fullscreen: ({ s }) => (s.detail ? toPlayer("f") : false),

  // The audio review player handles its own keys while the focus is in it (AudioReview).
  abPlay: null,
  abA: null,
  abB: null,
  abNext: null,
  abPrev: null,
  abMute: null,

  shortNext: short("next"),
  shortPrev: short("prev"),
  shortLike: short("like"),
  shortSlop: short("slop"),
  shortComment: short("comment"),
  shortVoice: short("voice"),
  shortPlay: short("play"),
  shortMute: short("mute"),
  shortAuto: short("auto"),
};

// What is pressed → the shortcuts on it, in list order. A two-step shortcut is filed under both steps: "G O".
const BY_KEYS = new Map<string, ShortcutId[]>();
const FIRST_STEPS = new Set<string>();
for (const id of Object.keys(SHORTCUTS) as ShortcutId[]) {
  const sc = SHORTCUTS[id];
  if (!ACTIONS[id]) continue;
  for (const keys of [sc.keys, ...(sc.or || []), ...(sc.quiet || [])]) {
    BY_KEYS.set(keys, [...(BY_KEYS.get(keys) || []), id]);
    if (keys.includes(" ")) FIRST_STEPS.add(keys.split(" ")[0]);
  }
}

/** What an open storyboard has no use for: the search strip and the gallery's layouts are under it, out of sight. */
const NOT_ON_A_STORYBOARD = new Set<ShortcutId>(["search", "filter", "clearFilters", "liked", "staggered", "square", "full"]);

/** A key press as the list writes it: "Shift+F", "Mod+A", "ArrowRight", "?". A symbol or digit already says whether
 *  Shift was down, so only letters and named keys carry it. */
function pressed(e: KeyboardEvent) {
  const key = e.key === " " ? "Space" : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  const shift = e.shiftKey && (key.length > 1 || /^[A-Z]$/.test(key));
  return (e.metaKey || e.ctrlKey ? "Mod+" : "") + (e.altKey ? "Alt+" : "") + (shift ? "Shift+" : "") + key;
}

/** How long the first key of "G O" waits for the second. */
const STEP_MS = 1200;

export function useKeyboard() {
  useEffect(() => {
    let first = "", firstAt = 0;
    const onKey = (e: KeyboardEvent) => {
      const s = useMoody.getState();
      const el = e.target as HTMLElement | null;
      if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
      if (e.defaultPrevented) return; // Esc that just closed a card must not close what is under it too
      if (document.querySelector("[data-slot=dialog-content]") || el?.closest?.("input,textarea,select,[contenteditable=true]")) return;
      // A clicked player keeps its own keys. The rest still work there: Esc closes, L likes. (Keys toPlayer() sends it stop here.)
      if (el?.closest?.("video,audio") && (playerOwns(e.key) || !e.isTrusted)) return;
      if (s.picker || s.dialog || s.keysOpen || document.querySelector("[role=menu]")) return;
      const key = pressed(e);
      // Route both presses through the microphone's shortcut, even when the recording card has focus.
      if (document.querySelector("[data-radix-popper-content-wrapper]") &&
          !(key === SHORTCUTS.shortVoice.keys && document.querySelector("[data-voice-card]"))) return;
      // Enter and Space press the button or link that has the focus.
      if ((e.key === "Enter" || e.key === " ") && el?.closest?.("button,a")) return;

      const second = first && performance.now() - firstAt < STEP_MS ? first + " " + key : "";
      first = "";
      const press: Press = {
        s, e, ids: targetIds(),
        gallery: !s.detail && (s.route.name === "organize" || isBoardLike(s.route)),
      };
      // After a first step, the key only completes it: G then L must not like anything.
      for (const id of BY_KEYS.get(second || key) || []) {
        if (e.repeat && id !== "next" && id !== "prev") continue; // a held key steps through items and does nothing else
        if (NOT_ON_A_STORYBOARD.has(id) && !s.detail && isStoryboard(s)) continue;
        if (ACTIONS[id]!(press) === false) continue;
        return e.preventDefault();
      }
      if (second) return e.preventDefault();
      if (FIRST_STEPS.has(key) && !s.detail) { first = key; firstAt = performance.now(); e.preventDefault(); }
    };
    // The tile under the pointer. Only a real move counts: a page that scrolls under a still pointer changes nothing,
    // so the arrows keep their place.
    let x = -1, y = -1;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" || (e.clientX === x && e.clientY === y)) return;
      x = e.clientX; y = e.clientY;
      setHovered((e.target as Element).closest?.("[data-key][data-id]")?.getAttribute("data-key") ?? null);
    };
    const onLeave = () => setHovered(null);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);
}
