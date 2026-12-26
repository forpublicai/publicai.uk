import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";
import { answeringModelFromEnv } from "../src/lib/chat-model";

const VARIABLES = [
  "ANTHROPIC_API_KEY",
  "CHAT_PROVIDER",
  "CHAT_BASE_URL",
  "CHAT_MODEL",
  "CHAT_MODEL_NAME",
  "CHAT_RUN_BY",
  "CHAT_API_KEY",
];

const OPEN_MODEL = {
  CHAT_PROVIDER: "openai-compatible",
  CHAT_BASE_URL: "https://models.example.org/v1",
  CHAT_MODEL: "example-lab/example-70b",
  CHAT_API_KEY: "not-a-real-key",
};

test.describe("the name from the settings", () => {
  const realEnv = Object.fromEntries(VARIABLES.map((name) => [name, process.env[name]]));
  test.beforeEach(() => {
    for (const name of VARIABLES) delete process.env[name];
  });
  test.afterEach(() => {
    for (const name of VARIABLES) {
      if (realEnv[name] === undefined) delete process.env[name];
      else process.env[name] = realEnv[name];
    }
  });

  const cases: [name: string, env: Record<string, string>, model: string, runBy: string | null][] = [
    ["nothing set", {}, "a Claude model", "Anthropic"],
    ["another Claude model", { CHAT_MODEL: "claude-example" }, "a Claude model", "Anthropic"],
    [
      "Anthropic's format at another address",
      { CHAT_BASE_URL: "https://models.example.org/v1", CHAT_MODEL: "another-model" },
      "another-model",
      null,
    ],
    ["an open model with no name given", OPEN_MODEL, "example-70b", null],
    [
      "an open model with its name and host",
      { ...OPEN_MODEL, CHAT_MODEL_NAME: "Example 70B", CHAT_RUN_BY: "Example Host" },
      "Example 70B",
      "Example Host",
    ],
    [
      "an address in place of the names",
      {
        ...OPEN_MODEL,
        CHAT_MODEL: "https://models.example.org/v1/example",
        CHAT_MODEL_NAME: "models.example.org",
        CHAT_RUN_BY: "https://elsewhere.example.org",
      },
      "an AI model",
      null,
    ],
    [
      "the address in capitals in place of the names",
      { ...OPEN_MODEL, CHAT_MODEL_NAME: "Models.Example.org", CHAT_RUN_BY: "MODELS.EXAMPLE.ORG" },
      "example-70b",
      null,
    ],
    [
      "a key in place of the names",
      { ...OPEN_MODEL, CHAT_MODEL: "not-a-real-key", CHAT_RUN_BY: "key not-a-real-key" },
      "an AI model",
      null,
    ],
    [
      "a short stand-in key that is part of the name",
      { ...OPEN_MODEL, CHAT_API_KEY: "example" },
      "example-70b",
      null,
    ],
  ];
  for (const [name, env, model, runBy] of cases) {
    test(name, () => {
      Object.assign(process.env, env);
      expect(answeringModelFromEnv()).toEqual({ name: model, runBy });
    });
  }
});

async function openHome(page: Page, url: string) {
  const response = await page.goto(url);
  const notice = page.getByRole("dialog", { name: "Research demo" });
  await notice.getByRole("checkbox").check();
  await notice.getByRole("button", { name: "Continue" }).click();
  await expect(notice).toBeHidden();
  return (await response!.text()) + (await page.content());
}

const technology = (page: Page) => page.locator("#technology");

async function openTechnologyStep(page: Page) {
  await technology(page).getByRole("button", { name: "View this section in the demo tour" }).click();
}

test("with nothing set, the page says what it always has", async ({ page }) => {
  await openHome(page, "/");
  await expect(
    page.getByText("Questions are answered by a Claude model through Anthropic's API.")
  ).toBeVisible();
  await expect(technology(page)).toContainText(
    "In this prototype, answers are written by a Claude model, called through Anthropic's API."
  );
  await expect(technology(page)).toContainText(
    "A Claude model writes the answers. The tools around it look things up in BBC News's public feed, GOV.UK and legislation.gov.uk."
  );
  await expect(technology(page)).toContainText(
    "Using Anthropic's API does not imply a partnership with Anthropic or its endorsement of this prototype."
  );
  await openTechnologyStep(page);
  await expect(
    page.getByText(
      "Answers are written by a Claude model, called through Anthropic's API, using what the tools find in public UK sources."
    )
  ).toBeVisible();
});

