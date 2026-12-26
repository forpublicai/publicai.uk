import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";
import { isDemoMode } from "../src/lib/demo-mode";
import { modes } from "../src/lib/modes";
import { conversationLink } from "../src/lib/share-link";
import { samples } from "../src/lib/samples";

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

const conversation = (page: Page) => page.getByLabel("Conversation");
const notice = (page: Page) => page.getByRole("dialog", { name: "Research demo" });

async function open(page: Page, path = "/") {
  await page
    .context()
    .addCookies([{ name: "publicai_demo_consent_v1", value: "1", url: origin }]);
  await page.goto(origin + path);
}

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

test("the samples cover each mode and name no real source", () => {
  expect(new Set(samples.map((s) => s.id)).size).toBe(samples.length);
  for (const mode of Object.keys(modes)) {
    expect(samples.filter((s) => s.mode === mode).length, mode).toBeGreaterThanOrEqual(3);
  }
  for (const { id, turns } of samples) {
    expect(turns.length, id).toBeGreaterThanOrEqual(2);
    const text = JSON.stringify(turns);
    expect(text, id).not.toMatch(/BBC|GOV\.UK|legislation|https?:|\]\(|\bAct \d{4}|£/i);
    for (const { by } of turns.flatMap((t) => t.sources)) {
      expect(by, id).toMatch(/Samplebury|Made up/);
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

test("a visitor plays a sample and its follow-up, each marked as made up", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (r) => r.url().includes("/api/") && calls.push(r.url()));
  await open(page);
  await expect(
    page.getByText("Demo. The conversations are made up, and no AI model is connected.")
  ).toBeVisible();

  const sample = samples[0];
  const chat = conversation(page);
  await chat.getByRole("button", { name: sample.label }).click();
  await expect(chat.getByText(sample.turns[0].question)).toBeVisible();
  await expect(chat.getByText("They agree on the options but not on the savings")).toBeVisible();
  await expect(chat.getByText("Made-up answer")).toHaveCount(1);
  await expect(chat.getByRole("heading", { name: "Made-up sources" })).toHaveCount(1);
  await expect(chat.getByText("Nothing was looked up.")).toBeVisible();

  await chat.getByRole("button", { name: sample.turns[1].question }).click();
  await expect(chat.getByText("It doesn't say what happens if the vote is tied")).toBeVisible();
  await expect(chat.getByText("Made-up answer")).toHaveCount(2);

  // Then on to another one, which replaces it
  await chat.getByRole("button", { name: samples[1].label }).click();
  await expect(chat.getByText(samples[1].turns[0].question)).toBeVisible();
  await expect(chat.getByText(sample.turns[0].question)).toHaveCount(0);

  await expect(chat.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Copy link/ })).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("every sample plays to its end", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const chat = conversation(page);
  for (const { label, turns } of samples) {
    await page.locator("#demo-samples").getByRole("button", { name: label }).click();
    await expect(chat.getByText("Made-up answer")).toHaveCount(1);
    for (const { question } of turns.slice(1)) {
      await chat.getByRole("button", { name: question }).click();
    }
    await expect(chat.getByText("Made-up answer")).toHaveCount(turns.length);
    await expect(chat.getByText("Next sample")).toBeVisible();
    // Markdown that didn't parse would show its marks
    await expect(chat).not.toContainText("**");
  }
});

test("a visitor's own question is told this is a demo, and goes nowhere", async ({ page }) => {
  await open(page);
  const sent: string[] = [];
  page.on("request", (r) => sent.push(`${r.url()} ${r.postData() ?? ""}`));

  const question = "Can my landlord evict me in zanzibarine weather?";
  await page.getByRole("textbox", { name: "Ask a question" }).fill(question);
  await page.getByRole("button", { name: "Send", exact: true }).click();

  const chat = conversation(page);
  await expect(chat.getByText(question)).toBeVisible();
  await expect(chat.getByText("This is a demo, so it can't answer your question.")).toBeVisible();
  await expect(chat.getByText("About this demo")).toBeVisible();
  await expect(chat.getByText("Made-up answer")).toHaveCount(0);
  await expect(chat.getByRole("link", { name: /Citizens Advice/ })).toHaveAttribute(
    "href",
    "https://www.citizensadvice.org.uk/"
  );
  await expect(page.locator("#chat-form").getByRole("alert")).toHaveCount(0);
  expect(sent.filter((r) => /zanzibarine/i.test(r))).toEqual([]);
  expect(page.url()).not.toContain("zanzibarine");

  // It offers samples on the same subject
  await chat.getByRole("button", { name: "A broken boiler" }).click();
  await expect(chat.getByText("My landlord won't fix the boiler. What can I do?")).toBeVisible();
});

test("on a phone, the chat moves to the reply to each question", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const chat = conversation(page);
  for (const [i, question] of ["First question", "Second question", "Third question"].entries()) {
    await page.getByRole("textbox", { name: "Ask a question" }).fill(question);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(chat.getByText(question)).toBeInViewport({ ratio: 1 });
    await expect(chat.getByText("This is a demo, so it can't answer").nth(i)).toBeInViewport({ ratio: 1 });
  }
});

