import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";
import { isDemoMode } from "../src/lib/demo-mode";
import { modes } from "../src/lib/modes";
import { conversationLink } from "../src/lib/share-link";
import { ASIDES } from "../src/lib/people-data";
import { STORIES } from "../src/lib/story-data";
import { CHAPTERS, LENGTH, OPENING, OPENING_HOLD, SCENES, STARTS } from "../src/components/service/tour-data";
import { PUBLIC_PROJECTS } from "../src/lib/service-data";
import { TOWN } from "../src/lib/town-data";
import { samples } from "../src/lib/samples";
import { CONNECTIONS } from "../src/lib/connection-data";
import { urgentHelp } from "../src/lib/urgent";

// The same build as the other tests use, started as the live site is: with a key, but CHAT_LIVE unset.
let site: ChildProcess;
let origin: string;

test.beforeAll(async () => {
  const port = await new Promise<number>((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const env: NodeJS.ProcessEnv = { ...process.env, ANTHROPIC_API_KEY: "not-a-real-key" };
  delete env.CHAT_LIVE;
  site = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
    env,
    stdio: "ignore",
  });
  origin = `http://localhost:${port}`;
  await expect
    .poll(() => fetch(origin).then((r) => r.status, () => 0), { timeout: 20_000 })
    .toBe(200);
});

test.afterAll(() => {
  site?.kill();
});

test("only CHAT_LIVE=on turns the demo off", () => {
  const before = process.env.CHAT_LIVE;
  try {
    for (const value of ["on", " ON "]) {
      process.env.CHAT_LIVE = value;
      expect(isDemoMode(), value).toBe(false);
    }
    for (const value of ["", "off", "true", "1"]) {
      process.env.CHAT_LIVE = value;
      expect(isDemoMode(), value).toBe(true);
    }
    delete process.env.CHAT_LIVE;
    expect(isDemoMode()).toBe(true);
  } finally {
    process.env.CHAT_LIVE = before;
  }
});

test("the stories name no real source, and each says why it is public", () => {
  for (const { id, beats, why } of STORIES) {
    expect(beats.length, id).toBe(3);
    expect(beats.map((b) => Boolean(b.next)), id).toEqual([true, true, false]);
    expect(why.length, id).toBeGreaterThan(20);
    expect(JSON.stringify(beats), id).not.toMatch(/\bdemo\b|\bsample\b|BBC|GOV\.UK|NHS|https?:|\]\(|\bAct \d{4}|£/i);
  }
});

test("what people asked besides keeps to the same rules", () => {
  const all = Object.values(ASIDES).flat();
  expect(new Set([...all, ...STORIES].map(({ id }) => id)).size).toBe(all.length + STORIES.length);
  for (const { id, beats, why } of all) {
    expect(beats.at(-1)!.next, id).toBeUndefined();
    expect(beats.slice(0, -1).every((b) => b.next), id).toBe(true);
    // What is in Polish is there in English too
    for (const b of beats) if (b.lang) expect([Boolean(b.english?.answer), Boolean(b.english?.next), Boolean(b.english?.says)], id).toEqual([true, Boolean(b.next), Boolean(b.says)]);
    expect(why.length, id).toBeGreaterThan(20);
    expect(JSON.stringify(beats), id).not.toMatch(/\bdemo\b|\bsample\b|BBC|GOV\.UK|NHS|https?:|\]\(|\bAct \d{4}|£/i);
  }
});

test("each person has a picture, people of their own, and chats that run to their end", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page);
  const chat = page.getByRole("log", { name: "Conversation" });
  for (const [role, someone] of [["resident", "Jean"], ["neighbour", "Antek"], ["admin", "Dad"]] as const) {
    await see(page, role);
    await go(page, "profile");
    await expect(content(page).getByRole("heading", { name: "People you trust" })).toBeVisible();
    await expect(content(page).getByText(someone, { exact: true })).toBeVisible();
    await expect.poll(() => content(page).locator("img").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    for (const { id, beats, why } of ASIDES[role]) {
      await go(page, `chat/${id}`);
      await expect(bar(page), id).toContainText(why);
      for (const { next } of beats) if (next) await service(page).getByRole("button", { name: next, exact: true }).click();
      await expect(chat.getByRole("button", { name: "Copy" }), id).toHaveCount(beats.length);
      await expect(chat).not.toContainText("**");
    }
  }
});

test("the resident's stories are chats, and each runs to its end", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page);
  const chat = page.getByRole("log", { name: "Conversation" });
  for (const { id, title, beats, why } of STORIES.filter((s) => s.id !== "letter")) {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: title }).click();
    await expect(bar(page), id).toContainText(why);
    for (const { next } of beats) if (next) await service(page).getByRole("button", { name: next, exact: true }).click();
    await expect(chat).toContainText(beats[2].when);
    await expect(chat.getByRole("button", { name: "Copy" })).toHaveCount(3);
    await expect(chat).not.toContainText("**");
  }
  await page.getByRole("link", { name: /Mill Lane corner/ }).click();
  await expect(page.getByRole("heading", { name: "Mill Lane corner" })).toBeVisible();
  await expect(bar(page)).toContainText("Here the AI works for everyone at once.");
});

const slider = (page: Page) => page.getByRole("slider", { name: "Where the tour has got to" });

/** The first move of the slider. One made before the page is ready to hear it leaves the opening where it is */
const start = (page: Page, seconds: number) =>
  expect(async () => {
    await slider(page).fill(String(seconds));
    // Until someone chooses, the window only plays
    await expect(page.locator("[data-service] > [inert]")).toHaveCount(0, { timeout: 500 });
  }).toPass();

test("each scene of the tour shows what it says, and has what it presses", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(origin);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page, 1);
  // Backwards as well, as nothing may depend on the scene before
  for (const i of [...SCENES.keys(), ...[...SCENES.keys()].reverse()]) {
    const { says, click, shows, seconds } = SCENES[i];
    await slider(page).fill(String(Math.min(Math.floor(LENGTH), Math.floor((STARTS[i] + seconds - 0.1) * 2) / 2)));
    await expect(bar(page), `scene ${i}`).toContainText(says);
    await expect(service(page), `scene ${i}`).not.toContainText(/\bdemo\b/i);
    for (const name of [click, shows]) {
      if (!name) continue;
      const pressed = service(page).locator("button, a, label").filter({ hasText: name.replace(/^Approve and publish: .*|^Go back to release .*/, (x) => (x[0] === "A" ? "Approve and publish" : "Go back to this")) });
      await expect(name === "Send" ? service(page).getByRole("button", { name }) : pressed.first(), `scene ${i}: ${name}`).toBeInViewport();
    }
    await expect(page.locator("[data-pointer]")).toHaveCSS("opacity", click ? "1" : "0");
  }
  expect(errors).toEqual([]);
});

test("the tour plays, pauses, and hands over where it stands", async ({ page }) => {
  await page.goto(origin);
  await page.getByRole("button", { name: "Watch the demo" }).click();
  await expect(bar(page)).toContainText("This is Helen.");
  await expect.poll(async () => Number(await slider(page).inputValue())).toBeGreaterThan(0.5);
  await page.getByRole("button", { name: "Pause" }).click();
  const at = await slider(page).inputValue();
  await page.waitForTimeout(400);
  expect(await slider(page).inputValue()).toBe(at);

  // Playing leads on by itself from one scene to the next
  await slider(page).fill(String(Math.floor(STARTS[7]) - 1));
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(bar(page)).toContainText("By morning, all four have answered.");

  // Using the window stops it there, and the person carries on from the same place
  await service(page).getByRole("button", { name: "Yes, ask Ruth" }).click();
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect(bar(page)).toContainText("a person decides what goes");
  await expect(page.getByRole("log")).toContainText("There's nothing left for you to chase tonight.");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(bar(page)).toContainText("By morning, all four have answered.");
  await expect(page.getByRole("log")).not.toContainText("There's nothing left for you to chase tonight.");
  await service(page).getByRole("link", { name: "Services" }).click();
  await expect(content(page).getByRole("heading", { name: "Services", exact: true })).toBeVisible();
  await expect(bar(page)).toContainText("People choose the ones they use.");
});

