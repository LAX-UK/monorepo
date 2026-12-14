import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CLIENT_KIT_REVIEW_PATH } from "./client-kit-review";

const KIT_DIR = join(process.cwd(), "src/app", CLIENT_KIT_REVIEW_PATH);

describe("client kit review page", () => {
  it("is at /dev/kit", () => {
    expect(CLIENT_KIT_REVIEW_PATH).toBe("/dev/kit");
  });

  it("is a kit-only page, so a production build has no such route", () => {
    expect(existsSync(join(KIT_DIR, "page.kit.tsx"))).toBe(true);
    expect(existsSync(join(KIT_DIR, "page.tsx"))).toBe(false);
  });
});
