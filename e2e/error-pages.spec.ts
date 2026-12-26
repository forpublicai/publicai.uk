import { expect, test, type Page } from "@playwright/test";

const PROTOTYPE = "This site is a prototype by Public AI, not an official service.";
const DETAIL = "internal detail";

// The crash tests break a browser feature the real site uses, so no crashing route has to ship.
type Breakable = Window & { broken?: boolean };
const repair = (page: Page) =>
  page.evaluate(() => {
    (window as Breakable).broken = false;
  });

async function acceptNotice(page: Page) {
  await page.context().addCookies([
    { name: "publicai_demo_consent_v1", value: "1", url: "http://localhost:3000" },
  ]);
}

async function expectCrashPage(page: Page) {
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Public AI" })).toBeVisible();
  await expect(page.getByText(PROTOTYPE)).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to the home page" })).toHaveAttribute("href", "/");
  await expect(page.locator("body")).not.toContainText(DETAIL);
}

test("a wrong address says it wasn't found, answers 404 and links home", async ({ page }) => {
  await acceptNotice(page);
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);

  await expect(page).toHaveTitle("Page not found | Public AI prototype");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Public AI" })).toBeVisible();
  await expect(page.getByText(PROTOTYPE)).toBeVisible();

  await page.getByRole("link", { name: "Go to the home page" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("textbox", { name: "Ask a question" })).toBeVisible();
});

test("a crash in a page hides the details and can be tried again", async ({ page }) => {
  await acceptNotice(page);
  // The home page reads ?c= when it opens.
  await page.addInitScript((detail) => {
    (window as Breakable).broken = true;
    const get = URLSearchParams.prototype.get;
    URLSearchParams.prototype.get = function (name) {
      if (name === "c" && (window as Breakable).broken) throw new Error(detail);
      return get.call(this, name);
    };
  }, DETAIL);
  await page.goto("/");
  await expectCrashPage(page);

  await repair(page);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("textbox", { name: "Ask a question" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toHaveCount(0);
});

test("a crash in the layout hides the details and can be tried again", async ({ page }) => {
  await acceptNotice(page);
  // The research notice, which is part of the layout, reads the cookies.
  await page.addInitScript((detail) => {
    (window as Breakable).broken = true;
    const cookie = Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!;
    Object.defineProperty(document, "cookie", {
      get() {
        if ((window as Breakable).broken) throw new Error(detail);
        return cookie.get!.call(document);
      },
    });
  }, DETAIL);
  await page.goto("/");
  await expectCrashPage(page);
  await expect(page).toHaveTitle("Something went wrong | Public AI prototype");
  // This page replaces the layout, so it has to bring the site's fonts itself.
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toHaveCSS(
    "font-family",
    /Source Serif 4/
  );

  await repair(page);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("textbox", { name: "Ask a question" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toHaveCount(0);
});