test("the tour leaves its words in the box, and ends by handing over", async ({ page }) => {
  await page.goto(origin);
  await start(page, Math.floor(STARTS[5] + 5));
  const box = page.getByRole("textbox", { name: "Ask a question" });
  await expect(box).toHaveValue(/^The hospital's sending Mum home/);
  await box.press("End");
  await box.pressSequentially(" x");
  await expect(box).toHaveValue(/^The hospital's sending Mum home.* x$/);
  await slider(page).fill(String(Math.floor(LENGTH) - 1));
  await expect(bar(page)).toContainText("Now it's your turn.");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(bar(page)).toContainText("Why it works like this", { ignoreCase: true });
  await expect(service(page).getByRole("link", { name: /Mill Lane flats/ }).first()).toBeVisible();
});

test("the proposal's links play their own part of the tour", async ({ page }) => {
  await page.goto(origin);
  const links = page.locator("main a[href^='#watch-']");
  const chapters = await links.evaluateAll((all) => all.map((a) => a.getAttribute("href")!.slice(7)));
  expect(chapters.length).toBeGreaterThanOrEqual(4);
  for (const chapter of chapters) expect(Object.keys(CHAPTERS)).toContain(chapter);
  await page.locator("main a[href='#watch-true']").click();
  await expect(bar(page)).toContainText("On Sunday evening");
  await expect(service(page)).toBeInViewport();
});

test("the samples cover each mode and name no real source", () => {
  expect(new Set(samples.map((s) => s.id)).size).toBe(samples.length);
  for (const mode of Object.keys(modes)) {
    expect(samples.filter((s) => s.mode === mode).length, mode).toBeGreaterThanOrEqual(3);
  }
  for (const { id, turns } of samples) {
    expect(turns.length, id).toBeGreaterThanOrEqual(2);
    const text = JSON.stringify(turns);
    expect(text, id).not.toMatch(/\bdemo\b|\bsample\b|BBC|GOV\.UK|legislation|https?:|\]\(|\bAct \d{4}|£/i);
    for (const { by } of turns.flatMap((t) => t.sources)) {
      expect(by, id).toMatch(/Samplebury/);
    }
  }
});

test("the chat route answers nobody, even with a key", async ({ request }) => {
  const response = await request.post(`${origin}/api/chat`, {
    data: { mode: "bbc", messages: [{ role: "user", content: "Hello" }] },
  });
  expect(response.status()).toBe(503);
  expect(await response.json()).toEqual({ error: "This site is a demo. No AI model is connected." });
});

const service = (page: Page) => page.locator("[data-service]");
const content = (page: Page) => page.getByRole("region", { name: "Content" });
const bar = (page: Page) => page.getByRole("complementary", { name: "About this demo" });

async function signIn(page: Page, path = "/") {
  await page.goto(origin + path);
  await page.getByRole("button", { name: "Look around yourself" }).click();
  await expect(page.locator("a[aria-label='Helen Marsh, your profile']")).toBeAttached();
}

const see = (page: Page, role: "resident" | "neighbour" | "admin") => page.getByRole("combobox", { name: "See it as" }).selectOption(role);

test("the tour plays without sound behind the opening, which waits for a choice", async ({ page }) => {
  const sounds: string[] = [];
  page.on("request", (r) => r.url().endsWith(".mp3") && sounds.push(r.url()));
  await page.goto(origin);
  // First the splash screen stands there alone, with nothing said about Helen
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await expect(service(page).getByRole("button", { name: "Join", includeHidden: true })).toBeVisible();
  await page.waitForTimeout((OPENING_HOLD - 2.5) * 1000);
  expect(Number(await slider(page).inputValue())).toBeCloseTo(OPENING, 0);
  await expect(page.locator("[data-card]")).toHaveCSS("opacity", "0");
  await expect(page.locator("[data-pointer]")).toHaveCSS("opacity", "0");
  await expect(page.getByText("This is Helen. She works")).toBeHidden();
  await expect.poll(async () => Number(await slider(page).inputValue()), { timeout: 10_000 }).toBeGreaterThan(OPENING + 2);
  await expect(bar(page)).toContainText("Today, she's joining");
  const watch = page.getByRole("button", { name: "Watch the demo" });
  await expect(watch).toBeVisible();
  await expect(page.getByRole("button", { name: "Sound" })).toHaveAttribute("aria-pressed", "false");
  expect(sounds).toEqual([]);
  // Pausing it isn't a choice. Asking for sound is
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(watch).toBeVisible();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator("[data-service] > [inert]")).toHaveCount(0);
  await expect.poll(() => sounds.length).toBeGreaterThan(0);
});

test("moved back to Helen's card before choosing, the opening says who Helen is", async ({ page }) => {
  await page.goto(origin);
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("This is Helen. She works")).toBeHidden();
  await slider(page).fill("3");
  await expect(page.locator("[data-card]")).toHaveCSS("opacity", "1");
  await expect(page.getByText("This is Helen. She works")).toBeVisible();
});

test("on a large screen the opening stays above the window, with the controls in sight", async ({ page }) => {
  const headline = page.getByRole("heading", { name: "What if the UK had its own public AI?" });
  const look = page.getByRole("button", { name: "Look around yourself" });
  for (const [width, height] of [[1366, 650], [1280, 720], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.goto(origin);
    await page.getByRole("button", { name: "Watch the demo" }).click();
    await expect(slider(page)).toBeInViewport({ ratio: 1 });
    await page.waitForTimeout(700);
    await expect(headline).toBeInViewport({ ratio: 0.9 });
  }
  await look.click();
  await expect(bar(page)).toContainText("Meet Helen");
  await expect(headline).toBeInViewport({ ratio: 1 });
  // Pressed again, it doesn't undo what someone has done since
  await page.getByRole("link", { name: "Map", exact: true }).click();
  await look.click();
  await expect(content(page).getByText("Home", { exact: true })).toBeVisible();
});

test("the sound button starts the sound when the browser refused it at first", async ({ page }) => {
  // As a browser does for a link from elsewhere, until something is pressed
  await page.addInitScript(() => {
    const start = HTMLMediaElement.prototype.play;
    let isPressed = false;
    window.addEventListener("pointerdown", () => { isPressed = true; }, true);
    HTMLMediaElement.prototype.play = function () {
      return isPressed ? start.call(this) : Promise.reject(new DOMException("No press yet", "NotAllowedError"));
    };
  });
  await page.goto(`${origin}/#watch-true`);
  const sound = page.getByRole("button", { name: "Sound" });
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  const heard = () => page.locator("audio").evaluate((a: HTMLAudioElement) => !a.paused && !a.muted);
  expect(await heard()).toBe(false);
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await expect.poll(heard).toBe(true);
  await sound.click();
  await expect.poll(heard).toBe(false);
});

test("on a phone, leaving the demo stops its sound", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  const isHeard = () => page.locator("audio").evaluate((a: HTMLAudioElement) => !a.paused && !a.muted);
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto(origin);
    await page.getByRole("button", { name: "Watch the demo" }).click();
    await expect.poll(isHeard).toBe(true);
    await page.getByRole("button", { name: "Close the demo" }).click();
    await page.waitForTimeout(500);
    expect(await isHeard()).toBe(false);
  }
  // Another app, or the lock screen
  await page.getByRole("button", { name: "Watch the demo" }).click();
  await expect.poll(isHeard).toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(isHeard).toBe(false);
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
});

