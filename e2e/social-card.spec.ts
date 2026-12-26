import { expect, test } from "@playwright/test";

test("a shared link has a title and a large picture that loads", async ({ page, request }) => {
  await page.goto("/");
  const tag = async (name: string) => {
    const meta = page.locator(`meta[property="${name}"], meta[name="${name}"]`);
    await expect(meta, name).toHaveCount(1);
    return (await meta.getAttribute("content")) ?? "";
  };

  expect(await tag("og:title")).toBe("Public AI: a working prototype");
  expect(await tag("twitter:title")).toBe("Public AI: a working prototype");
  expect(await tag("twitter:card")).toBe("summary_large_image");
  expect(await tag("og:image:type")).toBe("image/png");
  expect(await tag("og:image:width")).toBe("1200");
  expect(await tag("og:image:height")).toBe("630");

  for (const network of ["og", "twitter"]) {
    expect(await tag(`${network}:image:alt`)).toContain("prototype");

    // Outside Vercel the address is the live site's. Load the same path from the build under test.
    const address = new URL(await tag(`${network}:image`));
    expect(address.origin).toBe("https://www.publicai.uk");
    const picture = await request.get(address.pathname + address.search);
    expect(picture.status()).toBe(200);
    expect(picture.headers()["content-type"]).toBe("image/png");

    // The first bytes of a PNG hold its signature, then its real width and height.
    const file = await picture.body();
    expect(file.subarray(1, 4).toString()).toBe("PNG");
    expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([1200, 630]);
  }
});
