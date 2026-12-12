# Reviewing a board while work is in progress

Open a board and choose **Connect thread**. Paste a local T3 thread URL or ID. Each board has one explicit destination. Both Codex and Claude (including Fable) are supported. For separate competing threads, connect separate boards.

* **Board** shows the curated collection. **History** shows the media returned by tools, newest first, including local helper sessions. Select items and save them to any board or section. The new-item button brings in arrivals without moving the pictures while you browse.
* Select one local image, video or mix and choose **Pin result**. Give each new take a short description of the creative change. Check **Another render** for another export of the latest edit. Switch versions from the player or use **Compare takes** for different compositions. Comparison follows elapsed seconds, so cuts with different runtimes can go out of narrative sync. Only the left video plays sound.
* Pause the player and select references. Choose **Give feedback** to include the take, time and references in selection order. Add an optional end time in seconds, choose a direction or write a note, then **Send to agent**. For a broader revision use **Rethink this sequence**. A note on a separate gallery video uses that video's clock. A comparison includes both takes.
* Likes, dislikes and private notes never send automatically. **Review ratings** prepares a batch of up to 100 changed ratings. **Feedback** keeps sent notes and the result links. The T3 CLI queues a busy thread for its next turn and starts an idle thread. A successful CLI exit records handoff, not whether the agent acted. A timeout requires checking the thread before resending.
* Disconnecting stops observation and removes the board's history index. Previously saved media, feedback, snapshots and stored bytes remain local.

## Agent publishing

Use the board server's MCP endpoint. File the local artifact with `add_item`, then call `publish_result` with the board ID or path, item ID and stage. Keep a playable draft available between renders.

```json
{"board":"Chase","id":"<item ID>","stage":"Draft","changes":"Restaged the chase from the runners’ perspective."}
```

For another render of the same edit, use the take number returned by the last publish.

```json
{"board":"Chase","id":"<new item ID>","stage":"Final","sameTake":1}
```

## Local setup

Use the existing build and Node server. Open the app on loopback or moody.localhost. Review actions require a same-origin browser request. This is a personal, trusted-local app. Do not expose the server, T3 CLI or history to the public internet. The server stores media in the review folder under MOODY_DATA. Each pin copies the artifact. Budget disk space accordingly.

The reader uses the local T3 provider thread mapping in ~/.t3/userdata/statev2.sqlite in read-only mode, Codex state_5.sqlite and session JSONL, and Claude project and subagent JSONL. These provider storage formats can change. Only supported embedded tool media are captured. File paths in shell output, a track analyzed as text, and unrecorded media do not appear automatically. Deliberately publish playable audio and video for those cases. The server follows complete lines every eight seconds, deduplicates identical bytes and keeps a resumable file position. It does not copy transcript text. History is scoped to the linked board.

Use MOODY_T3_DATA for a different T3 state directory, MOODY_T3_BIN for a CLI wrapper (default ~/.t3/bin/t3), CODEX_HOME or CLAUDE_CONFIG_DIR for provider homes. Use the matching T3 environment for the CLI. For an isolated draft, use a separate MOODY_DATA directory and port, MOODY_WEB pointing to a separate web build, and MOODY_SKIP_INDEX=1 to disable the regular startup scan. Run `node --test review.test.mjs` against temporary fixtures. No real agent receives test messages.
