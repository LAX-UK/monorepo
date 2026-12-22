import { describe, expect, it, vi } from "vitest";
import { BID_ANONYMISATION_RULES } from "./bid-personal-data-policy.js";

describe("erasing carried marketing consent records", () => {
  const rule = BID_ANONYMISATION_RULES.find((r) => r.table === "marketing_consent_record");

  it("is listed once, as a delete that holds no fields", () => {
    expect(
      BID_ANONYMISATION_RULES.filter((r) => r.table === "marketing_consent_record"),
    ).toHaveLength(1);
    expect(rule?.treatment).toBe("delete");
    expect(rule?.fields).toEqual([]);
  });

  it("deletes by subject id, so a merged alias is covered too", async () => {
    const where = vi.fn().mockReturnValue({ returning: async () => [{}, {}] });
    const del = vi.fn().mockReturnValue({ where });
    const tx = { delete: del };
    const count = await (rule as NonNullable<typeof rule>).apply(tx as never, {
      subjectIds: ["subject-1", "alias-1"],
      personalLegalEntityIds: [],
      pseudonym: "Deleted user 7F3A",
    });
    expect(count).toBe(2);
    expect(del).toHaveBeenCalledTimes(1);
    expect(where).toHaveBeenCalledTimes(1);
  });

  it("deletes nothing for an empty scope", async () => {
    const del = vi.fn();
    const count = await (rule as NonNullable<typeof rule>).apply({ delete: del } as never, {
      subjectIds: [],
      personalLegalEntityIds: [],
      pseudonym: "Deleted user 7F3A",
    });
    expect(count).toBe(0);
    expect(del).not.toHaveBeenCalled();
  });
});
