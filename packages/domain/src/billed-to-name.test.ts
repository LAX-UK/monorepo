import { describe, expect, it } from "vitest";
import { billedToName } from "./billed-to-name.js";

describe("billedToName", () => {
  it("prefers the legal name", () => {
    expect(billedToName({ legalName: " Northbank Ltd ", displayName: "Northbank" })).toBe(
      "Northbank Ltd",
    );
  });

  it("falls back to the display name", () => {
    expect(billedToName({ legalName: null, displayName: " Jane " })).toBe("Jane");
    expect(billedToName({ legalName: "  ", displayName: "Jane" })).toBe("Jane");
  });

  it("never returns an empty name", () => {
    expect(billedToName({ displayName: " " })).toBe("—");
  });
});
