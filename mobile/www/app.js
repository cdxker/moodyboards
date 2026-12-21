const $ = (s) => document.querySelector(s);
const main = $("main"),
  detail = $("#detail"),
  sheet = $("#sheet"),
  search = $("input");
const native = window.Capacitor?.isNativePlatform();
let base = native
  ? localStorage.server || "http://moody.nightbrew"
  : location.origin;
let tab = "Library",
  board = null,
  kind = "All",
  items = [],
  revision = 0,
  timer;
const kinds = {
  All: "",
  Images: "image",
  Audio: "audio,song",
  Videos: "video",
  Poems: "poem",
  Mail: "email",
};
const paths = {
  Library: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  Boards: "M3 5h7l2 3h9v12H3z",
  Liked: "M12 21 3 12C-3 4 7 0 12 7 17 0 27 4 21 12Z",
  settings:
    "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  search: "M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0M15 15l6 6",
  back: "M15 5l-7 7 7 7",
  close: "M5 5l14 14M5 19 19 5",
  play: "M7 4v16l13-8z",
  sound: "M4 10v4m4-9v14m4-12v10m4-14v18m4-12v6",
  save: "M6 3h12v18l-6-4-6 4z",
  image: "M3 4h18v16H3zM3 16l6-6 5 5 3-3 4 4",
};
const icon = (name, fill = false) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="${fill ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
const esc = (text) =>
  String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const media = (route, id) =>
  esc(base + "/" + route + "/" + encodeURIComponent(id));
const title = (i) => i.title || i.project || i.kind;
async function api(path, data, method = data ? "POST" : "GET", host = base) {
  const url = host + "/api/" + path;
  const headers = { "Content-Type": "application/json" };
  let result;
  if (native) {
    result = await window.Capacitor.Plugins.CapacitorHttp.request({
      url,
      method,
      headers,
      data,
      connectTimeout: 9000,
      readTimeout: 20000,
    });
  } else {
    const r = await fetch(url, { method, headers, body: JSON.stringify(data) });
    result = { status: r.status, data: await r.json().catch(() => null) };
  }
  if (result.status < 200 || result.status >= 300 || !result.data)
    throw Error(result.data?.error || "Server unavailable");
  return result.data;
}
$("#settings").innerHTML = icon("settings");
$("#glass").innerHTML = icon("search");
$("#back").innerHTML = icon("back");
$("#back").onclick = () => navigate("Boards");
function navigate(next, b = null) {
  tab = next;
  board = b;
  kind = "All";
  search.value = "";
  window.scrollTo(0, 0);
  refresh();
}
function chrome() {
  const listing = tab === "Boards" && !board;
  $("h1").textContent = board?.name || tab;
  $("#back").hidden = !board;
  search.placeholder = listing
    ? "Find a board"
    : board
      ? "Search this board"
      : "Search your library";
  $("nav").innerHTML = ["Library", "Boards", "Liked"]
    .map((t) => `<button aria-current="${tab === t}">${icon(t)}${t}</button>`)
    .join("");
  for (const btn of $("nav").children)
    btn.onclick = () => navigate(btn.textContent);
  $("#filters").innerHTML = listing
    ? ""
    : Object.keys(kinds)
        .map((k) => `<button aria-pressed="${kind === k}">${k}</button>`)
        .join("");
  for (const btn of $("#filters").children)
    btn.onclick = () => {
      kind = btn.textContent;
      refresh();
    };
}
// A song can have a separate recording alongside its cover, or the recording itself in path.
const songFile = (i) =>
  i.kind === "song" && /\.(mp3|wav|m4a|flac|aac|ogg|opus)$/i.test(i.path || "");
const playableAudio = (i) =>
  (i.kind === "audio" && i.path) ||
  (i.kind === "song" && (i.audio || songFile(i)));

