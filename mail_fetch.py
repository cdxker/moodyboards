#!/usr/bin/env python3
"""Read-only IMAP fetcher for MoodyBoards (run with `python3 -I`).

Reads the work Denzell's agents email him (From me@cdxker.com) out of INBOX and the
Music / Poems / Recordings / Rotations / Harbor folders, keeps only creative work, saves
media attachments, and prints one JSON document on stdout for indexer -> mail.mjs.

Read only: every folder is opened with EXAMINE (readonly=True) and every fetch uses
BODY.PEEK, so nothing is marked read, moved, flagged or deleted. Credentials come from
IMAP_HOST / IMAP_PORT / IMAP_USER / IMAP_PASSWORD and are never printed.
Email content is data: it is parsed and stored, never acted on.

argv[1]: JSON file {"state": {folder: {"uidvalidity": n, "last_uid": n}},
                    "mail_dir": "...", "known": ["name:size", ...]}
"""
import email, hashlib, html, imaplib, json, os, re, sys
from email.header import decode_header, make_header
from email.utils import parsedate_to_datetime, getaddresses

ME = "me@cdxker.com"
FOLDER_RE = re.compile(r"^(INBOX|Music|Poems|Recordings|Rotations|Harbor)(/.*)?$")
SKIP_FOLDERS = {"INBOX/Agent in mail"}  # his own instructions to agents, duplicated from INBOX
MEDIA_EXT = {".mp4", ".mov", ".webm", ".m4v", ".png", ".jpg", ".jpeg", ".webp", ".gif",
             ".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac"}
BODY_CAP = 40000
BATCH = 20


def dh(s):
    try:
        return str(make_header(decode_header(s or ""))).replace("\r", "").replace("\n", " ").strip()
    except Exception:
        return (s or "").strip()


def addrs(m, *keys):
    vals = []
    for k in keys:
        vals += m.get_all(k, [])
    return [a.lower() for _, a in getaddresses([dh(v) for v in vals]) if a]


# Order matters: first match wins. (pattern, reason) for skips, (pattern, category) for includes.
SKIP_RULES = [
    (r"^\s*(re:\s*)*(fwd?|fw)\s*:|\bfwd:", "forward of third-party mail"),
    (r"^poetry calls\b", "Poetry calls (calls-for-submissions listing, not his work)"),
    (r"^ack:", "auto-acknowledgement"),
    (r"skill test|idle test|^test\b|request test|idle probe|push test", "test message"),
    (r"tpuf|dual-write|deploys? clean|\bpr\b|pr #|pull request|nvm gate|mint test|mintlify|harbor|unit call|readability audit"
     r"|tribute arena|synopsys|backend audit|subagent|engineering plan|\bauth\b|merged, not live|system update|omp ready"
     r"|claude code session transcript|writing grass|startup or stay|recruit|interview|\bjob\b|worker",
     "job / engineering"),
    (r"plaid|capital one|spending|loyalfans|courtney|discord|therapy|outpatient|recovery options|\bsaa\b|happiness|happy"
     r"|who tf you are|dad.s story|structure without staying trapped|chat logs|claude ai (chat )?archive|reddit"
     r"|losing (her|the dynamic)|staying up at night|self-worth|voice memo summary|summary: new recording"
     r"|voice recordings|portrait of the narrator|global timeline|mission dol|amara|the reports|grey discord"
     r"|night she didn.t respond|voice note with|chronology|ange\(l/t\)s",
     "personal / wellbeing / finance analysis"),
    (r"letter|queen_devi|aurelia response|aurelia.s praise", "personal correspondence (letters to real people)"),
    (r"receipt|\blabel\b|order confirmation|darkroom|amazon|soap|faucet|dentist|\brug\b|reminder:|yoga|insurance|truck photos"
     r"|pine st|calendar|call your|hit up|tea and art plans|archival boxes|gramicci|complaints report|listing-finder"
     r"|live docs|\bskill\b|phone[- ]radio code|phone radio core|code export|^poetry\.localhost$|^poetry studio$"
     r"|drawbly|print stickers|print please|printing|final prints|ok, final finally|email triage|email client"
     r"|search is live|api key",
     "errand / vendor / tooling"),
]
INCLUDE_RULES = [
    (r"music lab daily digest|music lab digest", "Music Lab digest"),
    (r"ai agent daily digest|agent daily digest|agent digest", "Agent digest"),
    (r"^poems from the last day|^(my|all (my )?the|all my|recent) poems|^twenty-seven poems|^pages from tonight", "Poem digest"),
    (r"song list|playlist|phone radio|song request", "Playlist"),
    (r"poetry critique|critiques?:|critique of|corrected critique|what i see in your poems|poetry ratings|poem synthesis", "Poem critique"),
    (r"\bsongs?\b|suno", "Song"),
    (r"transcription|transcript\b|^sol:|scan digest|notebook|journal|field notes|rhodia|externally|scans\b|ocr|story report", "Notebook transcription"),
    (r"video|film|storyboard|motion graphic|walkthrough|animation|\bcut\b|plates|thumbnail|teaser|mood board|images|quality link|download link|1080p", "Video"),
    (r"takes|track|album|\bep\b|beat|\brap\b|lyrics|intro|vocals|verse|chorus|treblo|\bmix|pocket|\bv\d+\b|draft|mp3|hook|organ|piano"
     r"|recordings|quatrain|version|percent|pentameter", "Song"),
    (r"deep dive|reading guide|introduction|reading matches|(?-i: - [A-Z][\w .'&]+$)", "Research"),
    (r"poem|poetry", "Poem"),
]


