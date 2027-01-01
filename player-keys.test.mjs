// Shortcuts with the focus in a player: a click on a video, or on the controls of an audio player, leaves the focus
// there. The player keeps play, seek and volume; Esc, L, D, B, C and the rest must still reach the app.
import { test } from "node:test";
import assert from "node:assert/strict";
import { playerOwns } from "./web/src/lib/player-keys.ts";
import { SHORTCUTS } from "./web/src/lib/shortcuts.ts";

const keysOf = (id) => [SHORTCUTS[id].keys, ...(SHORTCUTS[id].or || []), ...(SHORTCUTS[id].quiet || [])];
// How a single-step key from the list arrives as KeyboardEvent.key.
const eventKey = (k) => (k === "Space" ? " " : k.length === 1 ? k.toLowerCase() : k);

test("Esc closes the large view with the focus in its player", () => {
  assert.equal(playerOwns("Escape"), false);
});

test("rating, saving and commenting keys reach the app from a focused player", () => {
  for (const id of ["like", "dislike", "unrate", "save", "pick", "comment", "voice", "copyLink", "select", "help"]) {
    for (const k of keysOf(id)) {
      if (k.startsWith("Mod+")) continue;
      const key = eventKey(k.replace(/^Shift\+/, ""));
      assert.equal(playerOwns(key), false, `${id} (${k}) is swallowed by the player`);
    }
  }
});

test("J and K step to the next and previous item from a focused player", () => {
  assert.equal(playerOwns("j"), false);
  assert.equal(playerOwns("k"), false);
});

test("the player keeps play, seek and volume", () => {
  for (const key of [" ", "Enter", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]) {
    assert.equal(playerOwns(key), true, `${JSON.stringify(key)} leaves the player`);
  }
});
