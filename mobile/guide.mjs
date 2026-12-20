import { phone } from "./phone.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
const { context, app } = await phone();
const video = spawn(
  "ffmpeg",
  [
    "-loglevel",
    "error",
    "-y",
    "-f",
    "image2pipe",
    "-framerate",
    "12",
    "-i",
    "-",
    "-c:v",
    "libx264",
    "-preset",
    "fast",
    "-crf",
    "16",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "/tmp/MoodyBoards.mp4",
  ],
  { stdio: ["pipe", "inherit", "inherit"] },
);
const finished = once(video, "exit");
try {
  app.setDefaultTimeout(6000);
  const source = await (
    await fetch(
      "http://127.0.0.1:5276/api/items?kind=image&query=purple%20dream&limit=8",
    )
  ).json();
  const names = [
    "Blue hour",
    "Last light",
    "Quiet room",
    "The desk",
    "Doorway",
    "Coral lamp",
    "One more hour",
    "Hallway",
  ];
  const items = source.items.map((x, i) => ({
    ...x,
    flag: 0,
    title: names[i],
    tags: ["First Step", "Dream sequence"],
    project: "First Step",
  }));
  const boards = [];
  await app.route("**/api/**", async (r) => {
    const req = r.request(),
      url = new URL(req.url()),
      p = url.pathname,
      body = req.postDataJSON();
    const send = (json) => r.fulfill({ json });
    if (p === "/api/items") {
      const rows = items.filter(
        (i) =>
          (!url.searchParams.get("flag") || i.flag === 1) &&
          i.title.toLowerCase().includes(url.searchParams.get("query")),
      );
      return send({ items: rows, total: rows.length });
    }
    if (p.startsWith("/api/items/") && req.method() === "PATCH") {
      const item = items.find((i) => p.endsWith("/" + i.id));
      item.flag = body.flag;
      return send(item);
    }
    if (p === "/api/boards") {
      if (!body) return send(boards);
      const b = { id: "test", name: body.name, path: [], total: 0, items: [] };
      boards.push(b);
      return send(b);
    }
    if (p === "/api/boards/test/items") {
      const b = boards[0];
      b.items = items.filter((i) => body.ids.includes(i.id));
      b.total = b.items.length;
      b.cover_id = b.items[0].id;
      return send({ added: b.total });
    }
    if (p === "/api/boards/test") return send(boards[0]);
    return r.abort();
  });
  await app.reload();
  await app.locator(".tile").first().waitFor();
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 720, height: 540 });
  await panel.setContent(`<style>
 body{margin:0;background:#121214;color:white;font:14px Arial}
 img{position:absolute;top:17px;left:447px;width:234px;border-radius:17px;box-shadow:0 0 0 5px #303034}
 aside{position:absolute;left:40px;top:40px;font-weight:bold;font-size:19px;letter-spacing:-.6px}
 main{position:absolute;left:40px;top:162px;width:360px}
 label,footer{font:11px monospace;color:#bdbdc6;letter-spacing:1px}
 h1{font-size:39px;letter-spacing:-1.9px;margin:16px 0;line-height:1.06}
 p{font-size:20px;color:#cecdd2;line-height:1.45;margin:0;width:335px}
 footer{position:absolute;left:40px;bottom:37px;letter-spacing:0}
 i{position:absolute;border:2px solid #ff563a;background:#ff563a44;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 0 1px white}
 </style><aside>MoodyBoards</aside><main><label></label><h1></h1><p></p></main><footer>Mobile browser emulation · Demo library</footer><img><i></i>`);
  let step;
  function caption(n, h, p) {
    step = [n, h, p];
  }
  async function hold(sec, point) {
    await app.waitForTimeout(160);
    const screen = await app.screenshot({ type: "png" });
    await panel.evaluate(
      async ([src, [n, h, p], pt]) => {
        const img = document.querySelector("img");
        img.src = src;
        await img.decode();
        document.querySelector("label").textContent = "0" + n + "  /  06";
        document.querySelector("h1").textContent = h;
        document.querySelector("p").textContent = p;
        const ring = document.querySelector("i");
        ring.style.display = pt ? "block" : "none";
        if (pt) {
          ring.style.left = 447 + pt.x * 0.6 + "px";
          ring.style.top = 17 + pt.y * 0.6 + "px";
          ring.style.width = ring.style.height = "21px";
        }
      },
      ["data:image/png;base64," + screen.toString("base64"), step, point],
    );
    const frame = await panel.screenshot();
    for (let i = 0; i < Math.round(sec * 12); i++)
      if (!video.stdin.write(frame)) await once(video.stdin, "drain");
  }
  const button = (name) => app.getByRole("button", { name, exact: true });
  async function tap(locator) {
    const b = await locator.boundingBox();
    await hold(0.42, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
    await locator.tap();
  }
  caption(
    1,
    "Find a reference",
    "Tap Images to narrow the library. Use search to find a specific shot.",
  );
  await hold(3);
  await tap(button("Images"));
  await hold(1);
  const field = app.locator("header input");
  await tap(field);
  await field.fill("blue");
  await field.blur();
  await app.locator(".tile").nth(1).waitFor({ state: "detached" });
  await hold(2);
  caption(
    2,
    "Keep a favorite",
    "Open the image and tap the heart. You can find it again under Liked.",
  );
  await tap(app.locator(".tile").first());
  await app.waitForFunction(
    () => document.querySelector(".hero")?.naturalWidth > 0,
  );
  await hold(2.5);
  await tap(button("Like"));
  await button("Unlike").waitFor();
  await hold(2);
  caption(
    3,
    "Start a board",
    "Tap Save. Pick an existing board or type a new name to create one.",
  );
  await hold(1.5);
  await tap(button("Save"));
  await hold(1);
  const name = app.locator("#sheet input");
  await tap(name);
  await name.fill("Night scenes");
  await name.blur();
  await hold(2.5);
  caption(
    4,
    "Save the shot",
    "Tap Create to save the image to Night scenes. Look for the confirmation above the image.",
  );
  await tap(app.locator(".pick"));
  await app.getByText("Saved to Night scenes").waitFor();
  await hold(4.5);
  assert.equal(boards[0].items[0].id, items[0].id);
  caption(
    5,
    "Reopen the board",
    "Close the image. Tap Boards, then Night scenes to see the saved shot.",
  );
  await tap(button("Close"));
  await hold(1);
  await tap(button("Boards"));
  await hold(2);
  await tap(app.locator(".tile").first());
  await hold(2.5);
  caption(
    6,
    "Return to a favorite",
    "Liked collects your hearts across boards. Tap a heart again to remove the like.",
  );
  await tap(button("Liked"));
  await hold(2.5);
  await tap(app.locator(".tile").first());
  await button("Unlike").waitFor();
  await hold(3.5);
  console.log("Demo checks passed");
} finally {
  video.stdin.end();
  await context.close();
  assert.equal((await finished)[0], 0);
}
