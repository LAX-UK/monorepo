import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: /shoot\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 20 * 60_000,
  reporter: [["list"]],
  outputDir: process.env.PERF_TEST_RESULTS ?? "/tmp/perf-test-results",
});
