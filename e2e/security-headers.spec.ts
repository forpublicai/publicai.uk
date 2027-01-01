import { expect, test, type APIResponse } from "@playwright/test";

function expectSecurityHeaders(response: APIResponse) {
  const headers = response.headers();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toBe("camera=(), microphone=(self), geolocation=()");
  expect(headers["content-security-policy"].split("; ")).toEqual([
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "script-src 'self' 'unsafe-inline'",
  ]);
  expect(headers["x-powered-by"]).toBeUndefined();
}

for (const path of ["/", "/demo", "/sign-in", "/subscribe", "/privacy", "/opengraph-image.png", "/no-such-page"]) {
  test(`${path} sends the security headers`, async ({ request }) => {
    expectSecurityHeaders(await request.get(path, { maxRedirects: 0 }));
  });
}

test("the chat route sends the security headers", async ({ request }) => {
  const response = await request.post("/api/chat", { data: { mode: "nope", messages: [] } });
  expect(response.status()).toBe(400);
  expectSecurityHeaders(response);
});

test("the script policy leaves the site working and blocks scripts from other sites", async ({ page }) => {
  const blocked: string[] = [];
  await page.exposeFunction("reportBlocked", (uri: string) => blocked.push(uri));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { reportBlocked: (uri: string) => void }).reportBlocked(event.blockedURI);
    });
  });

  await page.goto("/");
  const notice = page.getByRole("dialog", { name: "Research demo" });
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "Continue" }).click();
  await expect(notice).toBeHidden();
  expect(blocked).toEqual([]);

  await page.evaluate(() => {
    const script = document.createElement("script");
    script.src = "https://example.com/other-site.js";
    document.head.append(script);
  });
  await expect.poll(() => blocked).toEqual(["https://example.com/other-site.js"]);
});
