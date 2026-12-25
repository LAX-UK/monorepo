import { describe, expect, it } from "vitest";
import { adminUserListQuerySchema } from "./user.js";

describe("adminUserListQuerySchema", () => {
  it("accepts minimal query with defaults", () => {
    const r = adminUserListQuerySchema.safeParse({});
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.limit).toBe(25);
      expect(r.data.sort).toBe("created_desc");
    }
  });

  it("parses comma-separated kycStatuses", () => {
    const r = adminUserListQuerySchema.safeParse({
      kycStatuses: "pending,approved",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.kycStatuses).toEqual(["pending", "approved"]);
    }
  });

  it("rejects invalid kycStatus", () => {
    const r = adminUserListQuerySchema.safeParse({ kycStatus: "bogus" });
    expect(r.success).toBe(false);
  });

  it("rejects createdFrom after createdTo", () => {
    const r = adminUserListQuerySchema.safeParse({
      createdFrom: "2026-02-01",
      createdTo: "2026-01-01",
    });
    expect(r.success).toBe(false);
  });

  it("rejects suspended=1 with status=active", () => {
    const r = adminUserListQuerySchema.safeParse({ suspended: "1", status: "active" });
    expect(r.success).toBe(false);
  });

  it("accepts the LAX Auctions filter, range and sort", () => {
    const parsed = adminUserListQuerySchema.parse({
      laxAuctions: "signed_in",
      laxFirstFrom: "2027-02-22",
      laxFirstTo: "2027-02-28",
      sort: "lax_first_desc",
    });
    expect(parsed.laxAuctions).toBe("signed_in");
    expect(parsed.sort).toBe("lax_first_desc");
  });

  it.each(["joined", "existing", "signed_in", "none"])("accepts laxAuctions=%s", (value) => {
    expect(adminUserListQuerySchema.safeParse({ laxAuctions: value }).success).toBe(true);
  });

  it("rejects an unknown LAX Auctions value and a reversed range", () => {
    expect(adminUserListQuerySchema.safeParse({ laxAuctions: "any" }).success).toBe(false);
    expect(
      adminUserListQuerySchema.safeParse({ laxFirstFrom: "2027-03-01", laxFirstTo: "2027-02-01" })
        .success,
    ).toBe(false);
  });
});
