import { describe, expect, it } from "vitest";
import {
  bidUserRenamedByStaffPayloadSchemaV1,
  lotUpdatedByStaffPayloadSchemaV1,
  saleUpdatedByStaffPayloadSchemaV1,
  userRegisteredPayloadSchemaV1,
} from "./payload-schemas.js";

describe("domain event payload timestamps", () => {
  it("accepts RFC 3339 offsets emitted by PostgreSQL JSON", () => {
    expect(
      userRegisteredPayloadSchemaV1.parse({
        userId: "subject-1",
        email: "person@example.com",
        name: "Example Person",
        source: "credential",
        createdAt: "2026-08-19T18:00:00+00:00",
      }),
    ).toMatchObject({ userId: "subject-1" });
  });

  it("accepts the legacy import source on stored events", () => {
    expect(
      userRegisteredPayloadSchemaV1.strict().parse({
        userId: "subject-1",
        email: "person@example.com",
        name: "Example Person",
        source: "import",
      }),
    ).toMatchObject({ source: "import" });
  });

  it("rejects timestamps without a timezone", () => {
    expect(
      userRegisteredPayloadSchemaV1.safeParse({
        userId: "subject-1",
        email: "person@example.com",
        name: "Example Person",
        source: "credential",
        createdAt: "2026-08-19T18:00:00",
      }).success,
    ).toBe(false);
  });
});

describe("bid.user_renamed_by_staff payload", () => {
  it("holds the name before and after, and nothing else", () => {
    const payload = { previousName: "Old Name", name: "New Name" };
    expect(bidUserRenamedByStaffPayloadSchemaV1.parse(payload)).toEqual(payload);
    expect(
      bidUserRenamedByStaffPayloadSchemaV1.safeParse({ ...payload, email: "a@b.c" }).success,
    ).toBe(false);
    expect(bidUserRenamedByStaffPayloadSchemaV1.safeParse({ ...payload, name: "" }).success).toBe(
      false,
    );
  });
});

describe("staff edit payloads", () => {
  const change = { reservePrice: { from: "500.00", to: "750.00" } };

  it("hold the changed fields with their values before and after", () => {
    expect(lotUpdatedByStaffPayloadSchemaV1.parse({ changes: change })).toEqual({
      changes: change,
    });
    expect(
      saleUpdatedByStaffPayloadSchemaV1.parse({
        changes: { buyerPremiumRate: { from: "0.25", to: "0.2" } },
      }),
    ).toBeTruthy();
  });

  it("refuse an empty change, an unlisted field and extra keys", () => {
    expect(lotUpdatedByStaffPayloadSchemaV1.safeParse({ changes: {} }).success).toBe(false);
    expect(
      lotUpdatedByStaffPayloadSchemaV1.safeParse({
        changes: { sellerName: { from: "a", to: "b" } },
      }).success,
    ).toBe(false);
    expect(
      lotUpdatedByStaffPayloadSchemaV1.safeParse({ changes: change, email: "a@b.c" }).success,
    ).toBe(false);
  });
});
