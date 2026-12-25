import { notificationPreference } from "@auction/db/schema";
import { emailPreferenceKey, notificationTypeToTemplate } from "@auction/persistence/lib";
import { describe, expect, it } from "vitest";
import {
  ESSENTIAL_NOTICE_TYPES,
  OPT_OUT_TYPES,
  createUnsubscribeToken,
  verifyUnsubscribeToken,
} from "./email-unsubscribe-token.js";

const secret = "test-unsubscribe-secret-long-enough";

describe("email unsubscribe identifiers", () => {
  for (const notificationType of [
    "outbid",
    "lot_won",
    "lot_ended_seller",
    "lot_ending_soon",
    "watchlist_ending_soon",
  ] as const) {
    it(`round-trips ${notificationType}`, () => {
      const token = createUnsubscribeToken(
        { scope: "type", userId: "user_1", notificationType },
        secret,
      );
      expect(verifyUnsubscribeToken(token, secret)).toEqual({
        scope: "type",
        userId: "user_1",
        notificationType,
      });

      const preferenceKey = emailPreferenceKey(notificationType);
      expect(preferenceKey).toBeTruthy();
      expect(preferenceKey && preferenceKey in notificationPreference).toBe(true);
      expect(notificationTypeToTemplate(notificationType)).toMatch(/-/);
    });
  }

  it("mints type tokens only for optional types, yet still accepts the essential ones in old links", () => {
    expect(OPT_OUT_TYPES).not.toContain("outbid");
    expect(OPT_OUT_TYPES).not.toContain("lot_won");
    expect(ESSENTIAL_NOTICE_TYPES).toEqual(["outbid", "lot_won"]);
  });

  it("mints opt-out tokens for both closing-soon alert types", () => {
    expect(OPT_OUT_TYPES).toContain("lot_ending_soon");
    expect(OPT_OUT_TYPES).toContain("watchlist_ending_soon");
    expect(emailPreferenceKey("lot_ending_soon")).toBe("endingSoonEmail");
    expect(emailPreferenceKey("watchlist_ending_soon")).toBe("endingSoonEmail");
  });

  it("rejects tampered tokens", () => {
    const token = createUnsubscribeToken({ scope: "global", userId: "user_1" }, secret);
    expect(() => verifyUnsubscribeToken(`${token}x`, secret)).toThrow();
  });
});
