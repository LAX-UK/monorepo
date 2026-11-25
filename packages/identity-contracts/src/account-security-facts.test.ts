import { describe, expect, it } from "vitest";
import { accountSecurityFactsSchema } from "./account-security-facts.js";

const FACTS = {
  twoFactorEnabled: false,
  hasPassword: true,
  backupCodesRemaining: null,
  deletionRequestedAt: null,
};

describe("accountSecurityFactsSchema", () => {
  it("accepts a scheduled deletion date and an absent one", () => {
    expect(
      accountSecurityFactsSchema.parse({
        ...FACTS,
        deletionRequestedAt: "2026-03-01T09:30:00.000Z",
      }).deletionRequestedAt,
    ).toBe("2026-03-01T09:30:00.000Z");
    expect(accountSecurityFactsSchema.parse(FACTS).deletionRequestedAt).toBeNull();
  });

  it("requires deletionRequestedAt, so a producer cannot drop the field the banner reads", () => {
    const { deletionRequestedAt: _omitted, ...withoutDeletion } = FACTS;
    expect(accountSecurityFactsSchema.safeParse(withoutDeletion).success).toBe(false);
  });

  it("rejects a deletion date that is not an ISO timestamp", () => {
    expect(
      accountSecurityFactsSchema.safeParse({ ...FACTS, deletionRequestedAt: "yesterday" }).success,
    ).toBe(false);
  });
});
