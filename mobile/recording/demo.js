// Imported only by the temporary Simulator recording build.
const names = [
  "Blue hour",
  "Last light",
  "Quiet room",
  "The desk",
  "Doorway",
  "Coral lamp",
];
const ids = names.map((_, i) => String(i));
const images = ids.map((id, n) => ({
  id,
  title: names[n],
  kind: "image",
  flag: 0,
  project: "First Step",
  tags: ["Dream sequence"],
}));
const boards = [];
export async function demo(path, data, method) {
  const [route, query] = path.split("?");
  const params = new URLSearchParams(query);
  if (route === "items") {
    const items = images.filter(
      (i) =>
        (!params.get("flag") || i.flag === 1) &&
        i.title.toLowerCase().includes(params.get("query") || ""),
    );
    return { items, total: items.length };
  }
  if (route.startsWith("items/") && method === "PATCH") {
    const item = images.find((i) => route === "items/" + i.id);
    item.flag = data.flag;
    return item;
  }
  if (route === "boards") {
    if (!data) return boards;
    const board = {
      id: "demo",
      name: data.name,
      path: [],
      items: [],
      total: 0,
    };
    boards.push(board);
    return board;
  }
  if (route === "boards/demo/items") {
    const board = boards[0];
    board.items = images.filter((i) => data.ids.includes(i.id));
    board.cover_id = board.items[0].id;
    board.total = board.items.length;
    return { added: board.total };
  }
  if (route === "boards/demo") return boards[0];
  throw Error("Unexpected recording request");
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const get = (s) => document.querySelector(s);
const caption = document.createElement("div");
caption.style.cssText =
  "position:fixed;z-index:99999;bottom:calc(84px + env(safe-area-inset-bottom));left:5%;width:90%;background:#171717;color:white;font:bold 17px/1.4 -apple-system,sans-serif;border-radius:16px;padding:15px;text-align:center;pointer-events:none;box-shadow:0 2px 8px #0003";
async function say(text, ms = 2700) {
  const host = get("#sheet[open]") || get("#detail[open]") || document.body;
  caption.style.bottom =
    host.id === "sheet" ? "auto" : "calc(84px + env(safe-area-inset-bottom))";
  caption.style.top =
    host.id === "sheet" ? "calc(80px + env(safe-area-inset-top))" : "auto";
  host.append(caption);
  caption.textContent = text;
  await wait(ms);
}
async function tap(s) {
  const button = get(s);
  if (!button) throw Error("Missing " + s);
  const marker = document.createElement("span");
  const r = button.getBoundingClientRect();
  marker.style.cssText =
    "position:fixed;z-index:99999;pointer-events:none;width:37px;height:37px;background:#ff614644;border:3px solid #ff6146;border-radius:50%;box-shadow:0 0 0 1px white";
  marker.style.left = r.left + r.width / 2 - 18 + "px";
  marker.style.top = r.top + r.height / 2 - 18 + "px";
  (button.closest("dialog") || document.body).append(marker);
  await wait(420);
  marker.remove();
  caption.remove();
  button.click();
  await wait(550);
}
async function type(s, text) {
  const el = get(s);
  for (const c of text) {
    el.value += c;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(100);
  }
  await wait(560);
}
async function run() {
  await wait(1200);
  await say("MoodyBoards  ·  Demo library");
  await say("Tap Images, then search for a shot.");
  await tap("#filters button:nth-child(2)");
  await type("header input", "blue");
  await say("Open the shot to see it full size.");
  await tap(".tile");
  if (!get(".hero")?.naturalWidth) throw Error("Artwork missing");
  await say("Tap the heart to add it to Liked.");
  await tap("#like");
  await say("Tap Save to choose or create a board.");
  await tap("#save");
  await say("Type a name for your new board.");
  await type("#sheet input", "Night scenes");
  await say("Tap Create to save your shot.");
  await tap(".pick");
  if (!get("#feedback").textContent.includes("Night scenes"))
    throw Error("Save failed");
  await say("Your shot is in Night scenes.");
  await tap('[aria-label="Close"]');
  await say("Tap Boards to find it again.");
  await tap("nav button:nth-child(2)");
  await say("Open Night scenes to see your shot.");
  await tap(".tile");
  if (get("h1").textContent !== "Night scenes" || !get(".tile"))
    throw Error("Board missing");
  await say("Liked shows favorites from every board.");
  await tap("nav button:nth-child(3)");
  if (!get(".love")) throw Error("Favorite missing");
  await say("Tap a favorite to open it again.");
  await tap(".tile");
  await say("Tap the heart again to remove the like.", 3500);
  document.body.dataset.guide = "finished";
}
run().catch((error) => {
  document.body.dataset.guide = "failed";
  say("Recording stopped. " + error.message);
});
