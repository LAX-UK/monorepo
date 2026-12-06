import { describe, expect, it } from "vitest";
import {
  LAX_AUCTIONS_SIGN_IN_PATH,
  LAX_AUCTIONS_SIGN_IN_SUBROUTE,
  laxAuctionsSignInRequestSchema,
} from "./lax-auctions-sign-in.js";

describe("LAX Auctions sign-in contract", () => {
  it("lives under the shared internal identity prefix", () => {
    expect(LAX_AUCTIONS_SIGN_IN_PATH).toBe(`/internal/identity${LAX_AUCTIONS_SIGN_IN_SUBROUTE}`);
  });

  it("carries only the subject id", () => {
    expect(laxAuctionsSignInRequestSchema.parse({ subjectId: "abc_DEF-123" })).toEqual({
      subjectId: "abc_DEF-123",
    });
  });

  it("refuses any other field", () => {
    expect(
      laxAuctionsSignInRequestSchema.safeParse({ subjectId: "a", at: "2027-01-11" }).success,
    ).toBe(false);
  });

  it.each(["", "has space", "semi;colon", "a".repeat(192)])("refuses subject %j", (subjectId) => {
    expect(laxAuctionsSignInRequestSchema.safeParse({ subjectId }).success).toBe(false);
  });
});
