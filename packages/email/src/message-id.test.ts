import { describe, expect, it } from "vitest";
import { isSafeMessageId } from "./message-id.js";

describe("isSafeMessageId", () => {
  it("accepts one dot-atom id", () => {
    expect(isSafeMessageId("<CAF=abc.123+x@mail.example.test>")).toBe(true);
  });

  it("rejects anything else", () => {
    for (const bad of [
      undefined,
      null,
      "",
      "a@x.test",
      "<a@x.test> <b@y.test>",
      "<a@x.test>\r\nBcc: x@y.test",
      "<a b@x.test>",
      "<a@@x.test>",
      "<@x.test>",
      "<a@>",
      "<a,b@x.test>",
      '<a"b@x.test>',
      "<a(b)@x.test>",
      "<a:b@x.test>",
      "<a;b@x.test>",
      "<a[b]@x.test>",
      "<a\\b@x.test>",
      "<a@x,y.test>",
      '<a@x"y.test>',
      "<.a@x.test>",
      "<a..b@x.test>",
      "<a@x.test.>",
      "<ünï@x.test>",
      `<${"a".repeat(990)}@x.test>`,
    ]) {
      expect(isSafeMessageId(bad), String(bad)).toBe(false);
    }
  });
});
