import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3040",
    browserName: "chromium",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "shots", testMatch: /zz-radius-shots\.spec\.ts/, dependencies: ["setup"] },
  ],
});
