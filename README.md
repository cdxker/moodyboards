# MoodyBoards

MoodyBoards is a local library for images, videos, music, poems and delivery emails. Collect references on boards, arrange shots into storyboards and compare drafts with timed comments.

[Using it](#using-it) · [Run locally](#run) · [Reviews](REVIEW.md) · [iPhone](mobile/README.md)

## Screenshots

These January 2027 screenshots show a sample library with *Out of This Skin* artwork from the [design system](https://moodyboards-design.pages.dev). Select an image to enlarge it.

[![Organize in dark mode with nine red and teal stills, a board list, search and layout controls](docs/screenshots/organize.webp)](docs/screenshots/organize.webp)

**Studio journal** groups drafts and saves by day. **Moodboards** shows each board as a collage.

<p>
  <a href="docs/screenshots/journal.webp"><img src="docs/screenshots/journal.webp" width="49%" alt="Studio journal with a draft ready for review, three saved items and a final take"></a>
  <a href="docs/screenshots/moodboards.webp"><img src="docs/screenshots/moodboards.webp" width="49%" alt="Six moodboards with cover collages, item counts and section counts"></a>
</p>

The **storyboard** marks new panels and shows each shot’s duration. Open a panel to see it on the timeline.

<p>
  <a href="docs/screenshots/storyboard.webp"><img src="docs/screenshots/storyboard.webp" width="49%" alt="Eight numbered storyboard panels with shot notes, durations and two new frames"></a>
  <a href="docs/screenshots/panel-viewer.webp"><img src="docs/screenshots/panel-viewer.webp" width="49%" alt="Panel seven, Two ribbons, with a playback timeline, tags and filmstrip"></a>
</p>

In **audio review**, jump to a comment on the waveform. In **History**, compare two visual takes side by side.

<p>
  <a href="docs/screenshots/audio-review.webp"><img src="docs/screenshots/audio-review.webp" width="49%" alt="Audio player comparing two takes with three changed sections and a comment at 32 seconds"></a>
  <a href="docs/screenshots/compare-takes.webp"><img src="docs/screenshots/compare-takes.webp" width="49%" alt="Takes 3 and 2 side by side in History with a comment on Take 3"></a>
</p>

### Mobile

The [iPhone client](mobile/README.md) uses the same library. Browse the grid, open a board or save a frame to a section.

<p>
  <a href="docs/screenshots/mobile-library.webp"><img src="docs/screenshots/mobile-library.webp" width="32%" alt="Mobile library with search, media filters and a two-column grid"></a>
  <a href="docs/screenshots/mobile-board.webp"><img src="docs/screenshots/mobile-board.webp" width="32%" alt="Light trails board in dark mode with four images"></a>
  <a href="docs/screenshots/mobile-save.webp"><img src="docs/screenshots/mobile-save.webp" width="32%" alt="Save to board sheet listing boards and nested storyboard sections"></a>
</p>

## Using it

Open [MoodyBoards](http://moody.localhost) to browse work from music-lab, Poetry Studio and Pictures, including Suno clips, Midjourney plates, mixes and agent deliveries. You cull like in Lightroom and gather like on Pinterest or in Midjourney moodboards. Agents reach it over MCP, and boards print to the reMarkable.

**Journal** is the homepage. It shows the latest published draft or final for each board and groups saves by project and day, up to 100 entries. Mark as seen applies to that draft in this browser. Back, Forward and reload return to the row you were reading; a link to the journal starts at the top. **Organize** opens the library and **Moodboards** shows every board as a card. **Shorts** plays what agents have submitted, one clip at a time (see below). Use `G` then `J`, `S`, `O` or `M` to switch between them. The sidebar lists Organize, Journal, Shorts and Moodboards above the top-level boards. `[` toggles the sidebar and `T` switches light and dark. Organize and every board use the same gallery, top strip (search, Liked, Filter, Sort, layout) and selection bar. A board shows its name above the gallery. If a draft is available, you can review it there or open **History** to compare takes.

- **Like or dislike.** That's the only rating. The heart on a tile likes it, `L` likes, `D` dislikes and `U` clears. **Liked** in the toolbar, or `Shift+L`, shows only liked work. Agents never like or dislike anything.
- **Layout and size.** The buttons at the top right, or `1`, `2` and `3`, switch between **Staggered** (Pinterest columns), **Square** (an even grid of square crops) and **Full** (even rows, every picture whole at one height per row). The chevron menu also sets the size: Tiny, Small, Medium or Large. Your choice is remembered.
- **Loading.** Every tile's size is known before its picture arrives, from the measured width and height or a blurred 16px preview, so tiles never jump. Pictures fade in over the blur, and the next page loads before you reach the bottom.
- **Video length.** A video's tile says how long it runs at the bottom right, as on YouTube, and goes on saying it while the preview plays.
- **Filter and sort.** Search with `/`. **Filter**, or `F`, opens a floating panel to narrow by kind, project and tag, and shows a count while any are on. `Shift+F` clears them. Each is a list with counts and a check on the one that is on, and a long list has a field to search it. In Organize the lists cover the library. On a board, in its History or on a shared selection they hold only what is there, and each count is what choosing that row would show with search, Liked and the other filters left as they are. **Audio** covers both Suno songs and final mixes. **Sort** has Newest, Oldest and Shuffle (Shuffle again reseeds the order). Boards add Board order, where you can drag tiles to rearrange them.
- **Select.** Shift-click or ctrl-click any tile to start selecting, or use the square on a tile, `X`, or `Ctrl+A`. While anything is selected a plain click picks more, and shift-click picks everything between. A selected picture steps back inside a gray frame. The selection bar floats over the bottom of the page: icons like, copy a link, comment and remove from this board, **Move to…** and **Select all** stay words, and **Save to board** is the one filled button.
- **Selection links.** The link icon in the selection bar makes `http://moody.localhost/s/<id>` without touching any board, for showing a few examples to an agent. A browser opens it as a gallery. curl gets a plain-text list with titles, paths and image URLs, and MCP agents read it with `get_selection`.
- **Boards, projects and sections.** A board can hold sections, which are boards themselves, so a project like *Out of This Skin* can have Theme, Characters / Drummer, Characters / Siren, Room, Storyboard and Resources. A project page shows every section in order under its own header. The sidebar lists only top-level boards. Drag a board in the sidebar onto another to nest it. The **⋯** on a board in the sidebar (or a right click) has Rename, description, Add section, Move to, Export PDF, Send to reMarkable and Delete. Renamed boards keep their old names as aliases, so older scripts still find them.
- **Storyboards.** A section can be shown as a storyboard (the board's **⋯**, or an agent's `save_storyboard`). On its project it is one tile with frames stacked behind it: move across the tile to run through the panels, and click to open it. It opens as a sheet over the page, with every panel numbered in order with its title, note, rough seconds and act, and **NEW** on the frames the storyboard before it did not have. `+` and `-` (or the buttons, or ctrl-scroll) go from eight panels across to one, and from two across down the sheet loads the full frames instead of thumbnails. Panels select like any tile, and the link the selection bar copies reads `Storyboard 02, panels 8, 12, 13, 14: <link>`. A panel opened large gets the cuts on a timeline: `Space` plays the storyboard at each panel's seconds, and `X` selects the panel without leaving it. `Esc` closes the sheet.
- **Save.** `B` saves to the last board you used. `S` opens the picker, which searches boards by name or path and can create a new board. On a board, `M` moves the selection to another board or section.
- **Audio review.** A published audio version on a board plays as a waveform with your timed comments on it. Switch between takes A and B at the same moment, match their levels, step through the changed sections, and mark which later take addresses each critique. Agents can post their own timed notes, which are kept apart from yours. Level matching and changed sections use the optional `signal` command when it is installed and an estimate otherwise (see `REVIEW.md`, `audio-review.mjs`).
- **Detail view.** `E` opens the tile under the pointer, `Enter` or `Space` the one the arrows are on. Arrows or `J`/`K` step through, and `Esc` or `G` goes back. `Space` plays or pauses a video, `M` mutes it and `F` makes it fullscreen. The panel on the right holds the item's tags, boards and links. A one-line comment box and the item's comments sit under the picture or player. `C` puts the caret in it and `Enter` posts. In any grid, the speech bubble on a tile, or `C` over it, opens a small comment card on the tile, so a remark does not need the item opened large. `V`, or the microphone in the comment line, says it instead, as in Shorts, and on a board's draft too. A comment belongs to the item, so it shows in Organize and on every board that holds the item (see `REVIEW.md`).
- **Next and previous.** With an item open large, scroll down for the next one and up for the previous, or use the arrows. One flick is one item. Long poems, emails and comments scroll to their end first, and the filmstrip scrolls by itself.
- **Image zoom.** Click or tap the picture to zoom in or return to fit. Pinch or ctrl-scroll to zoom around a point, then drag or scroll to pan. The − and + buttons zoom from the center. Click the percentage to fit the whole picture again.
- **Keys and hints.** A key acts on the selection, or the item open large, or else the tile under the pointer or the one the arrows are on: rest on a picture and press `L`. Rest on any control and a hint says what it is and which keys do the same. The first hint waits a moment and fades in. While one is showing, the next is there at once. `?` opens a panel that lists every shortcut and finds one as you type.

## Shorts (shorts.mjs)

Agents submit clips, and you scroll through them when you have a minute. The queue is finite: after the last one the page says **No more content**. How you react is the feedback. You can comment too, but never have to.

- **Watch.** Scroll, swipe or press the arrows. Clips loop until you move on. **Move on when a clip ends** is under `⋯` (or `A`). `Space` or a tap pauses, `M` is sound.
- **Like** (`L`) is the same like as in the library. **SLOP** (`D`) moves straight to the next one. It stays in Shorts and does not dislike the piece in the library. Scroll back and press either again to take it back.
- **Comment** (`C`, or the speech bubble). The same small card as on a tile in the gallery. It says the moment the comment is pinned to, where the clip was when you started typing, and the clip keeps playing. Comments show only as marks on the timeline under the clip: point at one or tap it to read it, click it to go there. They are the library's own comments, so they are on the piece everywhere. The watch clock stops while the card is open.
- **Say it** (`V`, or the microphone). A voice note is a comment you speak. It records from the press, and the clip runs on without its sound while you talk. `V`, `Enter`, the microphone or Send ends it, `Esc` throws it away, and scrolling on sends it. Whisper writes it down on this machine (`transcribe.py`, which can take a while for long notes) and it becomes an ordinary comment with the recording kept beside it in `voice/` in the data folder. The agent gets the words, the recording, and the second of the clip each sentence was said over. If the browser treats `http://moody.localhost` as insecure and hides the microphone, Shorts opens on the same local server at `http://127.0.0.1:5230/#shorts` before playback starts. On a phone use `https://moody.cdxker.com/#shorts`. If recording is unavailable, the microphone menu also lets you attach an audio file and press Send.
  - **After Send**, the browser keeps a copy in IndexedDB until the server confirms the recording. If sending fails, use Retry or Download. Pending sends retry on reconnect or when you reopen the app in the same browser at the same address. If browser storage is unavailable, keep the tab open until the note is sent or downloaded.
  - A pause does not end the note. If the device stops recording, press Send to keep what was captured. The recording is playable even if Whisper cannot detect words.
- **Move a comment.** Drag its mark along the timeline, here or on any video in the library. The clip follows, and on a voice note the second of each sentence moves with it. The card that records can be dragged out of the way by anything but its buttons.
- **Download** is under `⋯`, and in an open row in Analytics.
- **Loading.** The next three clips get ready while one plays, each waiting until the ones before it can play through, so the clip on screen never shares the connection.
- **Double-tap** likes. Drag along the timeline to move through a clip.
- **Layout.** It follows Reels: everything is on the clip. The actions are down its right side, the name and the agent's description are in the bottom left, and the timeline runs along its foot. Press a long description to read all of it. Previous and next are at the edge of the page. On a phone the clip has the whole page.
- **What finishes a short.** Scrolling past it, a like, or SLOP. Closing the page or scrolling back does not, so it waits for next time.
- **What is recorded.** Every viewing: time watched, with sound or without, each second of the clip and how long it held you, full plays, pauses, and how and when you left. Time counts only while the clip is playing on a visible page, and stops after three minutes without a touch, or twice the clip's length if that is longer. A clip that will not play is reported as that, not as a rejection.
- **Analytics** (`#shorts/analytics`) has the totals, when you scroll away, how each agent and project does, and a log of every short. Open a row for its second-by-second chart and each viewing. **Requeue all** puts the latest take of everything you have finished back in the feed and keeps your likes, SLOPs, comments and viewings. Undo is in the message that follows.
- **Agents** use `submit_short` and `shorts_feedback` over MCP. Without MCP: `POST /api/shorts` with `{"path","agent","title","description","project","thread","revises"}`, and `GET /api/shorts/feedback?agent=<name>&after=<cursor>`. A new take of something you have not seen yet replaces it. Each submission plays a frozen copy, so feedback always belongs to the version you saw. Only the page can record a reaction or a viewing.

## Run

The server is Node's standard library only. The page is a React app in `web/` (Vite, Tailwind, shadcn/ui), built once into `web/dist`. The design system is live at http://moody.localhost/design.html, with a public snapshot at https://moodyboards-design.pages.dev (rebuilt by `design-site.sh`).

```sh
set -a; source ~/.env >/dev/null 2>&1; set +a; node --no-warnings server.mjs     # 127.0.0.1:5230; PORT, MUSIC_LAB, MOODY_DATA override
```

It runs as the systemd user unit `moodyboards.service` (unit file in `systemd/`, installed to `~/.config/systemd/user/`), so it starts on boot and restarts if it crashes. The unit loads `~/.env` for the `IMAP_*` variables the email sync needs; without them everything else still works. Restart with `systemctl --user restart moodyboards`, read logs with `journalctl --user -u moodyboards -f`. Caddy serves `caddy/moody` at moody.localhost and moody.nightbrew; to install it, run `caddy/install.sh` from the root pane. `https://moody.cdxker.com` is the same app through a Cloudflare tunnel (`moodyboards-tunnel.service`, token in `~/.config/moodyboards/`). The app has no login of its own, so that address must stay behind its Cloudflare Access application ("MoodyBoards"); the tunnel also refuses requests without an Access token. The server needs no install. It serves the built page from `web/dist`, so build it once after cloning and again after pulling changes to `web/`. The server reads the built files on each request, so a rebuild needs no restart:

```sh
cd web && npm install && npm run build    # writes web/dist; the server shows a short notice until it exists
```

Data lives in `~/.local/share/moodyboards/`: `moody.db` (SQLite), `thumbs/` (640px ffmpeg thumbnails, made on first view; their sizes and blurred previews are filled in on start and every 15 minutes, and so is each video's length), `exports/` (board PDFs) and `mail/` (saved email attachments, one folder per email). It's kept outside the repo, so rebuilding the app never loses likes or boards.

## Web app (web/)

React 19 and TypeScript on Vite, styled with Tailwind v4, with controls from [shadcn/ui](https://ui.shadcn.com) (new-york style, Lucide icons, Radix underneath).

```sh
cd web
npm run dev          # http://127.0.0.1:5231 with hot reload; /api, /thumb, /file, /mcp … proxy to MOODY_API or 127.0.0.1:5230
npm run typecheck
npm run build        # tsc -b && vite build → web/dist (index.html, design.html, hashed assets)
```

Before opening a pull request, run every check at once from the repo root. It runs each `*.test.mjs` file in the checkout, the type check and the production build side by side, all against a throwaway `HOME`, `MOODY_DATA` and `MUSIC_LAB`. It needs `web/node_modules`, so run `npm ci` in `web/` first:

```sh
node scripts/check.mjs   # prints each check's time, and the full log of any that fail
```

To try changes without touching the real library, run a second server on a copy of the data (`MOODY_DATA=<copy> PORT=5232 node server.mjs`) and start the dev server with `MOODY_API=http://127.0.0.1:5232`.

`npm run dev` and `npm run build` set `RAYON_NUM_THREADS` and `TOKIO_WORKER_THREADS` to 2 unless they are already set, so the Rust thread pools in Rolldown and Tailwind start two threads each instead of one per core. On this shared 24-core machine that cut the CPU of a build by about 30%. Set either variable to use more. The scripts use POSIX shell syntax (`VAR=value` and `${VAR:-2}`), so they need a POSIX shell such as the one on macOS or Linux: `cmd.exe` can't run them. Anything that runs `vite` directly, such as `design-site.sh`, doesn't get these defaults.

- `src/index.css` is the design system: black, white and neutral grays for light and dark, mapped onto shadcn's variables (`--primary` is ink, `--accent` the hover surface), with Space Grotesk for the interface, Newsreader for poems and JetBrains Mono for values, plus the type scale, radii, shadows and easing. Components take their look only from these tokens, never a one-off colour, size or radius.
- `src/components/ui/` holds the shadcn components, added with `npx shadcn@latest add <name>` and then restyled (controls as words, 1px boxes, 2px corners). Everything else in `src/components/` is MoodyBoards: the sidebar and board list, top bar, filters, gallery and tiles, board menu, boards page, detail view, board picker and dialogs.
- `src/lib/store.ts` is one zustand store with every action: routing, loading, selection, likes, boards and sections. `src/lib/layout.ts` is the pure gallery layout (Staggered, Square and Full), `src/lib/shortcuts.ts` lists every shortcut once, `src/hooks/use-keyboard.ts` acts on that list, and `src/components/Hints.tsx` draws the hints. To give a control a hint, spread `hint("Name", "shortcutId")` on it in place of a `title`.
- Existing links still work, including `#organize`, `#boards`, `#board/<id>`, `#item/<id>`, `#design`, and `/s/<id>` for selections. Opening an item on a board adds `/item/<id>` to the board or section hash. Copy that URL to reopen the item with its board filmstrip. Back returns to the gallery in one step and Forward reopens the last item viewed. Preferences keep their `moody:*` keys in localStorage.
- `src/design/DesignPage.tsx` is the design system page, built as `design.html`.

The previous plain-JavaScript page is kept in `legacy-public/` for reference. Nothing serves it.

## What gets indexed (indexer.mjs)

A rescan runs on start, every 15 minutes, and when you click **Rescan**. Scanners add new items or refresh existing ones. They never change likes, notes, tags or boards.

- **Audio, songs** (`song`): every Suno clip in each project's `clips.json`, with that draft's lyrics and the style. A clip whose id appears in a downloaded file's name plays from that file. Otherwise it opens on Suno.
- **Videos**: mp4, mov and webm files over 150 KB in finished-work folders (`build`, `delivery`, `outputs`, `out`, `renders`, `email`, `final`, …). Duplicate copies of the same file are skipped.
- **Images**: Midjourney plates, stills, refs, inspo and covers. Numbered frame sequences are skipped.
- **Audio, mixes** (`audio`): final mixes in `out`, `outputs`, `final`, … that aren't a single clip, such as extend chains and masters. Stems and previews are skipped.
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
- **Incremental.** The `mail_sync` table stores the UIDVALIDITY and highest UID for each folder, so a rescan only fetches new mail and a sync with nothing new takes about 5 seconds. The first run backfills everything. On the first import, mail older than 14 days is marked seen. To backfill again, delete the folder's row from `mail_sync`. Email items aren't marked missing when a later scan doesn't see them, but attachment files are checked like manual items.

## MCP

Endpoint: `POST http://moody.localhost/mcp` (Streamable HTTP, JSON responses). It's registered in Claude Code (`claude mcp add --transport http --scope user moodyboards …`) and in Codex (`~/.codex/config.toml`).

Tools: `search_items`, `get_item`, `add_item`, `annotate_item`, `list_boards`, `get_board`, `create_board`, `move_board`, `add_to_board`, `remove_from_board`, `export_board`, `get_selection`, `save_storyboard`, `submit_short`, `shorts_feedback`, `reindex`.

- Call `add_item` with a path or link and the thread link, and finished work lands in the library with a link back to the conversation that made it.
- `get_item` includes Denzell's comments on the item. A comment belongs to the item, wherever he wrote it. `watch_board` (see `REVIEW.md`) follows a board's new comments: on its drafts and on every item it holds.
- Boards are named by id, by name, or by path with a spaced slash: `"Out of This Skin / Storyboard"`. `add_item` and `add_to_board` create any missing boards along a path. A plain name means a top-level board first, then an alias, then a section only if exactly one has that name.
- `save_storyboard` takes a board and the panels in order (`id`, `title`, `note`, `seconds`, `act`) and replaces the board's list with them, so a redraft is one call. Nobody draws a contact sheet: the app lays the panels out, and works out which frames are new since the storyboard before. Without MCP: `PUT /api/boards/<id>/storyboard` with `{"panels": [...]}`.
- `get_board` with `deep: true` returns a project with every section's items. `list_boards` returns each board's path, parent and total.
- `search_items` takes `kind: "email"` for agent delivery emails.
- Likes and dislikes are Denzell's alone; the tools refuse to set them.

## reMarkable

A board exports to a grayscale PDF sized for the reMarkable screen. Each image or video frame gets a full-width page, poems, lyrics and email bodies are printed in full, and every item shows its link. **PDF** saves it to `exports/`, and **Send to reMarkable** also uploads it to `/MoodyBoards` on the tablet through [rmapi](https://github.com/ddvk/rmapi), installed at `~/go/bin/rmapi`.

To pair once: get a code from https://my.remarkable.com/device/desktop/connect, then run `~/go/bin/rmapi` and paste the code. The token is saved to `~/.config/rmapi/`.