test("New chat stops a sample that is still playing", async ({ page }) => {
  await open(page);
  await conversation(page).getByRole("button", { name: samples[0].label }).click();
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(page.getByRole("heading", { name: "Welcome to Public AI" })).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.getByText("Made-up answer")).toHaveCount(0);
});

test("a sample can be played with the keyboard", async ({ page }) => {
  await open(page);
  const chat = conversation(page);
  await chat.getByRole("button", { name: samples[0].label }).focus();
  await page.keyboard.press("Enter");
  await expect(chat).toBeFocused();
  const next = chat.getByRole("button", { name: samples[0].turns[1].question });
  await expect(next).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();
});

test("a shared conversation isn't shown, and the page says why", async ({ page }) => {
  const link = conversationLink(origin, {
    mode: "justice",
    messages: [
      { role: "user", content: "An old question" },
      { role: "assistant", content: "A forged answer" },
    ],
  })!;
  await open(page, link.slice(origin.length));
  await expect(page.getByText("It can't be opened while this site is a demo.")).toBeVisible();
  await expect(page.getByText("A forged answer")).toHaveCount(0);
});

test("no page says that a model answers or that anything is looked up", async ({ page, request }) => {
  await page.goto(origin);
  await expect(notice(page)).toContainText(
    "The conversations are made up, and no AI model is connected."
  );
  await notice(page).getByRole("checkbox").check();
  await notice(page).getByRole("button", { name: "Continue" }).click();

  await expect(page).toHaveTitle("Public AI | A demo for news, justice and planning");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Public AI: a demo");
  const untrue =
    /claude|anthropic|live demo|working prototype|(it|prototype|here) (looks|reads|can look)|questions are answered/i;
  await expect(page.locator("body")).not.toContainText(untrue);
  await expect(page.locator("#technology")).toContainText("No model is connected to this demo.");

  await page.getByRole("button", { name: "Start the guided demo tour" }).click();
  for (let step = 1; step <= 6; step += 1) {
    await expect(page.getByText(`Step ${step} of 6`)).toBeVisible();
    await expect(page.locator("body")).not.toContainText(untrue);
    if (step < 6) await page.getByRole("button", { name: "Next", exact: true }).click();
  }

  expect(await (await request.get(origin)).text()).not.toMatch(/claude|anthropic/i);
});

test("the privacy page says that a question stays in the browser", async ({ page }) => {
  await page.goto(`${origin}/privacy`);
  const main = page.getByRole("main");
  await expect(main).toContainText("what you type in the chat is not sent anywhere");
  await expect(main).toContainText("It is not a legal privacy notice.");
  await expect(main).toContainText("The site sets one cookie");
  await expect(main).toContainText(
    "Public AI Labs runs this site. It is a fiscally sponsored project of Metagov, Inc."
  );
  await expect(main.locator("address")).toContainText("155 Federal Street, Suite 700");
  await expect(main.getByRole("link", { name: "hello@publicai.co" })).toHaveAttribute(
    "href",
    "mailto:hello@publicai.co"
  );
  await expect(main).not.toContainText(/claude|anthropic|runs the AI model|GOV\.UK/i);
});

test("the demo fits a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page);
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);

  // The list is below the chat here, so playing from it has to bring the chat back into view
  await page.locator("#demo-samples").getByRole("button", { name: "When will they decide?" }).click();
  await expect(conversation(page).getByText("Comments close on 9 June.")).toBeVisible();
  await expect(conversation(page).getByText("When will Samplebury Council decide")).toBeInViewport();
  expect(await overflow()).toBeLessThanOrEqual(0);
});
