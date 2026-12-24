import { describe, expect, it } from "vitest";
import {
  createRevalidateRateLimiter,
  parseRevalidateTags,
  secretMatches,
} from "./revalidate-request";

describe("secretMatches", () => {
  it("accepts only the exact secret", () => {
    expect(secretMatches("abc", "abc")).toBe(true);
    expect(secretMatches("abd", "abc")).toBe(false);
    expect(secretMatches("abcd", "abc")).toBe(false);
    expect(secretMatches(null, "abc")).toBe(false);
  });
});

describe("parseRevalidateTags", () => {
  it("de-duplicates the two menu tags and rejects everything else", () => {
    expect(parseRevalidateTags({ tags: ["shop:categories", "shop:categories"] })).toEqual([
      "shop:categories",
    ]);
    expect(parseRevalidateTags({ tags: ["shop:categories", "shop:artists"] })).toEqual([
      "shop:categories",
      "shop:artists",
    ]);
    expect(parseRevalidateTags({ tags: ["shop:catalogue"] })).toBeNull();
    expect(parseRevalidateTags({ tags: ["shop:categories", "shop:artworks"] })).toBeNull();
    expect(parseRevalidateTags({ tags: [] })).toBeNull();
    expect(parseRevalidateTags({})).toBeNull();
  });
});

describe("createRevalidateRateLimiter", () => {
  it("allows the limit per window per caller, then resets", () => {
    let now = 0;
    const limiter = createRevalidateRateLimiter({ limit: 2, windowMs: 1000, now: () => now });
    expect([limiter.allow("a"), limiter.allow("a"), limiter.allow("a")]).toEqual([
      true,
      true,
      false,
    ]);
    expect(limiter.allow("b")).toBe(true);
    now = 1000;
    expect(limiter.allow("a")).toBe(true);
  });
});
