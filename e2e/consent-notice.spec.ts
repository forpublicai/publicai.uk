import { expect, test, type Page } from "@playwright/test";

const notice = (page: Page) => page.getByRole("dialog", { name: "Research demo" });
const privacyTitle = (page: Page) =>
  page.getByRole("heading", { level: 1, name: "What happens to your question" });
const bodyOverflow = (page: Page) => page.evaluate(() => document.body.style.overflow);

test("a first visit to the privacy page has no notice over it", async ({ page, context }) => {
  // The notice is drawn only once the scripts have run, so wait for them before saying it is absent
  await page.goto("/privacy", { waitUntil: "networkidle" });
  await expect(privacyTitle(page)).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  expect(await bodyOverflow(page)).toBe("");
  expect(await context.cookies()).toEqual([]);

  await page.getByRole("link", { name: "Go to the demo" }).click();
  await expect(page).toHaveURL("/");
  await expect(notice(page)).toBeVisible();
});

test("the notice links to the privacy page and still waits on the home page", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(notice(page)).toBeVisible();
  expect(await bodyOverflow(page)).toBe("hidden");

  await notice(page).getByRole("link", { name: "Read what happens to your question" }).click();
  await expect(page).toHaveURL("/privacy");
  await expect(privacyTitle(page)).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  // The page has to scroll again once the notice is gone
  expect(await bodyOverflow(page)).toBe("");

  // Reading the page is not the same as accepting the notice
  expect(await context.cookies()).toEqual([]);
  await page.goBack();
  await expect(notice(page)).toBeVisible();
  await page.reload();
  await expect(notice(page)).toBeVisible();

  await notice(page).getByRole("checkbox").check();
  await notice(page).getByRole("button", { name: "Continue" }).click();
  await expect(notice(page)).toBeHidden();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Ask a question" })).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});
