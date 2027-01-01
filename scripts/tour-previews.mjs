// Makes the pictures shown over the tour's slider, one for each scene, in public/tour/previews.webp.
// Run it again when the service or the tour changes how it looks, with the site running:
//   node scripts/tour-previews.mjs http://localhost:3000
// CHROMIUM can name a browser to use in place of Playwright's own
import { chromium } from "@playwright/test";
import sharp from "sharp";

const [WIDTH, HEIGHT, COLUMNS] = [416, 232, 5]; // Twice the size in Tour.tsx
const site = process.argv[2] ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const page = await browser.newPage({ viewport: { width: 1280, height: 980 }, reducedMotion: "reduce" });
await page.goto(site);
await page.getByRole("button", { name: "Look around yourself" }).click();
const ends = JSON.parse(await page.locator("[data-scenes]").getAttribute("data-scenes"));
const tiles = [];
for (const [i, end] of ends.entries()) {
  await page.getByRole("slider").fill(String(Math.floor((end - 0.7) * 2) / 2));
  await page.waitForTimeout(150);
  const input = await sharp(await page.locator("[data-service]").screenshot()).resize(WIDTH, HEIGHT, { fit: "cover", position: "top" }).toBuffer();
  tiles.push({ input, left: (i % COLUMNS) * WIDTH, top: Math.floor(i / COLUMNS) * HEIGHT });
}
await browser.close();
await sharp({ create: { width: COLUMNS * WIDTH, height: Math.ceil(tiles.length / COLUMNS) * HEIGHT, channels: 3, background: "#fff" } })
  .composite(tiles)
  .webp({ quality: 72 })
  .toFile("public/tour/previews.webp");
