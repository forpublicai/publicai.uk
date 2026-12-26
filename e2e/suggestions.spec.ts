import { expect, test, type Page } from "@playwright/test";

const LICENCE_FEE = "What's happening with the BBC licence fee right now?";
const LOFT = "What does 'permitted development' mean for my loft conversion?";

const pane = (page: Page) => page.locator("#demo-in-chat");
const source = (page: Page, name: RegExp) => pane(page).getByRole("button", { name });
const questions = (page: Page, label: string) =>
  pane(page).getByRole("list", { name: `Suggested questions for ${label}` });
const chatBox = (page: Page) => page.getByRole("textbox", { name: "Ask a question" }).first();

async function openSite(page: Page) {
  await page.goto("/");
  const notice = page.getByRole("dialog", { name: "Research demo" });
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "Continue" }).click();
  await expect(notice).toBeHidden();
}

test("a mouse click opens and closes a source's questions", async ({ page }) => {
  await openSite(page);
  const bbc = source(page, /^BBC News feed/);
  const govuk = source(page, /^GOV\.UK/);
  await expect(pane(page).getByText("Open a source for questions to ask.")).toBeVisible();

  // Passing over the row changes nothing: only the button opens it
  await bbc.hover();
  await expect(bbc).toHaveAttribute("aria-expanded", "false");
  await expect(questions(page, "BBC News feed")).toBeHidden();

  await bbc.click();
  await expect(bbc).toHaveAttribute("aria-expanded", "true");
  await expect(questions(page, "BBC News feed")).toBeVisible();
  await bbc.click();
  await expect(bbc).toHaveAttribute("aria-expanded", "false");
  await expect(questions(page, "BBC News feed")).toBeHidden();

  // Opening one source closes the other
  await bbc.click();
  await govuk.click();
  await expect(bbc).toHaveAttribute("aria-expanded", "false");
  await expect(questions(page, "BBC News feed")).toBeHidden();
  await questions(page, "GOV.UK").getByRole("button", { name: "Permitted dev" }).click();
  await expect(chatBox(page)).toHaveValue(LOFT);
  await expect(chatBox(page)).toBeFocused();
  await expect(questions(page, "GOV.UK")).toBeHidden();
});

test("the keyboard opens, closes and picks a question", async ({ page }) => {
  await openSite(page);
  const bbc = source(page, /^BBC News feed/);
  const list = questions(page, "BBC News feed");
  const first = list.getByRole("button", { name: "Licence fee" });

  await bbc.focus();
  // While it is closed, Tab skips the hidden questions
  await page.keyboard.press("Tab");
  await expect(source(page, /^GOV\.UK/)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(bbc).toBeFocused();

  for (const key of ["Enter", "Space"]) {
    await page.keyboard.press(key);
    await expect(bbc).toHaveAttribute("aria-expanded", "true");
    await expect(list).toBeVisible();
    await page.keyboard.press(key);
    await expect(bbc).toHaveAttribute("aria-expanded", "false");
    await expect(list).toBeHidden();
  }

  // Escape closes it from the button and from inside the list
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(bbc).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(bbc).toHaveAttribute("aria-expanded", "false");
  await expect(list).toBeHidden();
  await expect(bbc).toBeFocused();

  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(chatBox(page)).toHaveValue(LICENCE_FEE);
  await expect(chatBox(page)).toBeFocused();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  test("a tap opens, closes and picks a question", async ({ page }) => {
    await openSite(page);
    const names = [/^BBC News feed/, /^GOV\.UK/, /^legislation\.gov\.uk/];
    const labels = ["BBC News feed", "GOV.UK", "legislation.gov.uk"];

    for (const [i, name] of names.entries()) {
      const button = source(page, name);
      const list = questions(page, labels[i]);
      await button.tap();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await expect(list).toBeVisible();

      // DESIGN.md: touch targets are at least 44 by 44, and all of it fits on the screen
      for (const target of [button, ...(await list.getByRole("button").all())]) {
        const box = (await target.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(360);
      }

      await button.tap();
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await expect(list).toBeHidden();
    }

    await source(page, names[0]).tap();
    await questions(page, labels[0]).getByRole("button", { name: "Licence fee" }).tap();
    await expect(chatBox(page)).toHaveValue(LICENCE_FEE);
    await expect(chatBox(page)).toBeInViewport();
  });
});
