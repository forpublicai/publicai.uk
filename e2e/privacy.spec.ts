import { expect, test, type Page } from "@playwright/test";

const COOKIE = "publicai_demo_consent_v1";

async function acceptNotice(page: Page) {
  const notice = page.getByRole("dialog", { name: "Research demo" });
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "Continue" }).click();
  await expect(notice).toBeHidden();
}

test("the privacy page says where a question goes and what not to type", async ({ page }) => {
  const response = await page.goto("/privacy");
  expect(response?.status()).toBe(200);

  await expect(
    page.getByRole("heading", { level: 1, name: "What happens to your question" })
  ).toBeVisible();
  await expect(page.getByText("It is not a legal privacy notice.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Please leave out names and case details" })
  ).toBeVisible();

  const places = page.getByRole("main").getByRole("listitem");
  for (const place of [
    "Vercel hosts this site",
    "Anthropic runs the Claude model that writes the answer.",
    "GOV.UK and legislation.gov.uk receive search words",
    "BBC News is not sent your search words",
  ]) {
    await expect(places.filter({ hasText: place })).toBeVisible();
  }

  // What these say is checked in shared-link.spec.ts
  await expect(places.filter({ hasText: /^Shared links\./ })).toContainText(
    "opening the link does not send the conversation to Vercel"
  );
  await expect(places.filter({ hasText: /^Older shared links\./ })).toContainText(
    "the conversation goes to Vercel each time one is opened or reloaded"
  );

  const main = page.getByRole("main");
  await expect(main).toContainText("and to the company that runs the AI model.");
  await expect(main).toContainText("Anthropic has its own rules on how long it keeps what it is sent.");
  await expect(
    main.getByRole("link", { name: "Anthropic's page on how long it stores data" })
  ).toHaveAttribute("href", /^https:\/\/privacy\.claude\.com\//);

  await expect(main).toContainText("Public AI Labs runs this site.");
  await expect(main.locator("address")).toContainText("Metagov, Inc.");
  await expect(main.getByRole("link", { name: "hello@publicai.co" })).toHaveAttribute(
    "href",
    "mailto:hello@publicai.co"
  );

  await page.getByRole("link", { name: "Go to the demo" }).click();
  await expect(page).toHaveURL("/");
});

// The page makes these claims about the browser, so they are checked against the real site.
test("the site sets one cookie, only after Continue, and sends nothing while typing", async ({
  page,
  context,
}) => {
  const chatRequests: string[] = [];
  await page.route("**/api/chat", async (route) => {
    chatRequests.push(route.request().url());
    await route.abort();
  });

  await page.goto("/");
  await expect(page.getByRole("dialog", { name: "Research demo" })).toBeVisible();
  expect(await context.cookies()).toEqual([]);

  await acceptNotice(page);
  const cookies = await context.cookies();
  expect(cookies.map(({ name, value }) => ({ name, value }))).toEqual([{ name: COOKIE, value: "1" }]);
  const days = (cookies[0].expires - Date.now() / 1000) / (24 * 60 * 60);
  expect(Math.round(days)).toBe(365);

  await page.getByRole("textbox", { name: "Ask a question" }).pressSequentially("What is a hearing?");
  expect(chatRequests).toEqual([]);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect.poll(() => chatRequests.length).toBe(1);
});

test("the privacy page fits a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/privacy");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
