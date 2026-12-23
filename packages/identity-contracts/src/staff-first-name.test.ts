import { describe, expect, it } from "vitest";
import { staffFirstName } from "./staff-first-name.js";

describe("staffFirstName", () => {
  it("takes the first word, whatever the spacing", () => {
    expect(staffFirstName("Ruth Okafor")).toBe("Ruth");
    expect(staffFirstName("  Ruth   Okafor ")).toBe("Ruth");
  });

  it("is null when there is no name to greet", () => {
    expect(staffFirstName(undefined)).toBeNull();
    expect(staffFirstName(null)).toBeNull();
    expect(staffFirstName("   ")).toBeNull();
  });
});
