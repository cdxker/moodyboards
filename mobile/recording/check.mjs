import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "moody-demo-"));
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const root = join(dir, "public");
  execFileSync("python3", ["recording/prepare.py", root]);
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const calls = [];
  await page.route("**/*", (route) => {
    const target = new URL(route.request().url());
    if (
      target.origin !== "https://demo.invalid" ||
      target.pathname.startsWith("/api/")
    ) {
      calls.push(target.href);
      return route.abort();
    }
    return route.fulfill({ path: join(root, target.pathname) });
  });
  page.on("pageerror", (e) => console.error(e));
  await page.goto("https://demo.invalid/index.html");
  await page.waitForSelector("body[data-guide]", { timeout: 65000 });
  assert.equal(
    await page.locator("body").getAttribute("data-guide"),
    "finished",
    await page.locator("body").innerText(),
  );
  assert.deepEqual(calls, []);
  console.log("Recording flow passed with no external calls");
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
