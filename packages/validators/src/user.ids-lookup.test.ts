import { describe, expect, it } from "vitest";
import { adminUserIdsLookupQuerySchema } from "./user.js";

describe("adminUserIdsLookupQuerySchema", () => {
  it("accepts account ids that are not UUIDs, such as the seeded ones", () => {
    const parsed = adminUserIdsLookupQuerySchema.safeParse({
      ids: "user-seed-estate-owner, 0b0f6d6e-4f0e-4c7b-9a4e-1a2b3c4d5e6f",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.ids).toEqual([
        "user-seed-estate-owner",
        "0b0f6d6e-4f0e-4c7b-9a4e-1a2b3c4d5e6f",
      ]);
    }
  });

  it("takes at most 50 ids", () => {
    const ids = Array.from({ length: 51 }, (_, i) => `user-${i}`).join(",");
    expect(adminUserIdsLookupQuerySchema.safeParse({ ids }).success).toBe(false);
  });
});
