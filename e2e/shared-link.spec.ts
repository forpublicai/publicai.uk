import http from "node:http";
import type { AddressInfo } from "node:net";
import { deflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";

const NOTICE = "Research demo";
type Turn = { role: "user" | "assistant"; content: string };

/** An older link, with the conversation in `?c=`: JSON, deflated, then base64 */
const packedLink = (value: unknown) =>
  `/?c=${encodeURIComponent(deflateSync(JSON.stringify(value)).toString("base64"))}`;
const sharedLink = (mode: string, messages: Turn[]) => packedLink({ mode, messages });
/** The same as a link made now, with the conversation after the `#` */
const newKind = (link: string) => link.replace("/?c=", "/#c=");

const conversation = (page: Page) => page.getByLabel("Conversation");
const input = (page: Page) => page.getByRole("textbox", { name: "Ask a question" });

async function acceptNotice(page: Page) {
  const notice = page.getByRole("dialog", { name: NOTICE });
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "Continue" }).click();
  await expect(notice).toBeHidden();
}

/** Fakes the chat stream and keeps what the page sent */
async function fakeChat(page: Page, answer: string) {
  const sent: { mode: string; messages: Turn[] }[] = [];
  await page.route("**/api/chat", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Vercel-AI-Data-Stream": "v1" },
      body:
        `0:${JSON.stringify(answer)}\n` +
        `d:${JSON.stringify({ finishReason: "stop", usage: { promptTokens: 1, completionTokens: 1 } })}\n`,
    });
  });
  return sent;
}

test("a shared link keeps its mode until a question clearly belongs elsewhere", async ({ page }) => {
  const turns: Turn[] = [
    { role: "user", content: "Can I appeal a benefits decision? £50 – naïve?" },
    { role: "assistant", content: "Yes. Ask for a mandatory reconsideration first." },
  ];
  const sent = await fakeChat(page, "Within one month.");
  await page.goto(sharedLink("justice", turns));
  await acceptNotice(page);

  for (const turn of turns) await expect(conversation(page).getByText(turn.content)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Welcome to Public AI" })).toHaveCount(0);

  const ask = async (question: string, answers: number) => {
    await input(page).fill(question);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(conversation(page).getByText("Within one month.")).toHaveCount(answers);
  };
  await ask("How long do I have?", 1);
  await ask("Is that in the news today?", 2);

  expect(sent.map((request) => request.mode)).toEqual(["justice", "bbc"]);
  expect(sent[1].messages.map((m) => m.content)).toEqual([
    ...turns.map((t) => t.content),
    "How long do I have?",
    "Within one month.",
    "Is that in the news today?",
  ]);
});

test("questions in a shared link count towards the limit, and Refresh starts over", async ({ page }) => {
  const turns = Array.from({ length: 10 }, (_, i): Turn[] => [
    { role: "user", content: `Question ${i}` },
    { role: "assistant", content: `Answer ${i}` },
  ]).flat();
  await page.goto(sharedLink("planning", turns));
  await acceptNotice(page);

  await expect(input(page)).toBeDisabled();
  await page.getByText("Refresh", { exact: true }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Welcome to Public AI" })).toBeVisible();
  await expect(input(page)).toBeEnabled();
});

test("a broken shared link opens an empty chat", async ({ page }) => {
  await page.goto("/?c=not-a-conversation");
  await acceptNotice(page);
  await expect(page.getByRole("heading", { name: "Welcome to Public AI" })).toBeVisible();
  await expect(input(page)).toBeEnabled();
});

test("the research notice holds the page still, then stays away after Continue", async ({ page }) => {
  await page.goto("/");
  const notice = page.getByRole("dialog", { name: NOTICE });
  await expect(notice).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("overflow", "hidden");
  await acceptNotice(page);
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Welcome to Public AI" })).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test("the mode follows the words of the first question", async ({ page }) => {
  const sent = await fakeChat(page, "Look at the council's website.");
  await page.goto("/");
  await acceptNotice(page);
  await input(page).fill("What is on the news?");
  await input(page).fill("How do I object to a loft conversion?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(conversation(page).getByText("Look at the council's website.")).toBeVisible();
  expect(sent[0].mode).toBe("planning");
});

const copyButton = (page: Page) =>
  page.getByRole("button", { name: "Copy link to this conversation" });
const SHARED = "This conversation was shared with you. Its text could have been edited";
const BROKEN = "This link is damaged or incomplete";

/** Keeps what the page copies, or refuses to copy as a browser without permission does */
const fakeClipboard = (page: Page, allowed = true) =>
  page.addInitScript((isAllowed) => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text: string) => {
          if (!isAllowed) throw new DOMException("Refused", "NotAllowedError");
          document.documentElement.dataset.copied = text;
        },
      },
    });
  }, allowed);
