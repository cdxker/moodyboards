# Comments on work in progress

**Board** holds your picks and the latest published draft. The comment line sits right under the player and reads **Comment at 0:14**, the moment the player is on. Click it or press `C` and write. The video or audio keeps playing, and the comment is pinned to the moment you started typing. Press Enter to post. Shift+Enter starts a new line. While you write, the line shows the moment the comment is pinned to. To pin it to where the player is now, click that time. The newest comments are listed under the line. Click a comment's time to revisit it. **Details** beside the line opens the same viewer as a saved item. **Hide player** leaves the board name in place. If a new draft arrives while you watch, choose **View latest draft** to switch.

Hover over any tile, in **Organize**, on a board or in **History**, and click the speech bubble beside the heart, or press `C`. A small card opens on the tile. Write, then press Enter or **Post**. The tile stays where it is in the grid. Esc closes the card and keeps your words. **Cancel** throws them away. The card comments on the whole piece. To pin a comment to a moment of a video or a sound, open it and use the comment line under its player. On a video, each timed comment is a small mark hanging under the timeline at its moment. Hover over a mark to read the comment and click it to go there. The comment you are writing shows as a hollow mark. Scrubbing alone leaves its moment in place.

The board and library players share a playback speed setting from 0.25× to 2×. With the timeline focused, the left and right arrow keys move one second at a time.

In **Board order**, click a section heading to fold it. Right-click or long-press the heading to copy its link. The link opens the parent board and scrolls to the expanded section.

**History** opens to media returned by tools to the agent and its helpers. It also holds the draft selector and **Compare takes** when there are multiple versions. Comparison follows elapsed time, so different edits can drift apart narratively. The left player controls both and owns the sound and the comment line.

Open an item anywhere to comment, see its comments, or save it to any board. The comment line sits under the picture or player, with the item's comments listed below it. Select several items and choose **Comment** to post one remark on all of them. `C` puts the caret in the comment line for the open item, opens the line for the selection, or opens the card on the tile under the pointer. `Esc` leaves it.

A comment belongs to the item it is about, not to the place you wrote it. The same item can appear in Organize and on many boards, and its comments and its comment count show in all of them. Only a comment on a board's draft, written in the line under the board player, belongs to that board. Ratings are separate from the comment feed.

## Reviewing audio versions

Publishing a local song saves a copy of its audio, keeping the original song and artwork in the library. A published audio version opens in the board player as a waveform. Click or drag along it to move, and use the arrow keys with it focused (Shift for five seconds). Your timed comments hang under it as filled marks. An agent's review note is a hollow diamond, and a note that covers a stretch also shows that stretch on the waveform with dotted edges. Hover over a mark to read it and click it to go there. The comment you are writing shows as a hollow square.

**A/B.** When the board has another audio take, the player loads it as **B**, starting with the take before this one. Choose another take, or **No comparison**, from the B menu. **A** and **B** in the player switch which take you hear. Both takes play together and only one is heard, so a switch keeps the exact moment, playing or paused. The waveform shows the take you hear, with the other faint behind it. Speed and volume apply to both takes. Comments stay on A, the version on screen. While B is heard, the comment line says so.

**Level match** turns the louder take down so both play at the same level. It never turns a take up. The button shows how much B needs to match A. Your choice is remembered.

**Changed sections** are hatched above the waveform and shaded inside it. Click one to go to its start, or step through them with the arrows beside the count. Keys work while the focus is in the player: `Space` plays or pauses, `A` and `B` switch takes, `N` and `Shift+N` go to the next or previous change, and `M` mutes.

Level match and the changed sections come from **Signal**, a separate, optional program, when it is installed. MoodyBoards runs `signal compare --json -- <A> <B>` on the two frozen files, without a shell, and reads JSON from stdout: `{version:1, durationA, durationB, changes:[{start,end}], gainDbB}` in seconds, where `gainDbB` is the dB to add to B to match A. Other fields are ignored. If Signal is missing, exits with an error or prints anything else, MoodyBoards makes its own estimate from the two waveforms instead. The estimate compares loudness in 0.2 second windows, assumes the takes line up in time and reads level only. The line under the player says which you are looking at. Set `MOODY_SIGNAL_BIN` to Signal's absolute path, or to `off`. Otherwise `signal` is looked up on PATH. Waveforms are made once with ffmpeg and kept in SQLite with each comparison. Only published versions are compared.

**Which take addresses a critique.** Under the comments, **Earlier critiques** lists every timed comment on an earlier take, and every agent note on one. Click a time to check the same moment in the current take. Each note shows whether a later take addresses it. **Addressed here** marks the take on screen. The menu beside it picks any later take, or **Open** to clear it. A comment's line also says **Addressed in Take 3** wherever it is listed. An agent can only claim that a take addresses a critique. The claim reads *Claude says Take 3 addresses this* until you **Confirm** it or choose another take. An agent cannot change a decision you have made.

**Approving the master.** **Approve master** beside the version's name approves this exact published file. The approval records the frozen file's sha256 and replaces any earlier approval on the board. The board then shows **Approved master** with the start of the fingerprint. A warning appears if the file goes missing or its size or modification time changes. **Withdraw approval** takes it back. Only this page can approve. Agents can read the approval, but no tool can give it or change it.