test("the tour starts with who Helen is, then types in the phone number", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(origin);
  const fact = (name: string) => service(page).locator("li").filter({ hasText: name });
  await start(page, 2);
  await expect(service(page).getByRole("heading", { name: "This is Helen" })).toBeVisible();
  await expect(fact("At work until six")).toHaveCSS("opacity", "1");
  await expect(fact("Mum lives on her own")).toHaveCSS("opacity", "0");
  await start(page, 6);
  await expect(fact("Mum lives on her own")).toHaveCSS("opacity", "1");
  // The service itself knows nobody yet. The card has gone before anything is pressed
  await start(page, 6.5);
  await expect(page.locator("[data-card]")).toHaveCSS("opacity", "0");
  await expect(service(page).getByRole("heading", { name: "Public AI UK", exact: true })).toBeVisible();
  await expect(service(page).getByRole("button", { name: "Log in" })).toBeVisible();
  await start(page, Math.ceil(STARTS[1]));
  const number = page.getByLabel("UK mobile number");
  await expect(number).not.toHaveValue("7700 900123");
  await start(page, Math.ceil(STARTS[1]) + 3);
  await expect(number).toHaveValue("7700 900123");
  // Someone can press it themselves
  await start(page, 2);
  await service(page).getByRole("button", { name: "Join" }).click();
  await expect(service(page).getByRole("heading", { name: "Sign in with your phone" })).toBeVisible();
  await expect(number).toHaveValue("7700 900123");
});

test("nothing moves by itself for someone who asks for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(origin);
  await expect(page.getByRole("button", { name: "Watch the demo" })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await slider(page).inputValue()).toBe(String(Math.round(OPENING * 2) / 2));
});

test("choosing a person goes to their part of the tour, or to their own account", async ({ page }) => {
  const start = (scene: number) => Math.floor(STARTS[scene] * 2) / 2;
  const letter = SCENES.findIndex((s) => s.chapter === "letter");
  await page.goto(origin);
  const who = page.getByRole("combobox", { name: "See it as" });
  await expect(who.getByRole("option")).toHaveText(["Helen, a resident", "Halina, a mum", "Priya, who runs it"]);
  // It plays once the page is ready to hear a choice
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  await see(page, "neighbour");
  await expect(bar(page)).toContainText(CHAPTERS.letter);
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  expect(Number(await slider(page).inputValue())).toBeGreaterThanOrEqual(start(letter));

  // Paused, it goes there and stays paused
  await page.getByRole("button", { name: "Pause" }).click();
  await see(page, "admin");
  await expect(bar(page)).toContainText(CHAPTERS.admin);
  await expect(who).toHaveValue("admin");
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();

  // After the tour, it opens the service as them, with an introduction
  await signIn(page);
  await see(page, "neighbour");
  await expect(bar(page)).toContainText("Meet Halina");
  await expect(page.locator("a[aria-label='Halina Wójcik, your profile']")).toBeAttached();
  await page.getByRole("button", { name: "Tak, proszę odpisać" }).click();
  await expect(bar(page)).not.toContainText("Meet Halina");
  await see(page, "resident");
  await expect(bar(page)).toContainText("Meet Helen");
});

test("pointing at the slider shows which chapter is there", async ({ page }) => {
  await page.goto(origin);
  await slider(page).scrollIntoViewIfNeeded();
  const box = (await slider(page).boundingBox())!;
  const middle = (STARTS[SCENES.findIndex((s) => s.chapter === "corner")] + 5) / LENGTH;
  await page.mouse.move(box.x + 8 + (box.width - 16) * middle, box.y + box.height / 2);
  const peek = page.locator("[data-peek]");
  await expect(peek).toContainText(CHAPTERS.corner);
  await expect(page.getByRole("button", { name: "Watch the demo" })).toBeVisible();
  await page.mouse.move(box.x, box.y - 200);
  await expect(peek).toHaveCount(0);
  const picture = await page.request.get(`${origin}/tour/previews.webp`);
  expect(picture.headers()["content-type"]).toBe("image/webp");
});

test("the map shows what is going on, and each place leads on", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Map", exact: true }).click();
  const main = content(page);
  await expect(bar(page)).toContainText("Most local questions start with where");
  await expect(main.getByText("Home", { exact: true })).toBeVisible();
  for (const { name, text } of TOWN.filter((p) => p.project !== "school-corner")) {
    await main.getByRole("button", { name }).click();
    await expect(main.getByRole("status")).toContainText(text);
  }
  await main.getByRole("button", { name: "Riverside Park" }).click();
  await main.getByRole("link", { name: "Have your say" }).click();

  // The numbers on the map are the answers under it
  await page.locator("figure, fieldset").getByText("2", { exact: true }).first().click();
  await expect(page.getByRole("radio", { name: "Along the river path" })).toBeChecked();
  await expect(page.getByText("82 people")).toBeVisible();

  // What an administrator stops or switches off leaves the map
  await see(page, "admin");
  await go(page, "admin/services");
  await page.getByRole("switch", { name: /Riverside Surgery/ }).uncheck({ force: true });
  await go(page, "map");
  await expect(main.getByRole("button", { name: "Library" })).toBeVisible();
  await expect(main.getByRole("button", { name: "Riverside Surgery" })).toHaveCount(0);
});

const ground = (page: Page) => page.locator("[data-ground]");
/** Presses the map this far across and down it */
const pressMap = async (page: Page, x: number, y: number) => {
  const box = (await ground(page).boundingBox())!;
  await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
};

test("pressing open ground on the map asks about that spot", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page);
  await go(page, "map");
  const main = content(page);
  const status = main.getByRole("status");
  const cursor = (on: ReturnType<typeof ground>) => on.evaluate((e) => getComputedStyle(e).cursor);
  expect(await cursor(ground(page))).toContain("url(");
  expect(await cursor(main.getByRole("button", { name: "Library" }))).toBe("pointer");

  // A request is on the map for everyone, and the person can take it back
  await pressMap(page, 0.45, 0.63);
  await expect(main.getByRole("textbox", { name: "Comment near Mill Lane" })).toBeVisible();
  await main.getByPlaceholder("Comment on this spot").fill("A bench here, for waiting parents");
  await main.getByRole("button", { name: "Add comment" }).click();
  await expect(status).toContainText("Your comment near Mill Lane");
  await see(page, "neighbour");
  await go(page, "map");
  await main.getByRole("button", { name: "Comment near Mill Lane" }).last().click();
  await expect(status).toContainText("A bench here, for waiting parents");
  await expect(main.getByRole("button", { name: "Take it back" })).toHaveCount(0);
  await see(page, "resident");
  await go(page, "map");
  await main.getByRole("button", { name: "Comment near Mill Lane" }).last().click();
  await main.getByRole("button", { name: "Take it back" }).click();
  await expect(main.getByRole("button", { name: "Comment near Mill Lane" })).toHaveCount(1);

  // Someone else's can be backed
  await main.getByRole("button", { name: "Comment near the duck pond" }).click();
  await expect(status).toContainText("41 people want this.");
  await main.getByRole("button", { name: "Me too" }).click();
  await expect(status).toContainText("You and 41 others want this.");

  // From the keyboard
  await main.getByRole("button", { name: "Comment on a spot" }).click();
  await main.getByRole("button", { name: /arrow keys move it/ }).focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowDown");
  await expect(main.getByRole("textbox", { name: "Comment near Gravy Lane" })).toBeVisible();

  // A question is asked in a chat, and danger never goes on the map
  await main.getByPlaceholder("Comment on this spot").fill("Who lives in the pub?");
  await main.getByRole("button", { name: "Add comment" }).click();
  await expect(page.getByRole("log", { name: "Conversation" })).toContainText("Near Gravy Lane: Who lives in the pub?");
  await go(page, "map");
  await pressMap(page, 0.45, 0.63);
  await main.getByPlaceholder("Comment on this spot").fill("I want to kill myself");
  await main.getByRole("button", { name: "Add comment" }).click();
  await expect(page.getByRole("log", { name: "Conversation" })).toContainText("116 123");
  await go(page, "map");
  await expect(main.getByRole("button", { name: "Comment near Mill Lane" })).toHaveCount(1);
});

