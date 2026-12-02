# MoodyBoards

http://moody.localhost is one place to see, rate and gather everything made in music-lab, Poetry Studio and Pictures. It works like Lightroom for culling and like Midjourney moodboards for gathering. Agents reach it over MCP, and boards print to the reMarkable.

## Run

```sh
set -a; source ~/.env >/dev/null 2>&1; set +a; node --no-warnings server.mjs     # 127.0.0.1:5230; PORT, MUSIC_LAB, MOODY_DATA override
```

It runs as the systemd user unit `moodyboards.service` (unit file in `systemd/`, installed to `~/.config/systemd/user/`), so it starts on boot and restarts if it crashes. The unit loads `~/.env` for the `IMAP_*` variables the email sync needs; without them everything else still works. Restart with `systemctl --user restart moodyboards`, read logs with `journalctl --user -u moodyboards -f`. Caddy serves `caddy/moody` at moody.localhost and moody.nightbrew; to install it, run `caddy/install.sh` from the root pane. It uses Node's standard library only, with no install or build step.

Data lives in `~/.local/share/moodyboards/`: `moody.db` (SQLite), `thumbs/` (ffmpeg thumbnails, made on first view), `exports/` (board PDFs) and `mail/` (saved email attachments, one folder per email). It's kept outside the repo, so rebuilding the app never loses ratings or boards.

## What gets indexed (indexer.mjs)

A rescan runs on start, every 15 minutes, and when you click **Rescan**. Scanners add new items or refresh existing ones. They never change ratings, flags, notes, tags or boards.

- **Clips**: every Suno clip in each project's `clips.json`, with that draft's lyrics and the style. A clip whose id appears in a downloaded file's name plays from that file. Otherwise it opens on Suno.
- **Videos**: mp4, mov and webm files over 150 KB in finished-work folders (`build`, `delivery`, `outputs`, `out`, `renders`, `email`, `final`, …). Duplicate copies of the same file are skipped.
- **Images**: Midjourney plates, stills, refs, inspo and covers. Numbered frame sequences are skipped.
- **Audio**: final mixes in `out`, `outputs`, `final`, … that aren't a single clip, such as extend chains and masters. Stems and previews are skipped.
- **Poems**: Poetry Studio poems and pages with text. These are read from the local D1 SQLite in read-only mode and link to `poetry.localhost/?open=<id>`.

- **Emails**: what agents email him, see below.

When a file moves or is deleted, its item is marked missing and hidden, never deleted.

## Email (mail.mjs, mail_fetch.py)

Agents email their work to me@cdxker.com: song links, videos, film deliveries and daily poem digests. After each rescan, `mail_fetch.py` reads Fastmail over IMAP in a child process, so the server never waits on it. Credentials come from `IMAP_HOST`, `IMAP_PORT`, `IMAP_USER` and `IMAP_PASSWORD` in `~/.env` and are never logged.

- **Read only.** Folders are opened with EXAMINE and messages are fetched with `BODY.PEEK`. Nothing is marked read, moved, flagged, deleted or sent.
- **Where.** INBOX and the Music, Poems, Recordings, Rotations and Harbor folders, From me@cdxker.com only. `INBOX/Agent in mail` is skipped because it holds his own instructions to agents.
- **What's kept.** Agent deliveries addressed to me@ (songs, videos, poem digests, poem critiques, notebook transcriptions, playlists and artist research) and his own poem submissions to poems@. These are skipped: anything To agent@ (his instructions), `Fwd:` forwards, `Ack:` replies, Poetry calls listings, tests, job and engineering mail (PRs, deploys, Mintlify, Harbor), errands, receipts and vendors, personal, wellbeing and finance analyses, letters to real people, and notes he typed in webmail. The rules are `SKIP_RULES` and `INCLUDE_RULES` in `mail_fetch.py`. Each sync with new mail writes counts and examples to `mail/last-sync.json` and prints them in the server log.
- **Items.** Each kept message becomes an `email` item: the title is the subject, the body is the plaintext with quoted replies removed (capped at 40k characters), and the date is the Date header. Its url is `http://moody.localhost/email/<id>`, a readable page with clickable links, attachments and linked clips. `meta` holds `message_id`, `folder`, `from`, `to`, `category`, `attachments` (names), `attachment_items` (name, id, bytes), `songs` (Suno clips linked), `videos` (R2 and other video links) and `links`. The id is `hid("email:" + Message-ID)`.
- **Project.** If the email links Suno clips the library knows, it takes their project. Otherwise the subject is matched against music-lab folder names plus a few aliases (`ALIASES` in `mail.mjs`), and if that fails it falls back to the category: Poem digest, Agent digest, Music Lab digest, Notebook transcriptions, Playlists, Research, Poem submissions or Agent mail. Every sync re-files emails whose guess has changed.
- **Clips.** Every song an email links to gets the tag `emailed`. Tags are only ever added, so his own tags stay.
- **Attachments.** Audio, video and image attachments over 20 KB are saved to `mail/<email id>/`. Each one becomes its own item, with the same project as the email and the email's page as its thread. If an attachment has the same name and size as a file already in the library, it isn't saved again, and the email links to the existing item instead.
- **Incremental.** The `mail_sync` table stores the UIDVALIDITY and highest UID for each folder, so a rescan only fetches new mail and a sync with nothing new takes about 5 seconds. The first run backfills everything. Mail older than 14 days is marked seen, so only the last two weeks land in the Inbox. To backfill again, delete the folder's row from `mail_sync`. Email items aren't marked missing when a later scan doesn't see them, but attachment files are checked like manual items.

## Words

These follow `music-lab/GLOSSARY.md`. A **Clip** is one Suno result. A **Pick** is only what Denzell chooses. Agents can't set Picks or ratings; the MCP tools refuse.

## Keys (Library and loupe)

`1`–`5` rate, `0` clears the rating · `P` pick, `X` reject, `U` clear the flag · `6`–`9` set a color label · `B` adds the selection to the target board or removes it · arrows move · `E`, `Enter` or `Space` open the loupe, `Esc` or `G` go back to the grid · shift-click and ctrl-click select several, `Ctrl+A` selects all.

## MCP

Endpoint: `POST http://moody.localhost/mcp` (Streamable HTTP, JSON responses). It's registered in Claude Code (`claude mcp add --transport http --scope user moodyboards …`) and in Codex (`~/.codex/config.toml`).

`search_items` takes `kind: "email"` for agent delivery emails. Tools: `search_items`, `get_item`, `add_item`, `annotate_item`, `list_boards`, `get_board`, `create_board`, `add_to_board`, `remove_from_board`, `export_board`, `reindex`. Call `add_item` with a path or link and the thread link, and the finished work lands in the Inbox with a link back to the conversation that made it.

## reMarkable

A board exports to a grayscale PDF sized for the reMarkable screen. Each image or video frame gets a full-width page, poems, lyrics and email bodies are printed in full, and every item shows its link. **PDF** saves it to `exports/`, and **Send to reMarkable** also uploads it to `/MoodyBoards` on the tablet through [rmapi](https://github.com/ddvk/rmapi), installed at `~/go/bin/rmapi`.

To pair once: get a code from https://my.remarkable.com/device/desktop/connect, then run `~/go/bin/rmapi` and paste the code. The token is saved to `~/.config/rmapi/`.