test.describe("an open model", () => {
  let site: ChildProcess | undefined;

  /** The same build as the other tests use, started with other settings */
  async function startSite(names: Record<string, string>) {
    const port = await new Promise<number>((resolve) => {
      const probe = createServer().listen(0, () => {
        const { port } = probe.address() as AddressInfo;
        probe.close(() => resolve(port));
      });
    });
    const env = { ...process.env };
    for (const name of VARIABLES) delete env[name];
    site = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
      env: { ...env, ...OPEN_MODEL, ...names },
      stdio: "ignore",
    });
    const url = `http://localhost:${port}/`;
    await expect
      .poll(() => fetch(url).then((r) => r.status, () => 0), { timeout: 20_000 })
      .toBe(200);
    return url;
  }

  test.afterEach(() => {
    site?.kill();
    site = undefined;
  });

  test("is named everywhere, with no address or key", async ({ page }) => {
    const url = await startSite({ CHAT_MODEL_NAME: "Example 70B", CHAT_RUN_BY: "Example Host" });
    const html = await openHome(page, url);
    for (const secret of ["not-a-real-key", "models.example.org"]) expect(html).not.toContain(secret);

    await expect(
      page.getByText("Questions are answered by Example 70B through Example Host's API.")
    ).toBeVisible();
    await expect(technology(page)).toContainText(
      "answers are written by Example 70B, called through Example Host's API."
    );
    await expect(technology(page)).toContainText("Example 70B writes the answers.");
    await expect(technology(page)).toContainText("a partnership with Example Host or its endorsement");
    await openTechnologyStep(page);
    await expect(
      page.getByText("written by Example 70B, called through Example Host's API, using what")
    ).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/claude|anthropic/i);
  });

  test("leaves out who runs it when the settings don't say", async ({ page }) => {
    await openHome(page, await startSite({}));
    await expect(page.getByText("Questions are answered by example-70b.")).toBeVisible();
    await expect(technology(page)).toContainText("answers are written by example-70b.");
    await expect(technology(page)).not.toContainText("does not imply a partnership");
    await openTechnologyStep(page);
    await expect(page.getByText("written by example-70b using what the tools find")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/claude|anthropic/i);
  });

  test("is named on the privacy page, with nothing that is true only of Anthropic", async ({ page }) => {
    const url = await startSite({ CHAT_MODEL_NAME: "Example 70B", CHAT_RUN_BY: "Example Host" });
    const response = await page.goto(`${url}privacy`);
    const html = (await response!.text()) + (await page.content());
    for (const secret of ["not-a-real-key", "models.example.org"]) expect(html).not.toContain(secret);
    expect(html).not.toMatch(/claude|anthropic/i);

    const main = page.getByRole("main");
    await expect(main).toContainText("to whoever runs the AI model.");
    await expect(main.getByRole("listitem").filter({ hasText: "Example Host" })).toContainText(
      "Example Host runs Example 70B, the model that writes the answer."
    );
    await expect(main).toContainText(
      "Example Host may have its own rules on how long it keeps what it is sent. This page does not know what they are"
    );
  });

  test("leaves the privacy page saying so when the settings don't name a host", async ({ page }) => {
    const response = await page.goto(`${await startSite({})}privacy`);
    expect((await response!.text()) + (await page.content())).not.toMatch(/claude|anthropic/i);

    const main = page.getByRole("main");
    await expect(main.getByRole("listitem").filter({ hasText: "cannot name" })).toContainText(
      "A service this page cannot name runs example-70b, the model that writes the answer."
    );
    await expect(main).toContainText(
      "This site's settings do not say who runs the model. This page cannot tell you how long your question is kept there"
    );
  });

  test("run by Anthropic keeps Anthropic's own page, however its name is typed", async ({ page }) => {
    await page.goto(`${await startSite({ CHAT_RUN_BY: "anthropic" })}privacy`);
    await expect(
      page.getByRole("link", { name: "Anthropic's page on how long it stores data" })
    ).toBeVisible();
  });
});
