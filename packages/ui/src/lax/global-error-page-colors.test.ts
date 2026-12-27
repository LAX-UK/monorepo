import { describe, expect, it } from "vitest";
import { GLOBAL_ERROR_PAGE_COLORS } from "./global-error-page-colors.js";

describe("GLOBAL_ERROR_PAGE_COLORS", () => {
  it("defines the same roles in light and dark", () => {
    expect(Object.keys(GLOBAL_ERROR_PAGE_COLORS.dark).sort()).toEqual(
      Object.keys(GLOBAL_ERROR_PAGE_COLORS.light).sort(),
    );
  });

  it("puts a light page under dark text and a dark page under light text", () => {
    expect(GLOBAL_ERROR_PAGE_COLORS.light.page).toBe("#ffffff");
    expect(GLOBAL_ERROR_PAGE_COLORS.dark.page).not.toBe(GLOBAL_ERROR_PAGE_COLORS.light.page);
    expect(GLOBAL_ERROR_PAGE_COLORS.light.fg).not.toBe(GLOBAL_ERROR_PAGE_COLORS.dark.fg);
  });
});