**Agent notes.** Agents post timestamped review notes over MCP with `post_review_comment`. Each note names its agent and is listed under **Agent notes**, apart from your comments. Agent notes never reach `watch_board`, comment counts or Shorts, and they cannot approve anything.

### For agents

- `get_review {board}` returns the versions and their frozen paths, Denzell's timed critiques with `addressedBy` (`by: "human"` for his decision, `by: "agent"` for a claim), agent notes, the approved master (`version`, `sha256`, `intact`) and whether Signal is installed.
- `post_review_comment {board, text, agent, version?, at?, end?, thread?, id?}` posts a note on the latest version unless `version` is given. Pass a 32-hex `id` so a retry is safe.
- `mark_addressed {board, comment, version, agent}` claims that a later version addresses a critique. Pass `version: null` to withdraw your own claim. A comment's `id` comes from `watch_board` or `get_review`.
- `publish_result` also takes `addresses: [comment ids]` with `agent`, which claims those critiques for the new version.
- `compare_versions {board, a, b}` returns the comparison for two version numbers, with `source` set to `signal` or `estimate`.

Without MCP, `GET /api/boards/<board>/review` includes `agentNotes`, `links`, `approval` and `signal`. `GET /api/items/<id>/waveform` and `GET /api/compare?a=<item>&b=<item>` serve the player. Approving and linking are page-only `POST /api/boards/<board>/review` actions (`approve`, `revoke`, `address`) under the same local-origin check as comments.

## Following a board

Choose **Link to agent** and **Copy skill**. Paste it into the working Codex, Claude or Fable session once. A board's feed carries the comments on its drafts and every comment on an item the board holds: on the board itself, on a board inside it, or in its History. It does not matter where the comment was written, so one written in Organize reaches the agent of every board that holds the item. A comment on an item that no linked board holds reaches no agent until a board takes the item in. Comments stay in SQLite until read and remain available afterwards. Posting never sends a chat message, starts an idle session, or interrupts a render. An agent needs to check the feed to see new comments. The linked agent and thread appear below the board title and, for a draft opened large, under the comment line. Click the thread name to open it in T3 Code. The last feed check shows recent activity separately. Choose **Manage link** to see pickup details or copy instructions. A new comment waits for pickup until a reader fetches that specific comment. One that no linked board will carry says **Saved** instead. **Fetched** means a reader requested it. **Picked up by Codex** means the reader also supplied the linked thread ID. These receipts survive restarts and do not confirm that an edit was made. Older comments without receipts have no status.

On the board server's MCP endpoint, call `watch_board` with the board ID. To capture media in History, include your own local T3 thread UUID on the first call if capture is unassigned. The linked thread can keep passing its own UUID on subsequent calls to identify its pickups. A second reader can follow comments without changing the capture source. To stop capture, open **Manage link** and choose **Stop capture**. This clears the History index. Saved items, drafts and comments remain.

```json
{"board":"<board ID>","after":0,"waitSeconds":20}
```

Read the returned comments in order and pass the returned `after` to the next call. Each reader tracks its own cursor. Read batches of up to 50, with an optional 0–25 second wait. Check between edits and before expensive renders. When the work is done and only waiting is left, check at most three times. After three checks in a row with no new comments, counting the first, stop polling, start no background watcher or timer, say so and end the turn. An answer with nothing new repeats this rule in `next`, as does an empty `shorts_feedback`. Denzell messages the thread when he has notes. Each comment includes the relevant item IDs and paths or URLs, plus the draft version and playback time in seconds where applicable. Without MCP, poll `GET /api/boards/<board ID>/comments?after=0&waitSeconds=20` on the same server. To read what was said about one item, call `get_item`, or `GET /api/items/<item ID>/comments`.

## Publishing

Use `add_item` to file local media, then `publish_result` to make a playable snapshot available. Share a rough take before investing in a long render. For a new direction describe the substantial change. Reuse the take number when the edit only changes resolution or export settings.

```json
{"board":"Chase","id":"<item ID>","stage":"Draft","changes":"Restaged the chase from the runners’ perspective."}
```

```json
{"board":"Chase","id":"<new item ID>","stage":"Final","sameTake":1}
```

## Local setup

Use the existing build and Node server. The browser accepts same-origin review actions on loopback, moody.localhost and moody.nightbrew. Keep this personal, trusted-local app off the public internet. Each draft snapshot uses disk space under MOODY_DATA/review.

The capture reader uses read-only T3 provider mappings, Codex state and session logs, and Claude project and subagent logs. Only supported embedded tool media appear automatically. Publish a playable file explicitly when a tool only returns a path or a text analysis. Capture follows complete lines every eight seconds, deduplicates identical bytes and keeps a resumable file position. It does not import transcript text.

Use MOODY_T3_DATA for a different T3 state directory and CODEX_HOME or CLAUDE_CONFIG_DIR for provider homes. For an isolated draft, set a separate MOODY_DATA directory, PORT and MOODY_WEB build path, plus MOODY_SKIP_INDEX=1. Run `node --test review.test.mjs audio-review.test.mjs migrate.test.mjs` against temporary fixtures. The audio review tests write small WAV tones, use ffmpeg when it is installed, and stand in for Signal with fake scripts. They never run the real `signal`.