function tile(i, isBoard) {
  const audio = ["audio", "song"].includes(i.kind),
    video = i.kind === "video",
    paper = ["poem", "email"].includes(i.kind);
  const id = isBoard ? i.cover_id : i.id;
  const art = paper
    ? `<span class="paper">${esc(i.body || title(i))}</span>`
    : id && i.kind !== "audio" && !songFile(i)
      ? `<img loading="lazy" alt="" src="${media("thumb", id)}">`
      : "";
  const subtitle = isBoard
    ? i.total + " items"
    : [audio ? "Audio" : i.kind, i.project].filter(Boolean).join(" · ");
  return `<button class="tile"${playableAudio(i) ? " data-playable-audio" : ""}><span class="art">${icon(audio ? "sound" : isBoard ? "Boards" : "image")}${art}
 ${video || audio ? `<span class="badge">${icon(video ? "play" : "sound")}</span>` : ""}
 ${i.flag === 1 ? `<span class="love">${icon("Liked")}</span>` : ""}</span>
 <b>${esc(isBoard ? i.name : title(i))}</b><small>${esc(subtitle)}</small></button>`;
}
document.addEventListener(
  "error",
  (e) => {
    if (e.target.matches?.(".art img")) e.target.remove();
    if (e.target.matches?.(".hero, audio") && $("#feedback"))
      $("#feedback").textContent =
        "Media unavailable. Check your connection or file format.";
  },
  true,
);
async function refresh(append = false) {
  clearTimeout(timer);
  const rev = ++revision,
    q = search.value.trim().toLowerCase(),
    listing = tab === "Boards" && !board;
  if (!append) {
    chrome();
    items = [];
    main.innerHTML = '<div class="grid"></div><p class="center">Loading…</p>';
  } else $(".more").disabled = true;
  try {
    let rows, total;
    if (listing) {
      rows = (await api("boards")).filter((b) =>
        [...b.path, b.name].join(" ").toLowerCase().includes(q),
      );
      rows = rows.map((b) => ({ ...b, name: [...b.path, b.name].join(" / ") }));
    } else if (board) {
      const seen = new Set();
      rows = (await api("boards/" + board.id + "?deep=1")).items.filter(
        (i) =>
          i.flag >= 0 &&
          (!kinds[kind] || kinds[kind].split(",").includes(i.kind)) &&
          [i.title, i.project, i.body, ...i.tags]
            .join(" ")
            .toLowerCase()
            .includes(q) &&
          !seen.has(i.id) &&
          seen.add(i.id),
      );
    } else {
      const params = new URLSearchParams({
        limit: 40,
        offset: items.length,
        query: q,
        kind: kinds[kind],
        flag: tab === "Liked" ? "1" : "",
      });
      const page = await api("items?" + params);
      rows = page.items;
      total = page.total;
    }
    if (rev !== revision) return;
    $(".center")?.remove();
    $(".more")?.remove();
    const start = items.length;
    items.push(...rows);
    $(".grid").insertAdjacentHTML(
      "beforeend",
      rows.map((i) => tile(i, listing)).join(""),
    );
    rows.forEach(
      (i, n) =>
        ($(".grid").children[start + n].onclick = () =>
          listing ? navigate("Boards", i) : openItem(i)),
    );
    if (!items.length)
      main.innerHTML = '<p class="center">No matches here.</p>';
    if (total > items.length && rows.length) {
      main.insertAdjacentHTML(
        "beforeend",
        '<button class="action more">Load more</button>',
      );
      $(".more").onclick = () => refresh(true);
    }
  } catch {
    if (rev !== revision) return;
    main.innerHTML =
      '<div class="center">Couldn’t load MoodyBoards.<button class="action more">Try again</button><button id="connect">Check connection</button></div>';
    $(".more").onclick = () => refresh();
    $("#connect").onclick = connection;
  }
}
search.oninput = () => {
  revision++;
  clearTimeout(timer);
  timer = setTimeout(() => refresh(), 250);
};
function panel(name, html) {
  sheet.innerHTML = `<div class="row"><h2>${name}</h2><button aria-label="Dismiss">${icon("close")}</button></div>${html}<p role="status"></p>`;
  $("#sheet button").onclick = () => sheet.close();
  sheet.showModal();
}
function connection() {
  panel(
    "Connection",
    native
      ? `<p>Use a server reachable from this phone on your private network.</p><input aria-label="Server address" class="field" type="url" value="${esc(base)}"><button class="solid action">Test and save</button>`
      : '<p>This preview uses the local MoodyBoards server on port 5230.</p><button class="solid action">Reconnect</button>',
  );
  $("#sheet .action").onclick = async () => {
    const status = $("#sheet [role=status]");
    try {
      const url = new URL(native ? $(".field").value : base);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.pathname !== "/"
      )
        throw Error();
      status.textContent = "Connecting…";
      if (!Array.isArray(await api("boards", undefined, "GET", url.origin)))
        throw Error();
      base = url.origin;
      if (native) localStorage.server = base;
      sheet.close();
      navigate("Library");
    } catch {
      status.textContent =
        "Couldn’t reach MoodyBoards. Check the address and network.";
    }
  };
}
$("#settings").onclick = connection;
async function picker(item) {
  panel(
    "Save to board",
    '<input type="search" class="field" placeholder="Find or create a board"><div id="choices"></div>',
  );
  const choices = $("#choices"),
    field = $(".field"),
    status = $("#sheet [role=status]");
  let boards;
  try {
    boards = await api("boards");
  } catch {
    status.textContent = "Couldn’t load boards.";
    return;
  }
  let saving = false;
  async function save(board) {
    if (saving) return;
    saving = true;
    try {
      if (!board) {
        board = await api("boards", { name: field.value.trim() });
        boards.unshift(board);
        field.value = "";
        render();
      }
      await api("boards/" + board.id + "/items", { ids: [item.id] });
      if (choices.isConnected) {
        sheet.close();
        $("#feedback").textContent = "Saved to " + board.name;
      }
    } catch {
      status.textContent = "Couldn’t save. Try again.";
    } finally {
      saving = false;
    }
  }
  function render() {
    const q = field.value.trim();
    choices.replaceChildren();
    function option(label, b) {
      const button = document.createElement("button");
      button.className = "pick";
      button.textContent = label;
      button.onclick = () => save(b);
      choices.append(button);
    }
    if (q && !boards.some((b) => b.name.toLowerCase() === q.toLowerCase()))
      option("+ Create “" + q + "”");
    for (const b of boards) {
      const path = [...(b.path || []), b.name].join(" / ");
      if (path.toLowerCase().includes(q.toLowerCase())) option(path, b);
    }
  }
  field.oninput = render;
  render();
}
function stage(i) {
  const file = media("file", i.id);
  if (i.kind === "image")
    return `<img class="hero" alt="${esc(title(i))}" src="${file}">`;
  if (i.kind === "video")
    return `<video class="hero" poster="${media("thumb", i.id)}" controls playsinline src="${file}"></video>`;
  if (i.kind === "audio") return `<audio controls src="${file}"></audio>`;
  if (i.kind === "song") {
    const link = /^https?:\/\//i.test(i.url)
      ? `<a href="${esc(i.url)}" target="_blank" rel="noopener">Listen on Suno</a>`
      : "";
    const cover =
      !songFile(i) && (i.path || i.thumb_url)
        ? `<img class="hero" alt="" src="${media("thumb", i.id)}">`
        : "";
    const recording = i.audio ? media("audio", i.id) : file;
    return (
      cover +
      (playableAudio(i) ? `<audio controls src="${recording}"></audio>` : link)
    );
  }
  return "";
}
function openItem(item) {
  detail.innerHTML = `<div class="row"><button aria-label="Close">${icon("close")}</button><div class="space"></div><button id="like"></button><button class="action solid" id="save">${icon("save")}Save</button></div>
 <div id="feedback" role="status"></div>${stage(item)}<h2>${esc(title(item))}</h2><p>${esc([item.project, ...item.tags].filter(Boolean).join(" · "))}</p><div class="prose"></div>`;
  const feedback = $("#feedback"),
    like = $("#like"),
    prose = $(".prose");
  detail.showModal();
  detail.scrollTop = 0;
  detail.querySelector("button").onclick = () => detail.close();
  detail.onclose = () => detail.replaceChildren();
  $("#save").onclick = () => picker(item);
  function heart() {
    like.innerHTML = icon("Liked", item.flag === 1);
    like.setAttribute("aria-label", item.flag === 1 ? "Unlike" : "Like");
  }
  heart();
  like.onclick = async () => {
    const flag = item.flag === 1 ? 0 : 1;
    like.disabled = true;
    try {
      await api("items/" + item.id, { flag }, "PATCH");
      item.flag = flag;
      heart();
      const tileButton = $(".grid")?.children[items.indexOf(item)];
      if (tileButton) {
        if (tab === "Liked" && !flag) refresh();
        else {
          const art = tileButton.querySelector(".art");
          art.querySelector(".love")?.remove();
          if (flag)
            art.insertAdjacentHTML(
              "beforeend",
              `<span class="love">${icon("Liked")}</span>`,
            );
        }
      }
    } catch {
      feedback.textContent = "Couldn’t update like.";
    } finally {
      like.disabled = false;
    }
  };
  if (["poem", "email", "song"].includes(item.kind)) {
    prose.textContent = item.body || "";
    api("items/" + item.id)
      .then((i) => {
        prose.textContent = i.body || i.note || "";
      })
      .catch(() => {
        feedback.textContent = "Couldn’t load the complete text.";
      });
  }
}
refresh();
