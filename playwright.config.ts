import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  // Two browsers at a time. More would run out of memory on a laptop.
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:3200",
    // On your computer, use the Chrome that is already installed. GitHub downloads its own.
    channel: process.env.CI ? undefined : "chrome",
    trace: "retain-on-failure",
  },
  // Starts the real server with its own fresh database.
  webServer: { command: "node e2e/server.ts", url: "http://localhost:3200/health/ready", timeout: 60_000 },
});