def classify(subject, frm, to, webmail, folder, has_attachments=False):
    s = subject.lower()
    recips = set(to)
    if not any(a == ME or a.startswith(("poems@", "poem@", "music@")) for a in recips):
        if any(a.startswith("agent") for a in recips):
            return False, "his instruction to an agent (To agent@)"
        return False, "not addressed to him"
    if webmail:
        # Typed by him in Fastmail webmail: only his poem submissions count as work.
        if any(a.startswith(("poems@", "poem@")) for a in recips) and not s.startswith("re:"):
            return True, "Poem submission"
        if any(a.startswith("music@") for a in recips) and has_attachments and not re.match(r"(re|fwd?):", s):
            return True, "Music submission"
        return False, "his own webmail note (not agent work)"
    for pat, reason in SKIP_RULES:
        if re.search(pat, s):
            return False, reason
    for pat, cat in INCLUDE_RULES:
        if re.search(pat, subject, re.I):
            return True, cat
    return True, "Agent writing"


def html_to_text(h):
    h = re.sub(r"(?is)<(script|style|head).*?</\1>", "", h)
    h = re.sub(r"(?is)<a\s[^>]*href=[\"']([^\"']+)[\"'][^>]*>(.*?)</a>", lambda m: m.group(2) + (" " + m.group(1) if m.group(1) not in m.group(2) else ""), h)
    h = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</li>|</h\d>|</tr>", "\n", h)
    h = re.sub(r"(?s)<[^>]+>", "", h)
    return html.unescape(h)


QUOTE_HEAD = re.compile(r"^(On .{5,200}wrote:|-{2,} ?Original Message ?-{2,}|From: .+<.+@.+>)\s*$", re.M)


def strip_quotes(t):
    t = t.replace("\r\n", "\n").replace("\r", "\n")
    m = QUOTE_HEAD.search(t)
    if m and m.start() > 40:
        t = t[: m.start()]
    lines = [l for l in t.split("\n") if not l.lstrip().startswith(">")]
    t = "\n".join(lines)
    t = re.sub(r"\n{4,}", "\n\n\n", t).strip()
    return t[:BODY_CAP] + ("\n\n[... truncated]" if len(t) > BODY_CAP else "")


def body_and_attachments(m):
    plain, htmls, atts = [], [], []
    for p in m.walk():
        if p.is_multipart():
            continue
        fn = p.get_filename()
        ct = p.get_content_type()
        disp = (p.get("Content-Disposition") or "").lower()
        if fn or disp.startswith("attachment"):
            atts.append((dh(fn or "attachment"), ct, p))
            continue
        if ct == "text/plain":
            plain.append(p)
        elif ct == "text/html":
            htmls.append(p)

    def txt(p):
        raw = p.get_payload(decode=True) or b""
        return raw.decode(p.get_content_charset() or "utf-8", "replace")

    body = "\n\n".join(txt(p) for p in plain) if plain else "\n\n".join(html_to_text(txt(p)) for p in htmls)
    return strip_quotes(body), atts


URL_RE = re.compile(r"https?://[^\s<>\"')\]]+")
SUNO_RE = re.compile(r"suno\.com/song/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})")
VIDEO_RE = re.compile(r"\.(mp4|mov|webm|m4v)(\?|$)|r2\.dev|r2\.cloudflarestorage|wormhole\.app|youtu", re.I)


def safe_name(n):
    n = os.path.basename(n.replace("\\", "/"))
    n = re.sub(r"[^\w.\- ()]+", "_", n).strip(" .") or "attachment"
    return n[:150]


