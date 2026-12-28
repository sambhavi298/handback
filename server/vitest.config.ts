import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: { NODE_ENV: "test", LOG_LEVEL: "silent", PHOTO_DIR: "./.data/test-photos" },
    globalSetup: "./test/global-setup.ts",
    setupFiles: "./test/own-database.ts",
    // Four test files run side by side, each worker with its own database.
    maxWorkers: 4,
    testTimeout: 15_000,
  },
});