const copiedLink = (page: Page) =>
  page.evaluate(() => document.documentElement.dataset.copied ?? "");

async function askQuestion(page: Page, question: string) {
  await input(page).fill(question);
  await page.getByRole("button", { name: "Send", exact: true }).click();
}

test("the copied link opens the same conversation and mode", async ({ page, context }) => {
  const question = "How do I object to a loft conversion? £50 – naïve 🏠";
  const answer = "Write to the **council**.\n\n1. Say why ☂";
  await fakeClipboard(page);
  await fakeChat(page, answer);
  await page.goto("/");
  await acceptNotice(page);
  await expect(copyButton(page)).toHaveCount(0);
  await askQuestion(page, question);

  await expect(copyButton(page)).toBeEnabled();
  await expect(copyButton(page)).toHaveAccessibleDescription(
    "The link holds the whole conversation, so anyone with it can read it."
  );
  await expect(page.getByText(SHARED)).toHaveCount(0);
  await copyButton(page).click();
  await expect(page.getByText("Link copied.")).toBeVisible();
  const link = await copiedLink(page);
  expect(link).toMatch(/^http:\/\/localhost:3000\/#c=[\w-]+$/);

  const other = await context.newPage();
  const sent = await fakeChat(other, "Within 21 days.");
  await other.goto(link);
  await expect(other.getByText(SHARED)).toBeVisible();
  await expect(conversation(other).getByText(question)).toBeVisible();
  await expect(conversation(other).locator("strong")).toHaveText("council");
  await askQuestion(other, "How long do I have?");
  await expect(conversation(other).getByText("Within 21 days.")).toBeVisible();
  expect(sent[0].mode).toBe("planning");
  expect(sent[0].messages.map((m) => m.content)).toEqual([question, answer, "How long do I have?"]);

  await other.getByRole("button", { name: "New chat" }).click();
  await expect(other.getByText(SHARED)).toHaveCount(0);
  await expect(copyButton(other)).toHaveCount(0);
});

test("questions whose answers broke off are left out of the link, and so are their modes", async ({
  page,
}) => {
  const broken = `0:"Half an ans"\n3:"An error occurred."\n`;
  const whole = (text: string) =>
    `0:${JSON.stringify(text)}\nd:{"finishReason":"stop","usage":{"promptTokens":1,"completionTokens":1}}\n`;
  const answers = [whole("First answer"), broken, whole("Third answer"), broken, whole("Fourth answer")];
  await fakeClipboard(page);
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Vercel-AI-Data-Stream": "v1" },
      body: answers.shift(),
    })
  );
  const label = (on: Page) => on.locator("#chat-form").getByRole("status");
  /** Copies the link, and checks what opens from it in a page of its own */
  const checkLink = async (mode: string, texts: string[]) => {
    await copyButton(page).click();
    await expect(page.getByText("Link copied.")).toBeVisible();
    const other = await page.context().newPage();
    await other.goto(await copiedLink(page));
    await expect(label(other)).toHaveText(`Answering: ${mode}`);
    await expect(conversation(other).locator(".items-end, .items-start")).toHaveText(texts);
    await other.close();
  };
  const tribunal = ["How do I appeal to a tribunal?", "First answer"];
  const flats = ["How do I object to a planning application?", "Third answer"];

  await page.goto("/");
  await acceptNotice(page);
  await askQuestion(page, tribunal[0]);
  await expect(conversation(page).getByText("First answer")).toBeVisible();

  // Fails, after moving the chat to another mode
  await askQuestion(page, "What is the BBC news today?");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(label(page)).toHaveText("Answering: News Companion");
  await checkLink("Justice Guide", tribunal);

  // The half answer stays in the chat when the visitor asks something else
  await askQuestion(page, flats[0]);
  await expect(conversation(page).getByText("Third answer")).toBeVisible();
  await expect(conversation(page).getByText("Half an ans")).toBeVisible();
  await checkLink("Planning Assistant", [...tribunal, ...flats]);

  // Answered on the second try
  await askQuestion(page, "What is on the BBC news now?");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(conversation(page).getByText("Fourth answer")).toBeVisible();
  await checkLink("News Companion", [
    ...tribunal,
    ...flats,
    "What is on the BBC news now?",
    "Fourth answer",
  ]);
});

