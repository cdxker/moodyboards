// A click on a video or on an audio player's controls leaves the focus in it. The player keeps the keys it uses itself
// (play, seek, volume); every other key is still a shortcut, so Esc closes the large view and L likes what is playing.

const PLAYER_KEYS = new Set([" ", "Enter", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

/** The focused player handles this key itself, so the shortcuts leave it alone. */
export const playerOwns = (key: string) => PLAYER_KEYS.has(key);
