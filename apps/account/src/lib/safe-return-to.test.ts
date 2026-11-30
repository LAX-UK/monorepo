import { describe, expect, it } from "vitest";
import { safeReturnTo } from "./safe-return-to";

describe("safeReturnTo", () => {
  it("keeps same-origin relative paths", () => {
    expect(safeReturnTo("/account?tab=security")).toBe("/account?tab=security");
  });

  it("falls back for paths that could leave the origin", () => {
    for (const unsafe of [
      "//evil.example",
      "/\\evil.example",
      "/\n//evil.example",
      "https://evil.example",
      "account",
      "",
      null,
    ]) {
      expect(safeReturnTo(unsafe)).toBe("/account");
    }
  });

  it.each([
    ["a tab", "/\t/other.invalid/"],
    ["a newline", "/\n/other.invalid/"],
    ["CRLF", "/\r\n/other.invalid/"],
    ["an encoded tab", "/%09/other.invalid/"],
    ["an encoded CRLF", "/%0D%0A/other.invalid/"],
    ["a double-encoded newline", "/%250a/other.invalid/"],
  ])("falls back for a return path with %s, and never leaves the origin", (_name, raw) => {
    const value = safeReturnTo(raw);
    expect(value).toBe("/account");
    expect(new URL(value, "https://account.test").origin).toBe("https://account.test");
  });
});