test("a conversation too long for a link says so and copies nothing", async ({ page }) => {
  await fakeClipboard(page);
  // Text that doesn't repeat, so that it hardly gets shorter when packed
  let seed = 1;
  const words = Array.from({ length: 4000 }, () => {
    seed = (seed * 48271) % 2147483647;
    return seed.toString(36);
  });
  await fakeChat(page, words.join(" "));
  await page.goto("/");
  await acceptNotice(page);
  await askQuestion(page, "What is on the news?");
  await copyButton(page).click();
  await expect(page.getByText("This conversation is too long for a link.")).toBeVisible();
  expect(await copiedLink(page)).toBe("");
});

test("when copying is refused, the link is shown to copy by hand", async ({ page }) => {
  await fakeClipboard(page, false);
  await fakeChat(page, "An answer.");
  await page.goto("/");
  await acceptNotice(page);
  await askQuestion(page, "What is on the news?");
  await copyButton(page).click();
  await expect(page.getByLabel("Copy the link from here")).toHaveValue(/\/#c=[\w-]+$/);
  await expect(page.getByText("Link copied.")).toHaveCount(0);
});

const turn = { role: "user", content: "A question" };
const brokenLinks: Record<string, string> = {
  "messages isn't a list": packedLink({ mode: "bbc", messages: "text" }),
  "messages is a number": packedLink({ mode: "bbc", messages: 5 }),
  "an entry is null": packedLink({ mode: "bbc", messages: [turn, null] }),
  "content isn't text": packedLink({ mode: "bbc", messages: [{ role: "user", content: { a: 1 } }] }),
  "an unknown role": packedLink({ mode: "bbc", messages: [turn, { role: "system", content: "x" }] }),
  "an unknown mode": packedLink({ mode: "toString", messages: [turn] }),
  "no messages": packedLink({ mode: "bbc", messages: [] }),
  "nothing inside": packedLink(null),
  "far too much text": packedLink({
    mode: "bbc",
    messages: [turn, { role: "assistant", content: "a".repeat(5_000_000) }],
  }),
  "a link cut short": sharedLink("bbc", [
    { role: "user", content: "A question" },
    { role: "assistant", content: "An answer that was cut off on the way" },
  ]).slice(0, -30),
};

test("damaged and hand-made links open an empty chat that says so", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await acceptNotice(page);
  const both = Object.entries(brokenLinks).flatMap(([what, link]) => [
    [`${what}, in an older link`, link],
    [`${what}, in a new link`, newKind(link)],
  ]);
  for (const [what, link] of both) {
    await test.step(what, async () => {
      // Two new links in a row would only change the part after the `#`
      await page.goto("/privacy");
      await page.goto(link);
      await expect(page.getByText(BROKEN)).toBeVisible();
      await expect(page.getByRole("heading", { name: "Welcome to Public AI" })).toBeVisible();
      await expect(input(page)).toBeEnabled();
    });
  }
  expect(errors).toEqual([]);
});

