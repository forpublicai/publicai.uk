import { defineConfig, devices } from "@playwright/test";

// The tests never call a model or a public API: the chat stream is faked in the browser, and the
// key below only gets the chat route past its "is a key set" check.
export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    env: { ANTHROPIC_API_KEY: "not-a-real-key" },
  },
});
