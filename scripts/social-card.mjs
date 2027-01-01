// Makes the picture shown with a shared link, in src/app/opengraph-image.png. Run it again when the
// logo, the opening line or the look of a chat changes, with the site running:
//   node scripts/social-card.mjs http://localhost:3000
// CHROMIUM can name a browser to use in place of Playwright's own
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const LOGO = "public/public-ai-uk-logo.svg";
const site = process.argv[2] ?? "http://localhost:3000";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });

// A real chat, as a phone shows it
const phone = await browser.newPage({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
await phone.goto(site);
await phone.getByRole("button", { name: "Look around yourself" }).click();
await phone.evaluate(() => { window.location.hash = "#/chat/mum"; });
await phone.getByRole("button", { name: "Send all four" }).click();
await phone.getByRole("log").getByText("Shall I ask her?").waitFor();
await phone.getByRole("button", { name: "Yes, ask Ruth" }).and(phone.locator(":enabled")).waitFor();
const chat = (await phone.locator("[data-service]").screenshot()).toString("base64");
const logo = (await readFile(LOGO)).toString("base64");

// On one of the site's own pages, for its typefaces
const card = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await card.goto(`${site}/about`);
await card.evaluate(async ({ chat, logo }) => {
  document.body.innerHTML = `
    <div style="position:fixed;inset:0;overflow:hidden;background:#e7e5e4;color:#1c1917">
      <img alt="" src="data:image/svg+xml;base64,${logo}" style="position:absolute;left:72px;top:64px;height:72px">
      <h1 class="font-serif" style="position:absolute;left:72px;top:190px;width:640px;font-size:76px;line-height:1.1;font-weight:600">What if the UK had its own public AI?</h1>
      <p style="position:absolute;left:72px;bottom:64px;font-size:30px;line-height:1.2"><strong>A demo.</strong> Not a government service.</p>
      <img alt="" src="data:image/png;base64,${chat}" style="position:absolute;left:764px;top:56px;width:364px;border:12px solid #1c1917;border-radius:52px;box-shadow:0 24px 60px rgb(28 25 23 / .25)">
    </div>`;
  await Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]);
}, { chat, logo });
await card.screenshot({ path: "src/app/opengraph-image.png" });
await browser.close();
