import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import type { AdminUserListFilter } from "../interfaces/admin-user.repository.js";
import {
  adminUserListSelect,
  buildAdminUserListOrderBy,
  buildAdminUserListWhere,
  laxAuctionsUseJoin,
  mapAdminUserListRow,
} from "./admin-user-list-sql.js";

describe("admin-user-list-sql", () => {
  const dialect = new PgDialect();

  it("applies active-subject and profile-less default-aware filters", () => {
    const where = buildAdminUserListWhere({
      limit: 25,
      offset: 0,
      role: "client",
      emailStatus: "ok",
      kycStatus: "unverified",
    });
    expect(where).toBeDefined();
    if (!where) throw new Error("Expected canonical admin-user predicate");
    const query = dialect.sqlToQuery(where);

    expect(query.sql).toContain('"bid_identity_directory"."merged_into_subject_id" is null');
    expect(query.sql).toContain('"bid_user_profile"."user_id" is null');
    expect(query.sql).toContain('"bid_user_profile"."role" = $1');
    expect(query.sql).toContain('"bid_user_profile"."email_status" = $2');
    expect(query.sql).toContain('"bid_user_profile"."kyc_status" = $3');
    expect(query.params).toEqual(["client", "ok", "unverified"]);
  });

  it("treats wildcards typed into search as plain characters", () => {
    const where = buildAdminUserListWhere({ q: "50%_a\\", limit: 25, offset: 0 });
    if (!where) throw new Error("Expected search predicate");
    const query = dialect.sqlToQuery(where);
    expect(query.params).toContain("%50\\%\\_a\\\\%");
  });

  it("builds all material list filters from the canonical tables", () => {
    const where = buildAdminUserListWhere({
      q: "person",
      limit: 25,
      offset: 0,
      staffRole: "client_services",
      accountStatus: "suspended",
      emailVerified: true,
      kycStatuses: ["approved", "declined"],
      persona: "organisation",
      deletionRequestedOnly: true,
      hasMobile: true,
      createdFrom: new Date("2025-01-01T00:00:00.000Z"),
      createdToExclusive: new Date("2026-01-01T00:00:00.000Z"),
      kycVerifiedFrom: new Date("2025-02-01T00:00:00.000Z"),
      kycVerifiedToExclusive: new Date("2025-03-01T00:00:00.000Z"),
    });
    expect(where).toBeDefined();
    if (!where) throw new Error("Expected filtered admin-user predicate");
    const query = dialect.sqlToQuery(where);

    expect(query.sql).toContain('"bid_identity_directory"."email" ilike');
    expect(query.sql).toContain('"bid_identity_directory"."name" ilike');
    expect(query.sql).toContain('"bid_user_profile"."mobile" ilike');
    // A staff role filter matches everyone holding it now, not only the role shown for them.
    expect(query.sql).toContain('from "staff_role_assignment"');
    expect(query.sql).toContain('"staff_role_assignment"."role"::text =');
    expect(query.sql).not.toContain('"bid_user_profile"."staff_role" =');
    expect(query.sql).toContain('"bid_user_profile"."suspended_at" is not null');
    expect(query.sql).toContain('"bid_identity_directory"."email_verified" =');
    expect(query.sql).toContain('"bid_user_profile"."kyc_status" in');
    expect(query.sql).toContain('"bid_user_profile"."signup_persona" =');
    expect(query.sql).toContain('"bid_identity_directory"."deletion_requested_at" is not null');
    expect(query.sql).toContain('trim("bid_user_profile"."mobile") <>');
    expect(query.sql).toContain('"bid_identity_directory"."identity_created_at" >=');
    expect(query.sql).toContain('"bid_identity_directory"."identity_created_at" <');
    expect(query.sql).toContain('"bid_user_profile"."kyc_verified_at" >=');
    expect(query.sql).toContain('"bid_user_profile"."kyc_verified_at" <');
  });

  it("uses Identity creation and the latest materialized change timestamps", () => {
    const createdAt = adminUserListSelect.createdAt;
    const updatedAt = dialect.sqlToQuery(adminUserListSelect.updatedAt);

    expect(createdAt.name).toBe("identity_created_at");
    expect(updatedAt.sql).toContain(
      'greatest("bid_user_profile"."updated_at", "bid_identity_directory"."replicated_at")',
    );
  });

  it("maps profile-less projected rows with stable defaults", () => {
    const createdAt = new Date("2025-01-01T00:00:00.000Z");
    const updatedAt = new Date("2025-02-01T00:00:00.000Z");

    expect(
      mapAdminUserListRow({
        id: "identity-subject",
        email: "person@example.com",
        name: "Person",
        firstName: null,
        lastName: null,
        role: "client",
        staffRole: null,
        createdAt,
        updatedAt,
        suspendedAt: null,
        image: null,
        mobile: null,
        mobileCountry: null,
        emailVerified: false,
        emailStatus: "ok",
        signupPersona: null,
        kycStatus: "unverified",
        kycVerifiedAt: null,
        kycRetryCount: 0,
        deletionRequestedAt: null,
        laxAuctionsJoinedAt: null,
        laxAuctionsFirstSignedInAt: null,
        laxAuctionsLastSignedInAt: null,
      }),
    ).toMatchObject({
      laxAuctionsJoinedAt: null,
      laxAuctionsFirstSignedInAt: null,
      laxAuctionsLastSignedInAt: null,
      role: "client",
      emailStatus: "ok",
      kycStatus: "unverified",
      kycRetryCount: 0,
      twoFactorEnabled: false,
      createdAt,
      updatedAt,
    });
  });

  it.each([
    [undefined, '"identity_created_at" desc'],
    ["created_desc", '"identity_created_at" desc'],
    ["created_asc", '"identity_created_at" asc'],
    ["name_asc", '"name" asc'],
    ["name_desc", '"name" desc'],
    ["kyc_status", '"kyc_status" asc'],
    [
      "lax_first_desc",
      '"lax_auctions_use"."first_signed_in_at" desc nulls last, "bid_identity_directory"."identity_created_at" desc',
    ],
  ] as const)("builds canonical %s sort", (sort, expectedSql) => {
    const query = dialect.sqlToQuery(buildAdminUserListOrderBy(sort));
    expect(query.sql).toContain(expectedSql);
  });

  it("supports email and KYC filters together", () => {
    const clause = buildAdminUserListWhere({
      limit: 25,
      offset: 0,
      emailVerified: true,
      kycStatus: "approved",
      accountStatus: "active",
    });
    expect(clause).toBeDefined();
  });

  describe("LAX Auctions filters", () => {
    function predicate(filter: Partial<AdminUserListFilter>): string {
      const where = buildAdminUserListWhere({ limit: 25, offset: 0, ...filter });
      if (!where) throw new Error("Expected a predicate");
      return dialect.sqlToQuery(where).sql;
    }
    const joinedAt = '"lax_auctions_use"."joined_at"';
    const firstSignedInAt = '"lax_auctions_use"."first_signed_in_at"';

    it("adds nothing without a LAX Auctions filter", () => {
      expect(predicate({})).not.toContain("lax_auctions_use");
    });

    it("joined: the account was created during a LAX Auctions sign-in", () => {
      const sql = predicate({ laxAuctions: "joined" });
      expect(sql).toContain(`${joinedAt} is not null`);
      expect(sql).not.toContain(firstSignedInAt);
    });

    it("existing: a first sign-in and no joined fact", () => {
      const sql = predicate({ laxAuctions: "existing" });
      expect(sql).toContain(`${firstSignedInAt} is not null`);
      expect(sql).toContain(`${joinedAt} is null`);
    });

    it("signed_in: any first sign-in, joined or not", () => {
      const sql = predicate({ laxAuctions: "signed_in" });
      expect(sql).toContain(`${firstSignedInAt} is not null`);
      expect(sql).not.toContain(joinedAt);
    });

    it("none: no first sign-in, which takes in joined-but-unfinished and unrecorded accounts", () => {
      const sql = predicate({ laxAuctions: "none" });
      expect(sql).toContain(`${firstSignedInAt} is null`);
      expect(sql).not.toContain(joinedAt);
    });

    it("bounds the first sign-in by an inclusive start and an exclusive end", () => {
      const where = buildAdminUserListWhere({
        limit: 25,
        offset: 0,
        laxFirstFrom: new Date("2027-02-22T00:00:00.000Z"),
        laxFirstToExclusive: new Date("2027-03-01T00:00:00.000Z"),
      });
      if (!where) throw new Error("Expected a predicate");
      const query = dialect.sqlToQuery(where);
      expect(query.sql).toContain(`${firstSignedInAt} >= $1`);
      expect(query.sql).toContain(`${firstSignedInAt} < $2`);
      expect(query.params).toEqual(["2027-02-22T00:00:00.000Z", "2027-03-01T00:00:00.000Z"]);
    });

    it("reads the record through the shared join and selects its three times", () => {
      expect(Object.keys(adminUserListSelect)).toEqual(
        expect.arrayContaining([
          "laxAuctionsJoinedAt",
          "laxAuctionsFirstSignedInAt",
          "laxAuctionsLastSignedInAt",
        ]),
      );
      expect(dialect.sqlToQuery(laxAuctionsUseJoin).sql).toBe(
        '"lax_auctions_use"."subject_id" = "bid_identity_directory"."subject_id"',
      );
    });
  });
});
