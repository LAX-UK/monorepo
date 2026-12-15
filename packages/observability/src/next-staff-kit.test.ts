import { describe, expect, it } from "vitest";
import { staffKitPageExtensions, staffKitPagesEnabled } from "./next-staff-kit";

const BASE = ["tsx", "ts", "jsx", "js"];

describe("staffKitPageExtensions", () => {
  it("leaves the defaults alone in a production build", () => {
    expect(staffKitPageExtensions({ NODE_ENV: "production" })).toEqual(BASE);
  });

  it("adds kit.tsx when a production build sets the flag", () => {
    expect(staffKitPageExtensions({ NODE_ENV: "production", LAX_STAFF_KIT_PAGES: "1" })).toEqual([
      ...BASE,
      "kit.tsx",
    ]);
  });

  it("adds kit.tsx in next dev without the flag", () => {
    expect(staffKitPageExtensions({ NODE_ENV: "development" })).toEqual([...BASE, "kit.tsx"]);
  });

  it("ignores any other flag value", () => {
    expect(staffKitPagesEnabled({ NODE_ENV: "production", LAX_STAFF_KIT_PAGES: "true" })).toBe(
      false,
    );
    expect(staffKitPagesEnabled({ NODE_ENV: "production", LAX_STAFF_KIT_PAGES: "0" })).toBe(false);
  });

  it("never adds it to a size-measurement build", () => {
    expect(
      staffKitPageExtensions({
        NODE_ENV: "production",
        LAX_STAFF_KIT_PAGES: "1",
        ROUTE_JS_SIZE_BUILD: "1",
      }),
    ).toEqual(BASE);
  });

  it("returns a fresh array each call", () => {
    const first = staffKitPageExtensions({ NODE_ENV: "production" });
    first.push("x");
    expect(staffKitPageExtensions({ NODE_ENV: "production" })).toEqual(BASE);
  });
});