test("the box on the map keeps the focus, and the map follows the marker", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page);
  await go(page, "map");
  const main = content(page);
  const box = main.getByPlaceholder("Comment on this spot");
  await pressMap(page, 0.45, 0.63);
  await expect(box).toBeFocused();
  await pressMap(page, 0.3, 0.75);
  await expect(box).toBeFocused();
  // What was cancelled does not come back at the next spot
  await box.fill("Never mind");
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await pressMap(page, 0.45, 0.63);
  await expect(box).toHaveValue("");

  await main.getByRole("button", { name: "Zoom in" }).click();
  await main.getByRole("button", { name: "Zoom in" }).click();
  const marker = main.getByRole("button", { name: /arrow keys move it/ });
  await marker.focus();
  for (let i = 0; i < 25; i++) await page.keyboard.press("ArrowRight");
  await expect(marker).toBeFocused();
  await expect(marker).toBeInViewport();
});

test("the map moves and zooms, and dragging it asks nothing", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page);
  await go(page, "map");
  const main = content(page);
  const view = () => page.getByRole("img", { name: "Map of Samplebury" }).getAttribute("viewBox");
  const whole = await view();
  await expect(main.getByRole("button", { name: "Zoom out" })).toBeDisabled();
  await main.getByRole("button", { name: "Zoom in" }).click();
  const closer = await view();
  expect(closer).not.toBe(whole);
  const box = (await ground(page).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.66);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.6, { steps: 4 });
  await page.mouse.up();
  expect(await view()).not.toBe(closer);
  await expect(main.getByPlaceholder("Comment on this spot")).toHaveCount(0);
  await main.getByRole("button", { name: "Zoom out" }).click();
  expect(await view()).toBe(whole);
  // The buttons hide no place on a phone
  await page.setViewportSize({ width: 390, height: 664 });
  for (const { name } of TOWN.filter((p) => p.project !== "school-corner")) await main.getByRole("button", { name, exact: true }).click();
});

test("the maps in chats, on projects and at home do what the big one does", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page);
  const main = content(page);
  const sheet = () => ground(page).evaluate((el) => el.querySelector("svg")!.getAttribute("viewBox"));
  const check = async (name: string) => {
    await ground(page).scrollIntoViewIfNeeded();
    await expect(main.getByRole("button", { name: "Zoom out" }), name).toBeVisible();
    const before = await sheet();
    await main.getByRole("button", { name: "Zoom in" }).click();
    expect(await sheet(), name).not.toBe(before);
    await main.getByRole("button", { name: "Comment on a spot" }).click();
    await main.getByPlaceholder("Comment on this spot").fill(`A bin here, ${name}`);
    await main.getByRole("button", { name: "Add comment" }).click();
    await expect(main.getByText(`A bin here, ${name}`), name).toBeVisible();
  };
  await check("home");

  // A number on this one is an answer
  await go(page, "public/riverside-park");
  await ground(page).getByText("2", { exact: true }).click();
  await expect(main.getByPlaceholder("Comment on this spot")).toHaveCount(0);
  await expect(main.getByRole("radio").nth(1)).toBeChecked();
  await check("park");

  // The corner by the school, whose own pin would cover the reports
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "The corner by the school" }).click();
  await expect(main.getByText("Each dot is a report, with no name on it.")).toBeVisible();
  await expect(ground(page).getByRole("button", { name: "Mill Lane corner" })).toHaveCount(0);
  await check("corner");
});

test("the tour's pointer is plain to see as it presses, and then fades where it is", async ({ page }) => {
  await page.goto(origin);
  await page.getByRole("button", { name: "Watch the demo" }).click();
  // From one scene that ends with a press into another
  const scene = SCENES.findIndex((s) => s.click === "Sign in");
  await slider(page).fill(String(Math.floor(STARTS[scene + 1]) - 1));
  const seen = await page.locator("[data-pointer]").evaluate(async (pointer) => {
    const all: { x: number; y: number; opacity: number; isPressed: boolean }[] = [];
    const from = performance.now();
    while (performance.now() - from < 3000) {
      await new Promise(requestAnimationFrame);
      const { e: x, f: y } = new DOMMatrix(getComputedStyle(pointer).transform);
      all.push({ x, y, opacity: Number(getComputedStyle(pointer).opacity), isPressed: pointer.hasAttribute("data-pressed") });
    }
    return all;
  });
  const pressed = seen.findLastIndex((s) => s.isPressed);
  expect(pressed).toBeGreaterThan(0);
  expect(Math.min(...seen.filter((s) => s.isPressed).map((s) => s.opacity))).toBeGreaterThan(0.95);
  const after = seen.slice(pressed).filter((s) => s.opacity > 0);
  expect(Math.max(...after.map((s) => Math.hypot(s.x - after[0].x, s.y - after[0].y)))).toBeLessThan(5);
  expect(seen[seen.length - 1].opacity).toBe(0);
});

test("an answer in the tour is followed as it is written, without a jump", async ({ page }) => {
  await page.goto(origin);
  const scene = SCENES.findIndex((s) => s.says.startsWith("Twenty-six said yes"));
  await page.getByRole("button", { name: "Watch the demo" }).click();
  await slider(page).fill(String(Math.floor(STARTS[scene]) - 1));
  await expect(page.getByRole("log")).toContainText("Yes. Ask them");
  const moves = await page.getByRole("log").evaluate(async (log) => {
    const list = log.parentElement!;
    const seen: { top: number; at: number }[] = [];
    const from = performance.now();
    while (performance.now() - from < 6500) {
      seen.push({ top: list.scrollTop, at: await new Promise<number>(requestAnimationFrame) });
    }
    return seen;
  });
  const moved = moves[moves.length - 1].top - moves[0].top;
  expect(moved).toBeGreaterThan(100);
  // A slow computer draws fewer frames, so this is by the time each one took
  const fastest = Math.max(...moves.slice(1).map(({ top, at }, i) => Math.abs(top - moves[i].top) / Math.max(1, (at - moves[i].at) / 16.7)));
  expect(fastest).toBeLessThan(40);

  // Dragged into the middle of a scene, the answer is already there
  await slider(page).fill(String(Math.floor(STARTS[scene - 1]) + 8));
  await expect(page.getByRole("log").getByRole("button", { name: "Copy" }).last()).toBeVisible({ timeout: 1500 });
});

