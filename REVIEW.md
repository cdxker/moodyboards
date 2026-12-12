# Comments on work in progress

**Board** holds your picks and the latest published draft. Choose **Details & comments** below the player to open the same viewer as a saved item. Video and audio pause where you are. Click the comment box and post with **Comment** or Cmd/Ctrl+Enter. The time appears automatically. Click a posted time to revisit it. **Hide player** leaves the board name in place. If a new draft arrives while you watch, choose **View latest draft** to switch.

Hover over a photo in **Board** or **History** and click the speech bubble beside the heart to start a comment. For video, hover over the timeline and click the bubble at the time you want. The bubble in the toolbar uses the current frame. Both pause playback. Picking another time with the bubble moves your draft to that time. Scrubbing alone leaves its timestamp in place.

The board and library players share a playback speed setting from 0.25× to 2×. Choose the repeat icon to loop a video. With the timeline focused, the left and right arrow keys move one second at a time.

In **Board order**, click a section heading to fold it. Right-click or long-press the heading to copy its link. The link opens the parent board and scrolls to the expanded section.

**History** opens to media returned by tools to the agent and its helpers. It also holds the draft selector and **Compare takes** when there are multiple versions. Comparison follows elapsed time, so different edits can drift apart narratively. The left player controls both and owns the sound and comment box.

Open an item in either view to comment, see its comments, or save it to any board. Select several items and choose **Comment** to post one remark on all of them. The same item can appear on many boards. Each board has its own discussion. Library notes and ratings are separate from the comment feed.

## Following a board

Choose **Link to agent** and **Copy skill**. Paste it into the working Codex, Claude or Fable session once. Comments stay in SQLite until read and remain available afterwards. Posting never sends a chat message, starts an idle session, or interrupts a render. An agent needs to check the feed to see new comments. The linked agent and thread appear below the board title and above each comment box. Click the thread name to open it in T3 Code. The last feed check shows recent activity separately. Choose **Manage link** to see pickup details or copy instructions. A new comment waits for pickup until a reader fetches that specific comment. **Fetched** means a reader requested it. **Picked up by Codex** means the reader also supplied the linked thread ID. These receipts survive restarts and do not confirm that an edit was made. Older comments without receipts have no status.

On the board server's MCP endpoint, call `watch_board` with the board ID. To capture media in History, include your own local T3 thread UUID on the first call if capture is unassigned. The linked thread can keep passing its own UUID on subsequent calls to identify its pickups. A second reader can follow comments without changing the capture source. To stop capture, open **Manage link** and choose **Stop capture**. This clears the History index. Saved items, drafts and comments remain.

```json
{"board":"<board ID>","after":0,"waitSeconds":20}
```

Read the returned comments in order and pass the returned `after` to the next call. Each reader tracks its own cursor. Read batches of up to 50, with an optional 0–25 second wait. Check between edits and before expensive renders. Each comment includes the relevant item IDs and paths or URLs, plus the draft version and playback time in seconds where applicable. Without MCP, poll `GET /api/boards/<board ID>/comments?after=0&waitSeconds=20` on the same server.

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

Use MOODY_T3_DATA for a different T3 state directory and CODEX_HOME or CLAUDE_CONFIG_DIR for provider homes. For an isolated draft, set a separate MOODY_DATA directory, PORT and MOODY_WEB build path, plus MOODY_SKIP_INDEX=1. Run `node --test review.test.mjs` against temporary fixtures.
