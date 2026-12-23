import { defineConfig, devices } from "@playwright/test";

/** Tests the committed build, ../dist, in a real browser. Run `npm run build` first
 * after changing src/. */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // A test that passes only now and then hides a defect.
  retries: 0,
  reporter: "list",
  use: {
    ...devices["Desktop Chrome"],
    viewport: { width: 1360, height: 900 },
    // Locally the installed Chrome, with a fresh profile. In CI, Playwright's Chromium.
    channel: process.env.CI ? undefined : "chrome",
  },
});
