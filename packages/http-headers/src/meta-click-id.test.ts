import { describe, expect, it } from "vitest";
import { META_CLICK_ID_MAX_LENGTH, META_CLICK_ID_PATTERN } from "./index";

describe("META_CLICK_ID_PATTERN", () => {
  it.each([
    ["a valid fbp", "fb.1.1700000000000.123456789"],
    ["a valid fbc", "fb.1.1700000000000.AbC-_d"],
    ["an fbc with a Parameter Builder suffix", "fb.1.1700000000000.AbC-_d.AQYBAQIA"],
    ["a 10 digit creation time", "fb.2.1700000000.123"],
  ])("accepts %s", (_label, value) => {
    expect(META_CLICK_ID_PATTERN.test(value)).toBe(true);
  });

  it.each([
    ["a value not starting with fb.", "xx.1.1700000000000.123"],
    ["a missing part", "fb.1.1700000000000"],
    ["a short creation time", "fb.1.12345.123"],
    ["too many parts", "fb.1.1700000000000.a.b.c"],
    ["unexpected characters", "fb.1.1700000000000.a b"],
    ["an empty last part", "fb.1.1700000000000."],
  ])("rejects %s", (_label, value) => {
    expect(META_CLICK_ID_PATTERN.test(value)).toBe(false);
  });

  it("has a 256 character cap", () => {
    expect(META_CLICK_ID_MAX_LENGTH).toBe(256);
  });
});