test("the footer links to the privacy page, and the conversation stays open", async ({ page, context }) => {
  await page.goto("/");
  await acceptNotice(page);
  const opened = context.waitForEvent("page");
  await page.locator("footer").getByRole("link", { name: "What happens to your question" }).click();
  const privacy = await opened;
  await expect(privacy).toHaveURL("/privacy");
  await expect(
    privacy.getByRole("heading", { level: 1, name: "What happens to your question" })
  ).toBeVisible();
  await expect(page).toHaveURL("/");
});

const tribunal: Turn[] = [
  { role: "user", content: "How do I appeal to a tribunal?" },
  { role: "assistant", content: "Use the form on GOV.UK." },
];
const flats: Turn[] = [
  { role: "user", content: "How do I object to flats?" },
  { role: "assistant", content: "Write to the council." },
];
const answeredBy = (page: Page) => page.locator("#chat-form").getByRole("status");
const welcome = (page: Page) => page.getByRole("heading", { name: "Welcome to Public AI" });

async function expectChat(page: Page, turns: Turn[], label: string) {
  await expect(conversation(page).locator(".items-end, .items-start")).toHaveText(
    turns.map((t) => t.content)
  );
  await expect(answeredBy(page)).toHaveText(`Answering: ${label}`);
}

/** Goes to an address the way the site's own links do, without loading a new page */
const followSiteLink = (page: Page, link: string) =>
  page.evaluate((to) => {
    const { next } = window as unknown as { next: { router: { push(to: string): void } } };
    next.router.push(to);
  }, link);

/** Goes to an address after a `#`, as pasting a new link over the open page does */
const changeHash = (page: Page, link: string) =>
  page.evaluate((to) => {
    window.location.hash = to.slice(to.indexOf("#"));
  }, link);

