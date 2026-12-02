# MoodyBoards

http://moody.localhost is one place to see, rate and gather everything made in music-lab, Poetry Studio and Pictures. It works like Lightroom for culling and like Midjourney moodboards for gathering. Agents reach it over MCP, and boards print to the reMarkable.

## Run

```sh
node --no-warnings server.mjs     # 127.0.0.1:5230; PORT, MUSIC_LAB, MOODY_DATA override
```

The server runs in the Herdr workspace `moodyboards`, pane 1. Caddy serves `caddy/moody` at moody.localhost and moody.nightbrew; to install it, run `caddy/install.sh` from the root pane. It uses Node's standard library only, with no install or build step.

Data lives in `~/.local/share/moodyboards/`: `moody.db` (SQLite), `thumbs/` (ffmpeg thumbnails, made on first view) and `exports/` (board PDFs). It's kept outside the repo, so rebuilding the app never loses ratings or boards.

## What gets indexed (indexer.mjs)

A rescan runs on start, every 15 minutes, and when you click **Rescan**. Scanners add new items or refresh existing ones. They never change ratings, flags, notes, tags or boards.

- **Clips**: every Suno clip in each project's `clips.json`, with that draft's lyrics and the style. A clip whose id appears in a downloaded file's name plays from that file. Otherwise it opens on Suno.
- **Videos**: mp4, mov and webm files over 150 KB in finished-work folders (`build`, `delivery`, `outputs`, `out`, `renders`, `email`, `final`, …). Duplicate copies of the same file are skipped.
- **Images**: Midjourney plates, stills, refs, inspo and covers. Numbered frame sequences are skipped.
- **Audio**: final mixes in `out`, `outputs`, `final`, … that aren't a single clip, such as extend chains and masters. Stems and previews are skipped.
- **Poems**: Poetry Studio poems and pages with text. These are read from the local D1 SQLite in read-only mode and link to `poetry.localhost/?open=<id>`.

When a file moves or is deleted, its item is marked missing and hidden, never deleted.

## Words

These follow `music-lab/GLOSSARY.md`. A **Clip** is one Suno result. A **Pick** is only what Denzell chooses. Agents can't set Picks or ratings; the MCP tools refuse.

## Keys (Library and loupe)

`1`–`5` rate, `0` clears the rating · `P` pick, `X` reject, `U` clear the flag · `6`–`9` set a color label · `B` adds the selection to the target board or removes it · arrows move · `E`, `Enter` or `Space` open the loupe, `Esc` or `G` go back to the grid · shift-click and ctrl-click select several, `Ctrl+A` selects all.

## MCP

Endpoint: `POST http://moody.localhost/mcp` (Streamable HTTP, JSON responses). It's registered in Claude Code (`claude mcp add --transport http --scope user moodyboards …`) and in Codex (`~/.codex/config.toml`).

Tools: `search_items`, `get_item`, `add_item`, `annotate_item`, `list_boards`, `get_board`, `create_board`, `add_to_board`, `remove_from_board`, `export_board`, `reindex`. Call `add_item` with a path or link and the thread link, and the finished work lands in the Inbox with a link back to the conversation that made it.

## reMarkable

A board exports to a grayscale PDF sized for the reMarkable screen. Each image or video frame gets a full-width page, poems and lyrics are printed in full, and every item shows its link. **PDF** saves it to `exports/`, and **Send to reMarkable** also uploads it to `/MoodyBoards` on the tablet through [rmapi](https://github.com/ddvk/rmapi), installed at `~/go/bin/rmapi`.

To pair once: get a code from https://my.remarkable.com/device/desktop/connect, then run `~/go/bin/rmapi` and paste the code. The token is saved to `~/.config/rmapi/`.