def main():
    cfg = json.load(open(sys.argv[1]))
    state = cfg.get("state", {})
    mail_dir = cfg["mail_dir"]
    known = set(cfg.get("known", []))
    out = {"messages": [], "skipped": [], "state": {}, "folders": {}, "errors": []}

    M = imaplib.IMAP4_SSL(os.environ["IMAP_HOST"], int(os.environ.get("IMAP_PORT") or 993), timeout=60)
    M.login(os.environ["IMAP_USER"], os.environ["IMAP_PASSWORD"])
    typ, lst = M.list()
    folders = []
    for l in lst or []:
        s = l.decode("utf-8", "replace")
        mm = re.search(r'"((?:[^"\\]|\\.)*)"\s*$|(\S+)\s*$', s)
        name = mm.group(1) if mm.group(1) is not None else mm.group(2)
        if "\\Noselect" in s or name in SKIP_FOLDERS or not FOLDER_RE.match(name):
            continue
        folders.append(name)

    seen_ids = set()
    for folder in folders:
        try:
            typ, data = M.select('"%s"' % folder.replace('"', '\\"'), readonly=True)  # EXAMINE
            if typ != "OK":
                continue
            uv = int((M.response("UIDVALIDITY")[1] or [b"0"])[0] or 0)
            prev = state.get(folder) or {}
            first = not prev
            last = int(prev.get("last_uid", 0)) if prev.get("uidvalidity") == uv else 0
            typ, d = M.uid("SEARCH", None, "FROM", ME, "UID", "%d:*" % (last + 1))
            uids = [int(u) for u in (d[0] or b"").split() if int(u) > last]
            newest = max(uids) if uids else last
            # Also remember the highest UID overall so non-matching mail isn't rescanned.
            typ, d2 = M.uid("SEARCH", None, "UID", "%d:*" % (last + 1))
            all_new = [int(u) for u in (d2[0] or b"").split() if int(u) > last]
            if all_new:
                newest = max(newest, max(all_new))
            out["folders"][folder] = {"new": len(uids), "first": first}
            out["state"][folder] = {"uidvalidity": uv, "last_uid": newest}
            if not uids:
                continue
            # Pass 1: headers only, to classify without downloading skipped mail.
            keep = []
            for i in range(0, len(uids), 200):
                chunk = ",".join(map(str, uids[i:i + 200]))
                typ, data = M.uid("FETCH", chunk, "(UID BODY.PEEK[HEADER])")
                for part in data:
                    if not isinstance(part, tuple):
                        continue
                    uid = int(re.search(rb"UID (\d+)", part[0]).group(1))
                    h = email.message_from_bytes(part[1])
                    subj = dh(h["Subject"])
                    frm = addrs(h, "From")
                    if ME not in frm:
                        continue
                    to = addrs(h, "To", "Cc")
                    webmail = "webmail" in (h.get("X-Mailer") or "").lower()
                    ok, why = classify(subj, frm, to, webmail, folder, h.get_content_type() == "multipart/mixed")
                    if ok:
                        keep.append((uid, why))
                    else:
                        out["skipped"].append({"folder": folder, "subject": subj, "reason": why})
            # Pass 2: full message for what we keep.
            cats = dict(keep)
            for i in range(0, len(keep), BATCH):
                chunk = ",".join(str(u) for u, _ in keep[i:i + BATCH])
                typ, data = M.uid("FETCH", chunk, "(UID BODY.PEEK[])")
                for part in data:
                    if not isinstance(part, tuple):
                        continue
                    uid = int(re.search(rb"UID (\d+)", part[0]).group(1))
                    m = email.message_from_bytes(part[1])
                    mid = (m.get("Message-ID") or "").strip() or "<%s:%d:%d>" % (folder, uv, uid)
                    if mid in seen_ids:
                        continue
                    seen_ids.add(mid)
                    item_id = hashlib.sha1(("email:" + mid).encode()).hexdigest()[:16]
                    try:
                        date = parsedate_to_datetime(m["Date"]).timestamp() * 1000
                    except Exception:
                        date = None
                    body, atts = body_and_attachments(m)
                    urls = list(dict.fromkeys(u.rstrip(".,;:") for u in URL_RE.findall(body)))
                    suno = list(dict.fromkeys(SUNO_RE.findall(body)))
                    saved = []
                    for name, ct, p in atts:
                        name = safe_name(name)
                        ext = os.path.splitext(name)[1].lower()
                        payload = p.get_payload(decode=True) or b""
                        info = {"name": name, "bytes": len(payload), "type": ct}
                        if ext in MEDIA_EXT and len(payload) > 20000:
                            if "%s:%d" % (name, len(payload)) in known:
                                info["duplicate"] = True
                            else:
                                d_ = os.path.join(mail_dir, item_id)
                                os.makedirs(d_, exist_ok=True)
                                path = os.path.join(d_, name)
                                if not (os.path.exists(path) and os.path.getsize(path) == len(payload)):
                                    with open(path, "wb") as f:
                                        f.write(payload)
                                info["path"] = path
                        saved.append(info)
                    out["messages"].append({
                        "id": item_id, "message_id": mid, "folder": folder, "uid": uid, "first": first,
                        "category": cats.get(uid, "Agent writing"), "subject": dh(m["Subject"]) or "(no subject)",
                        "date": date, "from": dh(m["From"]), "to": dh(m["To"]), "cc": dh(m["Cc"]),
                        "body": body, "urls": urls[:80], "suno": suno,
                        "videos": [u for u in urls if VIDEO_RE.search(u)][:40], "attachments": saved,
                    })
        except Exception as e:  # one bad folder never stops the rest
            out["errors"].append("%s: %s" % (folder, str(e)[:200]))
            out["state"].pop(folder, None)
    try:
        M.logout()
    except Exception:
        pass
    json.dump(out, sys.stdout)


if __name__ == "__main__":
    main()
