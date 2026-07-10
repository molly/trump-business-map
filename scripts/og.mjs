// Renders the dev-only /og.html page in a headless browser and screenshots it to
// public/og-image.png. Run locally with `npm run og` whenever the map changes
// materially; commit the resulting PNG. Not part of the deploy build.
import { chromium } from "playwright";
import { createServer } from "vite";

const OUT = "public/og-image.png";
const WIDTH = 1200;
const HEIGHT = 630;

const server = await createServer({ server: { host: "127.0.0.1" }, logLevel: "warn" });
await server.listen();

const base = server.resolvedUrls?.local?.[0];
if (!base) {
  await server.close();
  throw new Error("Vite did not report a local URL");
}
const url = new URL("og.html", base).href;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 2 });
  page.on("pageerror", (err) => console.error("[og page error]", err.message));
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.__OG_READY__ === true, { timeout: 30_000 });

  const card = await page.$(".og-root");
  if (!card) throw new Error(".og-root not found on the page");
  await card.screenshot({ path: OUT });
  console.log(`Wrote ${OUT} (${WIDTH}×${HEIGHT} @2x)`);
} finally {
  await browser.close();
  await server.close();
}
