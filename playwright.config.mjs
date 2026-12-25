import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  reporter: "list",
  use: {
    baseURL: "http://localhost:8123",
    locale: "de-DE",
    timezoneId: "Europe/Berlin",
    // Optional: vorhandenen Browser nutzen.
    launchOptions: process.env.CHROMIUM_PFAD ? { executablePath: process.env.CHROMIUM_PFAD } : {},
  },
  webServer: { command: "node werkzeug/vorschau.mjs", url: "http://localhost:8123", reuseExistingServer: false },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "handy", use: { ...devices["Pixel 7"] } },
    // Safari läuft in GitHub mit, weil der Browser nicht überall installiert ist.
    ...(process.env.CI ? [{ name: "iphone", use: { ...devices["iPhone 15"] } }] : []),
  ],
});
