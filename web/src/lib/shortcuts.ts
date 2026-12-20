// Every keyboard shortcut, in one list. The key handler (hooks/use-keyboard.ts) acts on it, controls show their keys as
// hints (hint() below, drawn by components/Hints.tsx), and the ? panel lists it group by group. A key changed here
// changes in all three.
//
// Keys are written the way they are pressed: "Shift+F" is held together, "G O" is one after the other. "Mod" is Cmd on
// a Mac and Ctrl everywhere else.

export const GROUPS = ["Go to", "Browse", "Select", "Rate, save and comment", "Large view", "Audio review", "Shorts"] as const;

export interface Shortcut {
  keys: string;
  label: string;
  group: (typeof GROUPS)[number];
  /** other keys that do the same, listed beside the first in the ? panel */
  or?: string[];
  /** older keys that still work, listed nowhere */
  quiet?: string[];
}

const LIST = {
  search: { keys: "/", label: "Search", group: "Go to" },
  journal: { keys: "G J", label: "Go to Journal", group: "Go to" },
  shorts: { keys: "G S", label: "Go to Shorts", group: "Go to" },
  organize: { keys: "G O", label: "Go to Organize", group: "Go to" },
  boards: { keys: "G M", label: "Go to Moodboards", group: "Go to" },
  sidebar: { keys: "[", label: "Show or hide the sidebar", group: "Go to" },
  theme: { keys: "T", label: "Light or dark", group: "Go to" },
  help: { keys: "?", label: "Keyboard shortcuts", group: "Go to" },

  next: { keys: "ArrowRight", or: ["ArrowDown", "J"], label: "Next item", group: "Browse" },
  prev: { keys: "ArrowLeft", or: ["ArrowUp", "K"], label: "Previous item", group: "Browse" },
  open: { keys: "Enter", or: ["Space", "E"], label: "Open large", group: "Browse" },
  filter: { keys: "F", label: "Filter", group: "Browse" },
  clearFilters: { keys: "Shift+F", label: "Clear filters", group: "Browse" },
  liked: { keys: "Shift+L", label: "Show only liked", group: "Browse" },
  staggered: { keys: "1", label: "Staggered layout", group: "Browse" },
  square: { keys: "2", label: "Square grid", group: "Browse" },
  full: { keys: "3", label: "Full pictures in even rows", group: "Browse" },
  zoomIn: { keys: "=", quiet: ["+"], label: "Larger panels in a storyboard", group: "Browse" },
  zoomOut: { keys: "-", quiet: ["_"], label: "Smaller panels in a storyboard", group: "Browse" },

  select: { keys: "X", label: "Select or unselect", group: "Select" },
  selectClick: { keys: "Mod+Click", label: "Select a tile", group: "Select" },
  selectRange: { keys: "Shift+Click", label: "Select everything between", group: "Select" },
  selectAll: { keys: "Mod+A", label: "Select everything here", group: "Select" },
  done: { keys: "Escape", label: "Clear the selection", group: "Select" },

  like: { keys: "L", quiet: ["P"], label: "Like", group: "Rate, save and comment" },
  dislike: { keys: "D", label: "Dislike", group: "Rate, save and comment" },
  unrate: { keys: "U", label: "Clear like or dislike", group: "Rate, save and comment" },
  save: { keys: "B", label: "Save to the last board you used, again to remove", group: "Rate, save and comment" },
  pick: { keys: "S", label: "Choose a board to save to", group: "Rate, save and comment" },
  comment: { keys: "C", label: "Comment", group: "Rate, save and comment" },
  voice: { keys: "V", label: "Say it instead, V again to send", group: "Rate, save and comment" },
  post: { keys: "Enter", label: "Post the comment you are writing", group: "Rate, save and comment" },
  copyLink: { keys: "Shift+C", label: "Copy a link for an agent", group: "Rate, save and comment" },
  moveTo: { keys: "M", label: "Move the selection to another board", group: "Rate, save and comment" },

  close: { keys: "Escape", quiet: ["G"], label: "Back to the gallery, or close a storyboard", group: "Large view" },
  play: { keys: "Space", label: "Play or pause, or run a storyboard at its timing", group: "Large view" },
  mute: { keys: "M", label: "Mute a video", group: "Large view" },
  fullscreen: { keys: "F", label: "Fullscreen video", group: "Large view" },

  abPlay: { keys: "Space", label: "Play or pause both takes, with the focus in the audio player", group: "Audio review" },
  abA: { keys: "A", label: "Hear take A at the same moment", group: "Audio review" },
  abB: { keys: "B", label: "Hear take B at the same moment", group: "Audio review" },
  abNext: { keys: "N", label: "Next changed section", group: "Audio review" },
  abPrev: { keys: "Shift+N", label: "Previous changed section", group: "Audio review" },
  abMute: { keys: "M", label: "Sound on or off", group: "Audio review" },

  shortNext: { keys: "ArrowDown", or: ["J"], quiet: ["ArrowRight"], label: "Next short", group: "Shorts" },
  shortPrev: { keys: "ArrowUp", or: ["K"], quiet: ["ArrowLeft"], label: "Previous short", group: "Shorts" },
  shortLike: { keys: "L", label: "Like", group: "Shorts" },
  shortSlop: { keys: "D", label: "SLOP, and on to the next", group: "Shorts" },
  shortComment: { keys: "C", label: "Comment at this moment", group: "Shorts" },
  shortVoice: { keys: "V", label: "Say it instead, V again to send", group: "Shorts" },
  shortPlay: { keys: "Space", label: "Play or pause", group: "Shorts" },
  shortMute: { keys: "M", label: "Sound on or off", group: "Shorts" },
  shortAuto: { keys: "A", label: "Move on by itself when a clip ends", group: "Shorts" },
} satisfies Record<string, Shortcut>;

export type ShortcutId = keyof typeof LIST;
export const SHORTCUTS: Record<ShortcutId, Shortcut> = LIST;

export const MAC = /Mac|iPhone|iPad/.test(navigator.platform);

const NAMES: Record<string, string> = {
  Mod: MAC ? "⌘" : "Ctrl", Shift: MAC ? "⇧" : "Shift", ArrowRight: "→", ArrowLeft: "←", ArrowUp: "↑", ArrowDown: "↓", Escape: "Esc",
};

/** The steps of a shortcut, each the keys held together, named as a keyboard prints them: "G O" is [["G"], ["O"]]. */
export const steps = (keys: string) => keys.split(" ").map((step) => step.split("+").map((k) => NAMES[k] || k));

/** What a control says when the pointer rests on it: its name, and the keys of its shortcut when it has one.
 *  Spread it on the control in place of a title. The hint sits under the control unless `side` says otherwise. */
export function hint(label: string, id?: ShortcutId, side?: "top" | "right" | "left") {
  const keys = id && SHORTCUTS[id].keys;
  return {
    "data-hint": label,
    "data-keys": keys,
    "data-hint-side": side,
    "aria-keyshortcuts": keys && !/ |Click/.test(keys) ? keys.replace("Mod", MAC ? "Meta" : "Control") : undefined,
  };
}
