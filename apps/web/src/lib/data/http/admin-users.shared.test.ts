import { describe, expect, it } from "vitest";
import { buildAdminUserSearchParams, parseAdminUserPageBody } from "./admin-users.shared";

describe("parseAdminUserPageBody", () => {
  it("parses standard list envelope with meta.summary", () => {
    const page = parseAdminUserPageBody(
      {
        data: [
          {
            id: "u1",
            email: "alice@example.com",
            name: "Alice",
            role: "client",
          },
        ],
        meta: {
          total: 1,
          limit: 25,
          offset: 0,
          summary: {
            total: 10,
            active: 8,
            suspended: 2,
            emailVerified: 7,
            kycVerified: 5,
          },
        },
      },
      { limit: 25, offset: 0, role: "client" },
    );

    expect(page.rows).toHaveLength(1);
    expect(page.rows[0]?.email).toBe("alice@example.com");
    expect(page.total).toBe(1);
    expect(page.summary.total).toBe(10);
    expect(page.summary.active).toBe(8);
    expect(page.summary.kycVerified).toBe(5);
    expect(page.hasNextPage).toBe(false);
  });

  it("computes hasNextPage from offset and row count", () => {
    const page = parseAdminUserPageBody(
      {
        data: [{ id: "u1", email: "a@example.com", name: "A", role: "client" }],
        meta: {
          total: 40,
          limit: 25,
          offset: 0,
          summary: {
            total: 40,
            active: 30,
            suspended: 10,
            emailVerified: 25,
            kycVerified: 20,
          },
        },
      },
      { limit: 25, offset: 0, role: "client" },
    );

    expect(page.hasNextPage).toBe(true);
  });

  it("throws on invalid summary envelope", () => {
    expect(() =>
      parseAdminUserPageBody(
        {
          data: [],
          meta: { total: 1, limit: 25, offset: 0, summary: { total: "bad" } },
        },
        { limit: 25, offset: 0, role: "client" },
      ),
    ).toThrow(/Invalid users list summary/);
  });

  it("reads the LAX Auctions facts on each row, empty when not recorded", () => {
    const page = parseAdminUserPageBody(
      {
        data: [
          {
            id: "u1",
            laxAuctionsJoinedAt: "2027-02-25T21:06:00.000Z",
            laxAuctionsFirstSignedInAt: "2027-02-25T21:09:00.000Z",
            laxAuctionsLastSignedInAt: "2027-02-26T08:00:00.000Z",
          },
          { id: "u2" },
        ],
        meta: {
          total: 2,
          summary: { total: 2, active: 2, suspended: 0, emailVerified: 2, kycVerified: 0 },
        },
      },
      { limit: 25, offset: 0 },
    );
    expect(page.rows[0]).toMatchObject({
      laxAuctionsJoinedAt: "2027-02-25T21:06:00.000Z",
      laxAuctionsFirstSignedInAt: "2027-02-25T21:09:00.000Z",
      laxAuctionsLastSignedInAt: "2027-02-26T08:00:00.000Z",
    });
    expect(page.rows[1]).toMatchObject({
      laxAuctionsJoinedAt: null,
      laxAuctionsFirstSignedInAt: null,
      laxAuctionsLastSignedInAt: null,
    });
  });
});

describe("buildAdminUserSearchParams", () => {
  it("sends the LAX Auctions filters and the first sign-in sort", () => {
    const qs = buildAdminUserSearchParams({
      laxAuctions: "joined",
      laxFirstFrom: "2027-02-22",
      laxFirstTo: "2027-02-28",
      sort: "lax_first_desc",
    });
    expect(qs.get("laxAuctions")).toBe("joined");
    expect(qs.get("laxFirstFrom")).toBe("2027-02-22");
    expect(qs.get("laxFirstTo")).toBe("2027-02-28");
    expect(qs.get("sort")).toBe("lax_first_desc");
  });

  it("leaves them out when unset", () => {
    expect([...buildAdminUserSearchParams({}).keys()].filter((k) => k.startsWith("lax"))).toEqual(
      [],
    );
  });
});
