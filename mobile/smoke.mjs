import { phone } from "./phone.mjs";
import assert from "node:assert/strict";
const { context, app } = await phone();
try {
  app.setDefaultTimeout(7000);
  app.on("pageerror", (e) => console.error(e));
  const tap = (name) => app.getByRole("button", { name, exact: true }).tap();
  await app.locator(".tile").first().waitFor();
  await tap("Images");
  await app.locator("input").fill("purple dream");
  await app.locator(".tile").filter({ hasText: "purple" }).first().waitFor();
  await app.locator(".tile").first().tap();
  await app.waitForFunction(
    () => document.querySelector(".hero")?.naturalWidth > 0,
  );
  await tap("Save");
  await app.locator(".pick").first().waitFor();
  await tap("Dismiss");
  await tap("Close");
  await tap("Boards");
  await app.locator(".tile").filter({ hasText: "Window Face" }).first().tap();
  await app.locator(".tile").first().waitFor();
  assert.equal(await app.locator("h1").textContent(), "Window Face");
  await tap("Library");
  await tap("Poems");
  await app.locator(".paper").first().tap();
  await app.locator(".prose:not(:empty)").waitFor();
  await tap("Close");
  await tap("Liked");
  await app.locator(".love").first().waitFor();
  await tap("Library");
  await tap("Audio");
  await app.locator("[data-playable-audio]").first().tap();
  const player = app.locator("audio");
  await player.waitFor();
  await player.evaluate(async (a) => {
    a.muted = true;
    await a.play();
  });
  await app.waitForFunction(
    () => document.querySelector("audio")?.currentTime > 0.1,
  );
  await tap("Close");
  console.log("Live read and audio playback checks passed");
} finally {
  await context.close();
}