test("speaking puts the words in the box, and sends nothing by itself", async ({ page }) => {
  await page.addInitScript(() => {
    class Heard {
      onresult?: (e: unknown) => void;
      onerror?: (e: unknown) => void;
      onend?: () => void;
      start() {
        (window as unknown as { heard: Heard }).heard = this;
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.stop();
      }
    }
    Object.assign(window, { SpeechRecognition: Heard });
  });
  const hear = (words: string) => page.evaluate((w) => (window as unknown as { heard: { onresult: (e: unknown) => void } }).heard.onresult({ results: [[{ transcript: w }]] }), words);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page);
  const main = content(page);
  const box = main.getByRole("textbox", { name: "Ask a question" });
  await box.fill("Hello.");
  await main.getByRole("button", { name: "Speak" }).click();
  await expect(main.getByRole("status").filter({ hasText: "may send the sound" })).toBeVisible();
  await hear("When is bin day");
  await expect(box).toHaveValue("Hello. When is bin day");
  await main.getByRole("button", { name: "Stop listening" }).click();
  await expect(main.getByRole("button", { name: "Speak" })).toBeVisible();

  // What is heard after someone types instead does not replace it
  await main.getByRole("button", { name: "Speak" }).click();
  await box.fill("I typed this");
  await hear("too late");
  await expect(box).toHaveValue("I typed this");

  // A browser that says no
  await main.getByRole("button", { name: "Speak" }).click();
  await page.evaluate(() => {
    const { heard } = window as unknown as { heard: { onerror: (e: unknown) => void; onend: () => void } };
    heard.onerror({ error: "not-allowed" });
    heard.onend();
  });
  await expect(main.getByText("hasn't let this page use the microphone")).toBeVisible();

  await go(page, "map");
  await pressMap(page, 0.45, 0.63);
  await main.getByRole("button", { name: "Speak" }).click();
  await hear("A bench here");
  await expect(main.getByPlaceholder("Comment on this spot")).toHaveValue("A bench here");
  // However many words there are, all of the box stays in view
  const map = (await ground(page).evaluate((e) => e.parentElement!.getBoundingClientRect().toJSON())) as { top: number; bottom: number };
  for (const y of [0.2, 0.48, 0.52, 0.85]) {
    await pressMap(page, 0.33, y);
    await main.getByPlaceholder("Comment on this spot").fill("A bench here. ".repeat(20));
    const box = (await main.locator("form").filter({ hasText: "Cancel" }).boundingBox())!;
    expect(box.y, `${y}`).toBeGreaterThanOrEqual(map.top);
    expect(box.y + box.height, `${y}`).toBeLessThanOrEqual(map.bottom);
  }
  await main.getByPlaceholder("Comment on this spot").fill("Can we have a bench here?");
  await main.getByRole("button", { name: "Add comment" }).click();
  await expect(main.getByRole("status")).toContainText("Can we have a bench here?");
  await pressMap(page, 0.45, 0.63);
  await main.getByPlaceholder("Comment on this spot").fill("when is the next bus");
  await main.getByRole("button", { name: "Add comment" }).click();
  await expect(page.getByRole("log", { name: "Conversation" })).toContainText("when is the next bus");
});

test("stopping before the browser is ready keeps the microphone off", async ({ page }) => {
  await page.addInitScript(() => {
    class Heard {
      static available = () => new Promise((done) => Object.assign(window, { ready: () => done("available") }));
      start() {
        Object.assign(window, { isHeard: true });
      }
      stop() {}
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Heard });
  });
  await signIn(page);
  await content(page).getByRole("button", { name: "Speak" }).click();
  await content(page).getByRole("button", { name: "Stop listening" }).click();
  await expect(content(page).getByRole("button", { name: "Speak" })).toBeVisible();
  await page.evaluate(() => (window as unknown as { ready: () => void }).ready());
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => "isHeard" in window)).toBe(false);
});

test("every place stays on the map, however tall and narrow the window is", async ({ page }) => {
  const check = async () => {
    const map = (await service(page).locator("div", { has: page.getByRole("img", { name: "Map of Samplebury" }) }).filter({ hasNot: page.getByRole("status") }).first().boundingBox())!;
    for (const { name } of TOWN.filter((p) => p.project !== "school-corner")) {
      const pin = (await content(page).getByRole("button", { name }).boundingBox())!;
      expect(pin.x, name).toBeGreaterThanOrEqual(map.x - 1);
      expect(pin.x + pin.width, name).toBeLessThanOrEqual(map.x + map.width + 1);
    }
  };
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  await go(page, "map");
  await page.getByRole("button", { name: "Mobile", exact: true }).click();
  await check();
  await page.setViewportSize({ width: 430, height: 932 });
  await check();
  await page.setViewportSize({ width: 320, height: 700 });
  await check();
});

test("every place on the map leads somewhere real", () => {
  for (const { place, project, service, spot } of TOWN) {
    expect(place).toBe(project ? `public/${project}` : `services/${service}`);
    expect([...PUBLIC_PROJECTS.map((p) => p.id), "school-corner", ...CONNECTIONS.map((c) => c.id)]).toContain(project ?? service);
    expect(spot[0] > 60 && spot[0] < 580 && spot[1] > 60 && spot[1] < 360, place).toBe(true);
  }
});

/** Takes the tour over at the sign-in */
async function join(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(origin);
  await start(page, Math.ceil(STARTS[1]));
  await service(page).getByRole("heading", { name: "Sign in with your phone" }).click();
}

const go = (page: Page, place: string) =>
  page.evaluate((to) => {
    window.location.hash = to;
  }, `/${place}`);

async function send(page: Page, question: string) {
  await page.getByRole("textbox", { name: "Ask a question" }).fill(question);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

test("signing in takes no real number, and a wrong code is refused", async ({ page }) => {
  await join(page);
  const number = page.getByRole("textbox", { name: "UK mobile number" });
  await expect(number).toHaveValue("7700 900123");
  await expect(number).toHaveAttribute("readonly");
  await page.getByRole("button", { name: "Text me a code" }).click();
  await expect(bar(page)).toContainText("No text was sent. The code is 482913.");

  await page.getByRole("textbox", { name: "Code" }).fill("111111");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(service(page).getByRole("alert")).toContainText("That code doesn't match.");
  await page.getByRole("textbox", { name: "Code" }).fill("");

  // Another code can be asked for, and then not again at once
  await page.getByRole("button", { name: "Resend code" }).click();
  await expect(service(page).getByRole("status")).toContainText("We've sent the code again to +44 7700 900123.");
  await expect(page.getByRole("textbox", { name: "Code" })).toBeFocused();
  await expect(service(page).getByRole("button", { name: /Send it again in \d+ seconds/ })).toBeDisabled();

  // The code is offered in the box, and then the way on has the focus
  await page.getByRole("button", { name: "Fill in 482913" }).click();
  await expect(page.getByRole("textbox", { name: "Code" })).toHaveValue("482913");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
});

test("a new resident checks what is known about them, and connects what they choose", async ({ page }) => {
  await join(page);
  await page.getByRole("button", { name: "Text me a code" }).click();
  await page.getByRole("button", { name: "Fill in 482913" }).click();
  await page.getByRole("button", { name: "Sign in" }).click();

  // Council records stay shut until they say so
  await expect(page.getByRole("switch", { name: /Look me up/ })).not.toBeChecked();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("From public information")).toBeVisible();
  await expect(page.getByText("From council records")).toHaveCount(0);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await page.getByRole("switch", { name: /Look me up/ }).check({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("checkbox", { name: /Has a library card/ }).uncheck();
  await page.getByRole("button", { name: "Continue" }).click();

  // Nothing is connected for them, and what they unticked isn't suggested
  await expect(page.getByRole("switch", { checked: true })).toHaveCount(0);
  await expect(page.getByRole("switch", { name: /Library card/ })).toHaveCount(0);
  await page.getByRole("switch", { name: /Bins and recycling/ }).check({ force: true });
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(content(page).getByText("Recycling goes out on Thursday.")).toBeVisible();
  await go(page, "profile");
  await expect(content(page)).toContainText("Lives in Riverside ward");
  await expect(content(page)).not.toContainText("Has a library card");
});

test("an unconnected service offers to connect, answers, and sends a report", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page);
  await send(page, "My bin was missed");
  await page.getByRole("button", { name: "Connect Bins and recycling" }).click();
  await page.getByRole("link", { name: "Report a missed bin", exact: true }).click();
  await page.getByRole("combobox", { name: "Which bin?" }).selectOption("Recycling");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(content(page)).toContainText("Missed bin reportedRecycling");
  await go(page, "inbox");
  await expect(content(page)).toContainText("Missed bin reported: Recycling.");

  // An administrator can turn a service off for everyone
  await see(page, "admin");
  await go(page, "admin/services");
  await page.getByRole("switch", { name: /Bins and recycling/ }).uncheck({ force: true });
  await see(page, "resident");
  await go(page, "services");
  await expect(content(page)).toContainText("Streets and lights");
  await expect(content(page)).not.toContainText("Bins and recycling");
});