for (const [kind, link] of [
  ["new", newKind(sharedLink("justice", tribunal))],
  ["older", sharedLink("justice", tribunal)],
]) {
  test(`a link of the ${kind} kind opens from another page of the site`, async ({ page }) => {
    await page.goto("/");
    await acceptNotice(page);
    await page.goto("/privacy");
    await page.evaluate(() => (document.documentElement.dataset.samePage = "yes"));
    await followSiteLink(page, link);
    await expectChat(page, tribunal, "Justice Guide");
    await expect(page.getByText(SHARED)).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-same-page", "yes");

    await page.goBack();
    await expect(page).toHaveURL("/privacy");
    await page.goForward();
    await expectChat(page, tribunal, "Justice Guide");
  });

  test(`back and forward between an empty chat and a link of the ${kind} kind`, async ({ page }) => {
    await page.goto("/");
    await acceptNotice(page);
    await followSiteLink(page, "/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("What happens to your question");
    await followSiteLink(page, "/");
    await expect(page).toHaveURL("/");
    await expect(welcome(page)).toBeVisible();
    await page.goto(link);
    await expectChat(page, tribunal, "Justice Guide");
    await page.goBack();
    await expect(welcome(page)).toBeVisible();
    await expect(page.getByText(SHARED)).toHaveCount(0);
    await page.goForward();
    await expectChat(page, tribunal, "Justice Guide");
  });
}

test("a new link pasted over an open chat replaces it, and back and forward follow", async ({
  page,
}) => {
  await page.goto("/");
  await acceptNotice(page);
  await changeHash(page, newKind(sharedLink("justice", tribunal)));
  await expectChat(page, tribunal, "Justice Guide");
  await changeHash(page, newKind(sharedLink("planning", flats)));
  await expectChat(page, flats, "Planning Assistant");
  await page.goBack();
  await expectChat(page, tribunal, "Justice Guide");
  await page.goBack();
  await expect(welcome(page)).toBeVisible();
  await expect(answeredBy(page)).not.toContainText("Answering");
  await page.goForward();
  await expectChat(page, tribunal, "Justice Guide");
});

test("going back to a part of the page from a shared chat shows the empty chat", async ({ page }) => {
  await page.goto("/");
  await acceptNotice(page);
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("link", { name: "Trust", exact: true }).click();
  await expect(page).toHaveURL("/#trust");
  await changeHash(page, newKind(sharedLink("justice", tribunal)));
  await expectChat(page, tribunal, "Justice Guide");
  await page.goBack();
  await expect(page).toHaveURL("/#trust");
  await expect(welcome(page)).toBeVisible();
  await expect(page.getByText(SHARED)).toHaveCount(0);
});

test("moving around the page keeps the chat, and reloading keeps a shared one", async ({ page }) => {
  await fakeChat(page, "Within 21 days.");
  const moveTo = async (part: string) => {
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("link", { name: part, exact: true }).click();
    await expect(page.locator(`#${part.toLowerCase()}`)).toBeInViewport();
  };
  await page.goto("/");
  await acceptNotice(page);
  await askQuestion(page, "How long do I have?");
  await expect(conversation(page).getByText("Within 21 days.")).toBeVisible();
  await moveTo("Trust");
  await expect(page).toHaveURL("/#trust");
  await expect(conversation(page).getByText("Within 21 days.")).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/");
  await expect(conversation(page).getByText("Within 21 days.")).toBeVisible();

  await changeHash(page, newKind(sharedLink("justice", tribunal)));
  await expectChat(page, tribunal, "Justice Guide");
  await moveTo("Technology");
  await expect(page).toHaveURL(/\/#c=/);
  await expectChat(page, tribunal, "Justice Guide");
  await page.reload();
  await expectChat(page, tribunal, "Justice Guide");
});

/** Stands between the browser and the site, and keeps everything the site is sent */
async function recordingSite(target: string) {
  const received: string[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      received.push(`${req.method} ${req.url}\n${req.rawHeaders.join("\n")}\n${body}`);
      const { hostname, port } = new URL(target);
      const onward = http.request(
        { hostname, port, path: req.url, method: req.method, headers: req.headers },
        (answer) => {
          res.writeHead(answer.statusCode ?? 502, answer.headers);
          answer.pipe(res);
        }
      );
      onward.on("error", () => res.destroy());
      onward.end(body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
  return {
    origin: `http://localhost:${(server.address() as AddressInfo).port}`,
    received,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

test("opening a new link sends the host none of the conversation", async ({
  page,
  browser,
  baseURL,
}) => {
  const site = await recordingSite(baseURL!);
  try {
    const old = sharedLink("justice", tribunal);
    const link = newKind(old);
    const packed = decodeURIComponent(old.slice("/?c=".length));
    /** The conversation in any form it could travel in, short enough to catch part of one */
    const traces = [
      packed.slice(0, 24),
      encodeURIComponent(packed).slice(0, 24),
      ...tribunal.flatMap((t) => [t.content, encodeURIComponent(t.content)]),
    ];
    const leaks = () => site.received.filter((sent) => traces.some((trace) => sent.includes(trace)));

    await page.goto(site.origin);
    await acceptNotice(page);
    await page.goto(`${site.origin}/privacy`);
    site.received.length = 0;

    // Loaded fresh, reloaded, then left and opened again by the site's own links
    await page.goto(site.origin + link);
    await expectChat(page, tribunal, "Justice Guide");
    await page.reload();
    await expectChat(page, tribunal, "Justice Guide");
    await followSiteLink(page, "/privacy");
    await expect(page).toHaveURL(`${site.origin}/privacy`);
    await followSiteLink(page, link);
    await expectChat(page, tribunal, "Justice Guide");
    await page.waitForLoadState("networkidle");
    expect(site.received.length).toBeGreaterThan(3);
    expect(leaks()).toEqual([]);

    // The older kind does send it, as the privacy page says, which also shows that this test can tell.
    // In a new browser, because a file it already has is not asked for again.
    const fresh = await browser.newContext();
    const other = await fresh.newPage();
    await other.goto(site.origin + old);
    await expectChat(other, tribunal, "Justice Guide");
    await fresh.close();
    const sent = leaks();
    expect(sent.some((request) => request.startsWith("GET /?c="))).toBe(true);
    expect(sent.some((request) => !request.startsWith("GET /?c="))).toBe(true);
  } finally {
    site.close();
  }
});
