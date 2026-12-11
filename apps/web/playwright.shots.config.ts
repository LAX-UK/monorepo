import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

const keep = new Set(["setup-staff", "setup-client", "sign-out"]);
export default defineConfig({
  ...base,
  retries: 0,
  workers: 1,
  projects: [
    ...(base.projects ?? []).filter((p) => keep.has(p.name ?? "")),
    {
      name: "shots",
      testMatch: /zz-radius-shots\.spec\.ts/,
      dependencies: ["setup-staff", "setup-client"],
      use: { browserName: "chromium", deviceScaleFactor: 1 },
    },
  ],
});
