import { chromium } from "playwright";
export async function phone() {
  const context = await chromium.launchPersistentContext(
    process.env.PROFILE || "/tmp/moody-phone-profile",
    {
      executablePath: process.env.CHROME,
      headless: true,
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    },
  );
  const page = context.pages()[0],
    cdp = await context.newCDPSession(page);
  const manifestId = "http://127.0.0.1:5276/";
  await page.goto(manifestId);
  const browser = await context.browser().newBrowserCDPSession();
  try {
    await browser.send("PWA.getOsAppState", { manifestId });
  } catch {
    await cdp.send("PWA.install", { manifestId });
  }
  const launched = context.waitForEvent("page", { timeout: 4000 });
  console.log(await browser.send("PWA.launch", { manifestId }));
  const app = await launched;
  const session = await context.newCDPSession(app);
  await session.send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await session.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await app.waitForLoadState("domcontentloaded");
  console.log(
    "standalone",
    await app.evaluate(() => matchMedia("(display-mode: standalone)").matches),
  );
  return { context, app };
}
