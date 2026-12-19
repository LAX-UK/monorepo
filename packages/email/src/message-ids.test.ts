import { describe, expect, it } from "vitest";
import {
  MAX_MESSAGE_ID_LENGTH,
  MAX_REFERENCE_IDS,
  checkedInReplyTo,
  checkedReferences,
  isValidMessageId,
} from "./message-ids.js";

describe("isValidMessageId", () => {
  it.each([
    "<a@b.example>",
    "<CAF=x+1.2_3@mail.example.com>",
    "<abc-123@mtasv.net>",
    "<a@b_c.example>",
  ])("accepts %s", (id) => expect(isValidMessageId(id)).toBe(true));

  it.each([
    ["no brackets", "a@b.example"],
    ["no at sign", "<ab.example>"],
    ["two at signs", "<a@b@c.example>"],
    ["empty local part", "<@b.example>"],
    ["empty domain", "<a@>"],
    ["space inside", "<a b@c.example>"],
    ["two ids", "<a@b.example> <c@d.example>"],
    ["comma list", "<a@b.example>,<c@d.example>"],
    ["LF", "<a@b.example>\nBcc: x@example.com"],
    ["CRLF", "<a@b.example>\r\nBcc: x@example.com"],
    ["CR inside", "<a\r@b.example>"],
    ["NUL", "<a\0@b.example>"],
    ["tab", "<a\t@b.example>"],
    ["unicode line separator", "<a\u2028@b.example>"],
    ["angle inside", "<a<b@c.example>"],
    ["comma", "<a,b@x.test>"],
    ["double quote", '<a"b@x.test>'],
    ["parentheses", "<a(b)@x.test>"],
    ["colon", "<a:b@x.test>"],
    ["semicolon", "<a;b@x.test>"],
    ["brackets", "<a[b]@x.test>"],
    ["backslash", "<a\\b@x.test>"],
    ["comma in domain", "<a@x,y.test>"],
    ["quote in domain", '<a@x"y.test>'],
    ["non-ASCII", "<ünï@x.test>"],
    ["leading dot", "<.a@x.test>"],
    ["double dot", "<a..b@x.test>"],
    ["trailing dot in local part", "<a.@x.test>"],
    ["leading dot in domain", "<a@.x.test>"],
    ["double dot in domain", "<a@x..test>"],
    ["trailing dot in domain", "<a@x.test.>"],
    ["quote inside", '<a"@c.example>'],
    ["trailing text", "<a@b.example>x"],
  ])("refuses %s", (_name, id) => expect(isValidMessageId(id)).toBe(false));

  it("refuses non-strings", () => {
    for (const v of [undefined, null, 5, {}, ["<a@b.example>"]]) {
      expect(isValidMessageId(v)).toBe(false);
    }
  });

  it("caps the length of one id", () => {
    const fits = `<${"a".repeat(MAX_MESSAGE_ID_LENGTH - 12)}@b.example>`;
    expect(fits.length).toBeLessThanOrEqual(MAX_MESSAGE_ID_LENGTH);
    expect(isValidMessageId(fits)).toBe(true);
    expect(isValidMessageId(`<${"a".repeat(MAX_MESSAGE_ID_LENGTH)}@b.example>`)).toBe(false);
  });
});

describe("checkedInReplyTo", () => {
  it("returns one well-formed id and nothing else", () => {
    expect(checkedInReplyTo("<a@b.example>")).toBe("<a@b.example>");
    expect(checkedInReplyTo("<a@b.example>\r\nBcc: x@example.com")).toBeNull();
    expect(checkedInReplyTo(undefined)).toBeNull();
  });
});

describe("checkedReferences", () => {
  it("joins well-formed ids with one space", () => {
    expect(checkedReferences(["<a@b.example>", "<c@d.example>"])).toBe(
      "<a@b.example> <c@d.example>",
    );
  });

  it("refuses the whole list when one id is bad", () => {
    expect(checkedReferences(["<a@b.example>", "<c@d.example>\nX: y"])).toBeNull();
    expect(checkedReferences(["<a@b.example> <c@d.example>"])).toBeNull();
  });

  it("refuses an empty list, a string, and more than the cap", () => {
    expect(checkedReferences([])).toBeNull();
    expect(checkedReferences("<a@b.example>")).toBeNull();
    const ids = Array.from({ length: MAX_REFERENCE_IDS + 1 }, (_, i) => `<m${i}@b.example>`);
    expect(checkedReferences(ids)).toBeNull();
    expect(checkedReferences(ids.slice(0, MAX_REFERENCE_IDS))).not.toBeNull();
  });
});
