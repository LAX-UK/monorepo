import { describe, expect, it } from "vitest";
import { NotTestModeKeyError, assertTestModeKey } from "./key-guard.js";

// Built from parts so no complete key-shaped string sits in the source.
const key = (prefix: string) => `${prefix}_${"x".repeat(12)}`;

describe("assertTestModeKey", () => {
  it("accepts a test-mode secret key", () => {
    const value = key("sk_test");
    expect(assertTestModeKey(value)).toBe(value);
  });

  it.each([
    ["a live secret key", key("sk_live")],
    ["a live restricted key", key("rk_live")],
    ["a test restricted key", key("rk_test")],
    ["a publishable test key", key("pk_test")],
    ["the bare prefix", "sk_test_"],
    ["an empty string", ""],
    ["whitespace", "   "],
    ["no key", undefined],
  ])("refuses %s", (_label, value) => {
    expect(() => assertTestModeKey(value)).toThrow(NotTestModeKeyError);
  });

  it("never puts the key in the refusal", () => {
    const value = key("sk_live");
    try {
      assertTestModeKey(value);
      expect.unreachable();
    } catch (error) {
      expect((error as Error).message).not.toContain(value);
      expect((error as Error).message).not.toContain("xxxx");
    }
  });
});