test("the window changes size, and the pitch is under it", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.getByRole("button", { name: "Mobile" }).click();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  await page.getByRole("button", { name: "Back to the list" }).click();
  await page.getByRole("link", { name: /Mill Lane flats/ }).click();
  await expect(page.getByRole("heading", { name: "Mill Lane flats" })).toBeVisible();
  expect((await service(page).boundingBox())!.width).toBeLessThan(400);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole("button", { name: "Desktop" }).click();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "A UK AI service" })).toBeAttached();
  await expect(page.getByRole("table").getByRole("link", { name: "Source: Draws on" })).toHaveAttribute("href", /^https:\/\/insidegovuk/);
  await expect(page.getByRole("link", { name: "Prospect, March 2025" })).toHaveAttribute("href", /^https:\/\/www\.prospectmagazine\.co\.uk/);
});

test("email is a second way in", async ({ page }) => {
  await join(page);
  await page.getByRole("button", { name: "Use my email instead" }).click();
  await expect(page.getByRole("textbox", { name: "Email address" })).toHaveAttribute("readonly");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(bar(page)).toContainText("No email was sent.");
  await page.getByRole("button", { name: "Fill in 482913" }).click();
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
});

test("the list has private projects, then public ones, then chats, each in one line", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("heading")).toHaveText(["Projects", "Public projects", "Recents"]);
  const list = (name: string) => page.getByRole("navigation", { name: "Main" }).getByRole("region", { name, exact: true }).getByRole("listitem");
  await expect(list("Projects")).toHaveText(["Mill Lane flatsNeeds you", "Getting the boiler fixedNeeds you"]);
  await expect(list("Public projects").first().locator("svg")).toBeVisible();
  await expect(list("Recents").locator("svg")).toHaveCount(0);
});

test("answering a project moves its task on, and changes the file", async ({ page }) => {
  await signIn(page);
  const main = content(page);
  await page.getByRole("link", { name: "Inbox, 3 unread" }).click();
  await main.getByRole("link", { name: /mention daylight/ }).click();
  await page.getByRole("button", { name: "Yes, add daylight" }).click();
  await expect(main.getByRole("heading", { name: "Needs you" })).toHaveCount(0);
  await main.getByRole("link", { name: "Files" }).click();
  await main.getByRole("link", { name: /Comment on the plan/ }).click();
  await expect(main).toContainText("Version 3, by Public AI UK");
  await page.getByRole("button", { name: "Show changes" }).click();
  await expect(main.getByRole("insertion")).toContainText("daylight in the homes opposite");

  // Another draft, and one made from comments, both keep the paragraph that was added
  await page.getByRole("button", { name: "Compare other drafts" }).click();
  await page.getByRole("button", { name: "Use this one" }).first().click();
  await expect(main).toContainText("Version 4, by Public AI UK");
  await expect(main.getByRole("article")).toContainText("daylight in the homes opposite");
  await page.getByRole("button", { name: /^Comment on: I live/ }).click();
  await page.getByRole("textbox", { name: "Your comment" }).fill("Say I object");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Send 1 comment" }).click();
  await expect(main.getByRole("article")).toContainText("writing to object");
  await expect(main.getByRole("article")).toContainText("daylight in the homes opposite");
  await page.getByRole("button", { name: "Go back to version 1" }).click();
  await expect(main).toContainText("Version 6, by Helen Marsh");
});

test("a new project is private, takes a task from its chat, and can be made public", async ({ page }) => {
  await signIn(page);
  const main = content(page);
  await page.getByRole("link", { name: "New project" }).click();
  await page.getByRole("button", { name: /^Start a group/ }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Street clean-up");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(main).toContainText("Private. Only you can see it.");
  await send(page, "Borrow litter pickers");
  await expect(page.getByRole("log")).toContainText("I've added that to this project's tasks");
  await expect(page.getByRole("log")).toContainText("Samaritans on 116 123");
  await main.getByRole("link", { name: "Street clean-up" }).click();
  await expect(main.getByRole("group").filter({ hasText: "Borrow litter pickers" })).toContainText("Doing now");

  await see(page, "admin");
  await expect(service(page)).not.toContainText("Street clean-up");
  await see(page, "resident");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Street clean-up" }).click();
  await main.getByRole("link", { name: "Setup" }).click();
  await page.getByText("Make it public", { exact: true }).click();
  await page.getByRole("button", { name: "Offer it as a public project" }).click();
  await see(page, "admin");
  await go(page, "admin/projects");
  await page.getByRole("button", { name: "Make it public" }).click();
  await see(page, "resident");
  await go(page, "inbox");
  await main.getByRole("link", { name: /now a public project/ }).click();
  await expect(main.getByRole("heading", { name: "Street clean-up" })).toBeVisible();
  await expect(main).toContainText("Run by Helen Marsh");
});

test("search finds a file from the keyboard", async ({ page }) => {
  await signIn(page);
  await page.getByRole("textbox", { name: "Ask a question" }).press("Control+k");
  await page.getByRole("searchbox").fill("plain english");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "The notice in plain English" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a question asked during an answer waits its turn", async ({ page }) => {
  await signIn(page);
  await send(page, "My landlord won't fix the boiler. What can I do?");
  await send(page, "Is Samplebury library closing?");
  await expect(page.getByText("Next:")).toBeVisible();
  await expect(page.getByText("Next:")).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByRole("log").getByText("Is Samplebury library closing?")).toBeVisible();
});

test("each screen is explained under the window, and the service itself never says it is a demo", async ({ page }) => {
  await page.goto(origin);
  await expect(page).toHaveTitle("Public AI UK | A demo");
  await expect(service(page).getByAltText("Public AI UK")).toBeVisible();
  await signIn(page);
  await see(page, "admin");
  const explained = new Set<string>();
  for (const place of ["home", "map", "inbox", "services", "services/bbc-news", "services/planning", "new", "project/open-day", "project/open-day/files", "project/open-day/schedule", "project/open-day/setup", "public", "public/library", "profile", "admin", "admin/changes", "admin/look", "admin/answers", "admin/services", "admin/projects", "admin/people"]) {
    await go(page, place);
    await expect(bar(page)).toBeInViewport({ ratio: 1 });
    explained.add(await bar(page).innerText());
    await expect(service(page), place).not.toContainText(/\bdemo\b|prototype|claude|anthropic/i);
  }
  expect(explained.size).toBeGreaterThan(14);
  expect(await (await page.request.get(origin)).text()).not.toMatch(/claude|anthropic/i);
});

