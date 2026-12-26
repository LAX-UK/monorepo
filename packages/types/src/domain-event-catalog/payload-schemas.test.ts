import { describe, expect, it } from "vitest";
import {
  bidUserRenamedByStaffPayloadSchemaV1,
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
