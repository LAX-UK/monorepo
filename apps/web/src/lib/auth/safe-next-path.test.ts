import { describe, expect, it } from "vitest";
import { isSafeNextPath } from "./safe-next-path";

const BASE = "https://lax.bid";

/** Control characters a URL parser drops or mangles, between and around the leading slashes. */
const CONTROL_FORMS: ReadonlyArray<readonly [string, string]> = [
  ["a tab", "/\t/other.invalid/"],
  ["a newline", "/\n/other.invalid/"],
  ["a carriage return", "/\r/other.invalid/"],
  ["CRLF", "/\r\n/other.invalid/"],
  ["a leading tab", "\t//other.invalid/"],
  ["a NUL", "/\u0000/other.invalid/"],
  ["DEL", "/\u007f/other.invalid/"],
  ["a control character inside a normal path", "/sales/\nfoo"],
  ["an encoded tab", "/%09/other.invalid/"],
  ["an encoded newline", "/%0a/other.invalid/"],
  ["an encoded CRLF", "/%0D%0A/other.invalid/"],
  ["a double-encoded tab", "/%2509/other.invalid/"],
  ["a double-encoded CRLF", "/%250d%250a/other.invalid/"],
  ["an encoded DEL", "/%7f/other.invalid/"],
];

describe("isSafeNextPath with control characters", () => {
  it.each(CONTROL_FORMS)("rejects %s", (_name, value) => {
    expect(isSafeNextPath(value)).toBe(false);
  });

  it("only ever accepts values that stay on the site's own origin", () => {
    for (const [, value] of CONTROL_FORMS) {
      if (isSafeNextPath(value)) expect(new URL(value, BASE).origin).toBe(BASE);
    }
  });

  it("still accepts ordinary paths, including encoded query values", () => {
    expect(isSafeNextPath("/sales/spring-sale")).toBe(true);
    expect(isSafeNextPath("/lot/example/123?ref=email")).toBe(true);
    expect(isSafeNextPath("/search?q=caf%C3%A9%20au%20lait")).toBe(true);
  });
});

describe("isSafeNextPath shares its same-origin rules with the other return-path parsers", () => {
  it.each([
    ["/account", true],
    ["/sales/summer?lot=3", true],
    [" /account", false],
    ["/account ", false],
    ["/%2F%2Fother.invalid", false],
    ["/%5Cother.invalid", false],
    ["/api/bff/bids", false],
    ["/admin/api/x", false],
    ["/login", false],
    ["/auth/callback", false],
  ])("%j -> %s", (value, expected) => {
    expect(isSafeNextPath(value)).toBe(expected);
  });
});