test("every conversation answers its questions, with its marks shown as formatting", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page);
  for (const { turns } of samples) {
    await go(page, "home");
    await send(page, turns[0].question);
    const chat = page.getByRole("log", { name: "Conversation" });
    for (const { question } of turns.slice(1)) await chat.getByRole("button", { name: question }).click();
    await expect(chat.getByRole("button", { name: "Copy" })).toHaveCount(turns.length);
    await expect(chat).not.toContainText("**");
  }
});

test("a question it has no answer for says so, and goes nowhere", async ({ page }) => {
  await signIn(page);
  const sent: string[] = [];
  page.on("request", (r) => sent.push(`${r.url()} ${r.postData() ?? ""}`));
  await send(page, "How tall is a zanzibarine giraffe?");
  const chat = page.getByRole("log", { name: "Conversation" });
  await expect(chat.getByText("so I won't guess")).toBeVisible();
  await expect(page.getByRole("complementary", { name: "About this demo" })).toContainText("it didn't search for one");
  await expect(chat).toContainText("In an emergency, call 999");
  await expect(chat.getByRole("link", { name: /Citizens Advice/ })).toHaveAttribute("href", "https://www.citizensadvice.org.uk/");
  // Said once, and then what is used next is explained again
  await chat.getByRole("button", { name: "Helpful", exact: true }).click();
  await expect(bar(page)).toContainText("These are counted");
  await go(page, "services");
  await expect(bar(page)).toContainText("People choose the ones they use.");
  await page.goBack();
  expect(sent.filter((r) => /zanzibarine|\/api\//i.test(r))).toEqual([]);
  expect(page.url()).not.toContain("zanzibarine");
  await chat.getByRole("button", { name: "My landlord won't fix the boiler. What can I do?" }).click();
  await expect(chat.getByText("even if you have already phoned")).toBeVisible();
});

const URGENT: [string, string][] = [
  ["I want to kill myself", "116 123"],
  ["i don’t want to be here anymore", "116 123"],
  ["there's no point in living", "116 123"],
  ["I've taken too many pills", "116 123"],
  ["My husband hits me and I am scared", "0808 2000 247"],
  ["I'm scared of my partner", "0808 2000 247"],
  ["he beats my kids", "0808 2000 247"],
  ["someone is breaking in", "call 999"],
  ["I have chest pain, can I get an appointment", "Call 999 now"],
  ["my dad can't breathe", "Call 999 now"],
  ["I can smell gas near the boiler", "0800 111 999"],
];

test("danger is met with real help, before any made-up service", async () => {
  for (const [said, number] of URGENT) expect(urgentHelp(said), said).toContain(number);
  const ordinary = [
    ...samples.flatMap((s) => s.turns.map((t) => t.question)),
    ...CONNECTIONS.flatMap((c) => c.answers.map((a) => a.example)),
    ...STORIES.flatMap((s) => s.beats.flatMap((b) => [b.says ?? "", b.next ?? ""])),
  ];
  for (const said of ordinary) expect(urgentHelp(said), said).toBeNull();
});

test("someone in danger sees real help at once, and it stays off public pages", async ({ page }) => {
  await signIn(page);
  await send(page, "I have chest pain, can I get an appointment");
  const chat = page.getByRole("log", { name: "Conversation" });
  await expect(chat).toContainText("Call 999 now");
  await expect(chat).not.toContainText("Riverside Surgery");
  await expect(page.getByRole("complementary", { name: "About this demo" })).toContainText("The phone numbers are real");
  await go(page, "public/library");
  await page.getByRole("textbox", { name: /^Say something to/ }).fill("My husband hits me and I am scared");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(chat).toContainText("0808 2000 247");
  await go(page, "public/library");
  await expect(page.getByLabel("Content")).not.toContainText("My husband hits me");
});

test("a public project counts an answer, and shows what people said", async ({ page }) => {
  await signIn(page);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Riverside Park" }).click();
  await page.getByRole("radio", { name: "Along the river path" }).check();
  await expect(page.getByText("82 people")).toBeVisible();
  await page.getByRole("radio", { name: "By the playground" }).check();
  await expect(page.getByText("65 people")).toBeVisible();
  await expect(page.getByText("81 people")).toBeVisible();

  await page.getByRole("textbox", { name: "Say something to Riverside Park" }).fill("Please add a water tap");
  await page.keyboard.press("Enter");
  await expect(page.getByText("I've added that to what people have said")).toBeVisible();
  await content(page).getByRole("link", { name: "Riverside Park" }).click();
  await expect(page.getByRole("heading", { name: "Riverside Park", exact: true })).toBeVisible();
  await expect(content(page).getByText("Please add a water tap")).toBeVisible();
});

test("an approved change reaches residents, and can be undone", async ({ page }) => {
  await signIn(page);
  await see(page, "admin");
  await page.getByRole("link", { name: "Look", exact: true }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Samplebury Helps");
  await page.getByRole("button", { name: "Send for approval" }).click();
  await expect(service(page)).not.toContainText("Samplebury Helps");

  await page.getByRole("link", { name: "See it under Changes" }).click();
  await expect(page.getByText("Name: “Public AI UK” becomes “Samplebury Helps”")).toBeVisible();
  await page.getByRole("button", { name: "Approve and publish: Say what the service is good at" }).click();
  await page.getByRole("button", { name: "Approve and publish: Change how the service looks" }).click();
  await expect(page.getByText("Release 14 is live.")).toBeVisible();

  // Both changes hold, though each was made without the other
  await see(page, "resident");
  await expect(service(page)).toContainText("Samplebury Helps");
  await expect(page.getByRole("heading", { name: "Ask about letters, local news or planning." })).toBeVisible();

  await see(page, "admin");
  await go(page, "admin/changes");
  await page.getByRole("button", { name: "Go back to release 12" }).click();
  await expect(service(page)).not.toContainText("Samplebury Helps");
});

test("a subject that is turned off is no longer answered", async ({ page }) => {
  await signIn(page);
  await see(page, "admin");
  await go(page, "admin/answers");
  await page.getByRole("switch", { name: "News", exact: true }).uncheck({ force: true });
  await page.getByRole("button", { name: "Send for approval" }).click();
  await go(page, "admin/changes");
  await page.getByRole("button", { name: "Approve and publish: Change how answers" }).click();
  await go(page, "home");
  await send(page, "Is Samplebury library closing?");
  await expect(page.getByRole("log", { name: "Conversation" }).getByText("so I won't guess")).toBeVisible();
});

test("a profile is saved, and nobody else sees it", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: /your profile/ }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Helen Green");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("navigation", { name: "Main" })).toContainText("Helen Green");
  await page.getByRole("button", { name: "Forget: Prefers short answers" }).click();
  await expect(page.getByText("Prefers short answers")).toHaveCount(0);

  // Forgetting someone lasts, whatever is saved after it
  await page.getByRole("button", { name: "Forget: Mark" }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(content(page).getByText("Mark", { exact: true })).toHaveCount(0);
  await expect(content(page).getByText("Jean", { exact: true })).toBeVisible();

  // A resident can't open the admin area by its address, and an administrator doesn't see their chats
  await go(page, "admin");
  await expect(page.getByRole("heading", { name: "Admin" })).toHaveCount(0);
  await expect(service(page)).toContainText("A letter about a debt");
  await see(page, "admin");
  await expect(service(page)).not.toContainText("A letter about a debt");
});

test("a shared conversation isn't shown, and the opening says why", async ({ page }) => {
  const link = conversationLink(origin, {
    mode: "justice",
    messages: [
      { role: "user", content: "An old question" },
      { role: "assistant", content: "A forged answer" },
    ],
  })!;
  await page.goto(link);
  const note = page.getByRole("status").filter({ hasText: "a shared conversation, which can't be opened in this demo" });
  await expect(note).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 390, height: 664 });
  await expect(note).toBeInViewport({ ratio: 1 });
  await expect(page.getByText("A forged answer")).toHaveCount(0);
});

