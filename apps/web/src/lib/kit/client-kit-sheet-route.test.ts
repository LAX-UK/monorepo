import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const CLIENT_SHEET_DIR = join(process.cwd(), "src/app/dev/kit/client");

describe("client kit sheet route", () => {
  it("is a kit-only page at /dev/kit/client, so a production build has no such route", () => {
    expect(existsSync(join(CLIENT_SHEET_DIR, "page.kit.tsx"))).toBe(true);
    expect(existsSync(join(CLIENT_SHEET_DIR, "page.tsx"))).toBe(false);
  });
});
