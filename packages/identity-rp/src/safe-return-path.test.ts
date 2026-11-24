import { describe, expect, it } from "vitest";
import { safeRelativeReturnPath } from "./safe-return-path.js";

describe("safeRelativeReturnPath", () => {
  it.each(["/", "/account", "/checkout?step=2#pay", " /cart "])("accepts %s", (raw) => {
    expect(safeRelativeReturnPath(raw)).toBe(raw.trim());
  });

  it.each([
    null,
    undefined,
    "",
    "account",
    "//evil.example",
    "/\\evil.example",
    "/%5Cevil.example\\",
    "https://evil.example",
    "javascript:alert(1)",
    "/\tevil",
    "/\n/evil.example",
    "/\t/evil.example",
    "/\r\n/evil.example",
    "/\u0000/evil.example",
    "/\u007f/evil.example",
    "/%09/evil.example",
    "/%0a/evil.example",
    "/%0D%0A/evil.example",
    "/%2509/evil.example",
    "/%7F",
  ])("rejects %j", (raw) => {
    expect(safeRelativeReturnPath(raw)).toBeNull();
  });
});