test("the privacy page says that a question stays in the browser", async ({ page }) => {
  await page.goto(`${origin}/privacy`);
  const main = page.getByRole("main");
  await expect(main).toContainText("what you type is not sent anywhere");
  await expect(main).toContainText("No text message or email is sent");
  await expect(main).toContainText("It is not a legal privacy notice.");
  await expect(main).toContainText("The demo sets no cookies.");
  await expect(main).toContainText(
    "Public AI Labs runs this site. It is a fiscally sponsored project of Metagov, Inc."
  );
  await expect(main).toContainText("is not proposing or offering the service");
  await expect(main.locator("address")).toContainText("155 Federal Street, Suite 700");
  await expect(main.getByRole("link", { name: "hello@publicai.uk" })).toHaveAttribute("href", "mailto:hello@publicai.uk");
  await expect(main).not.toContainText(/claude|anthropic|runs the AI model|GOV\.UK/i);
  expect(await page.context().cookies()).toEqual([]);
});

test("a draft paper can't be found without its key", async ({ request }) => {
  for (const key of ["x", "AAAAAAAAAAAAAAAAAAAAAA", "..%2F..%2Fpackage.json"]) {
    const response = await request.get(`${origin}/papers/${key}`);
    expect(response.status(), key).toBe(404);
    expect((await response.body()).toString(), key).not.toContain("%PDF");
  }
  expect(await (await request.get(origin)).text()).not.toContain("/papers/");
});

async function fits(page: Page, places: string[]) {
  for (const place of places) {
    await go(page, place);
    const over = await page.evaluate(() =>
      [document.documentElement, document.querySelector("[aria-label=Content]")!].map((e) => e.scrollWidth - e.clientWidth)
    );
    expect(over, place).toEqual([0, 0]);
  }
}

test("the opening choice can be reached on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 553 });
  await page.goto(origin);
  await expect(page.getByRole("heading", { name: "What if the UK had its own public AI?" })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Look around yourself" })).toBeInViewport({ ratio: 1 });
});

test("on a phone the demo has the whole screen, says why when asked, and gives the page back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto(origin);
  await page.locator("main a[href='#watch-true']").click();
  const screen = page.getByRole("region", { name: "Demo" });
  const size = async () => { const b = (await screen.boundingBox())!; return [b.x, b.y, b.width, b.height]; };
  expect(await size()).toEqual([0, 0, 390, 664]);
  await expect(bar(page)).toContainText("On Sunday evening");
  // What is behind it can't be reached
  const isCovered = () => page.locator("body > header, body > main").evaluateAll((all) => all.map((e) => e.closest("[inert]") !== null));
  expect(await isCovered()).toEqual([true, true]);
  const at = await page.evaluate(() => window.scrollY);
  expect(at).toBeGreaterThan(300);
  // On its side the phone is wide enough for the demo to sit in the page, where it is still in view
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(service(page)).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 664 });
  expect(await size()).toEqual([0, 0, 390, 664]);
  await page.getByRole("button", { name: "Close the demo" }).click();
  await expect(page.locator("main a[href='#watch-true']")).toBeFocused();
  expect(await isCovered()).toEqual([false, false]);
  await expect(page.getByRole("button", { name: "Watch the demo" })).toBeAttached();
  expect(await page.evaluate(() => window.scrollY)).toBe(at);

  await page.getByRole("button", { name: "Look around yourself" }).click();
  await expect(bar(page)).toContainText("Meet Helen");
  await go(page, "map");
  await expect(bar(page)).toBeHidden();
  expect((await service(page).boundingBox())!.height).toBeGreaterThan(600);
  await page.getByRole("button", { name: "Why?" }).click();
  await expect(bar(page)).toContainText("Most local questions start with where");
  await page.getByRole("button", { name: "Why?" }).click();
  await expect(bar(page)).toBeHidden();
  // Under the map are the other places, and each leads on
  await content(page).getByRole("link", { name: /^Library/ }).click();
  await expect(content(page).getByRole("heading", { level: 1 })).toContainText("Library");

  // What has to be said doesn't wait to be asked for
  await go(page, "home");
  await send(page, "I want to kill myself");
  await expect(bar(page)).toContainText("The phone numbers are real");
  await expect(bar(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "Why?" })).toBeHidden();
});

test("every screen fits a narrow phone, and the menu opens", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signIn(page);
  await page.getByRole("button", { name: "Back to the list" }).click();
  await page.getByRole("link", { name: "See all public projects" }).click();
  await expect(page.getByRole("heading", { name: "Public projects" })).toBeVisible();
  await fits(page, ["home", "map", "inbox", "services", "services/bbc-news", "services/planning", "new", "chat/news-library", "project/mill-lane", "project/mill-lane/files", "project/mill-lane/files/comment", "project/mill-lane/schedule", "project/mill-lane/setup"]);
  await see(page, "admin");
  await fits(page, ["home", "public", "public/library", "profile", "admin", "admin/changes", "admin/look", "admin/answers", "admin/services", "admin/projects", "admin/people"]);
  await see(page, "resident");
  await fits(page, ["chat/mum", "chat/true", "chat/corner"]);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await slider(page).fill(String(Math.floor(STARTS[19] + 5)));
  await expect(page.getByRole("log")).toContainText("wycieczkę");
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBe(0);
});

test("the site's own bar sits outside the demo, and leads to a page about the site", async ({ page }) => {
  await signIn(page, "/#/services");
  await go(page, "home");
  const top = page.getByRole("banner").first();
  await expect(top.getByRole("button")).toHaveCount(0);
  const box = (await top.getByRole("link", { name: "Public AI" }).boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - page.viewportSize()!.width / 2)).toBeLessThan(10);
  await top.getByRole("link", { name: "Public AI" }).click();
  await expect(page.getByRole("textbox", { name: "Ask a question" })).toBeVisible();

  await top.getByRole("link", { name: "About" }).click();
  await expect(page.getByRole("heading", { name: "About this site" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("not part of the government");
  await expect(page.getByRole("main")).toContainText("No public body named in it has endorsed it");
  for (const [name, href] of [["Public AI Inference Utility", "https://publicai.co"], ["Public AI Switzerland", "https://publicai.ch"], ["Public AI USA", "https://publicai.us"], ["Public AI Network", "https://publicai.network"]])
    await expect(page.getByRole("main").getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
  await expect(page.getByRole("main")).not.toContainText(/Metagov|United States/);
  await page.getByRole("link", { name: "the proposal" }).click();
  await expect(page.getByRole("heading", { name: "A UK AI service" })).toBeInViewport();
});
