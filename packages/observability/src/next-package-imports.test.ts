import { describe, expect, it } from "vitest";
import { OPTIMIZED_PACKAGE_IMPORTS, optimizedPackageImports } from "./next-package-imports";

describe("optimizedPackageImports", () => {
  it("returns each app's list in order", () => {
    expect(optimizedPackageImports("shop")).toEqual([
      "@auction/ui",
      "@auction/ui/lax",
      "@auction/marketing-ui",
    ]);
    expect(optimizedPackageImports("shop-admin")).toEqual(["@auction/ui", "@auction/staff-ui"]);
  });

  it("returns a copy, so a config cannot change the shared list", () => {
    const list = optimizedPackageImports("web");
    list.push("extra");
    expect(OPTIMIZED_PACKAGE_IMPORTS.web).not.toContain("extra");
  });

  it("lists no package twice in an app", () => {
    for (const list of Object.values(OPTIMIZED_PACKAGE_IMPORTS)) {
      expect(new Set(list).size).toBe(list.length);
    }
  });
});
