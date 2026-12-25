import { describe, expect, it, vi } from "vitest";
import { createClientsProvider } from "./clients.provider.js";
import type { AdminUserListRow } from "./ports/admin-user.js";

const row = (over: Partial<AdminUserListRow> = {}): AdminUserListRow => ({
  id: "subject-1",
  email: "person@example.com",
  name: "Person",
  firstName: null,
  lastName: null,
  role: "client",
  staffRole: null,
  staffRoles: [],
  createdAt: new Date("2027-01-14T04:49:00.000Z"),
  updatedAt: new Date("2027-02-24T19:12:00.000Z"),
  suspendedAt: null,
  image: null,
  mobile: null,
  mobileCountry: null,
  emailVerified: true,
  emailStatus: "ok",
  signupPersona: null,
  twoFactorEnabled: false,
  kycStatus: "unverified",
  kycVerifiedAt: null,
  kycRetryCount: 0,
  deletionRequestedAt: null,
  laxAuctionsJoinedAt: null,
  laxAuctionsFirstSignedInAt: null,
  laxAuctionsLastSignedInAt: null,
  ...over,
});

async function rowsFor(rows: AdminUserListRow[]) {
  const list = vi.fn(async () => ({ rows, total: rows.length }));
  const provider = createClientsProvider({ list });
  const out: Record<string, unknown>[] = [];
  for await (const batch of provider.streamRows({} as never, {})) out.push(batch as never);
  return { provider, list, out };
}

describe("clients export — LAX Auctions columns", () => {
  it("appends the three columns after updated_at", () => {
    const columns = createClientsProvider({ list: vi.fn() }).columns({} as never, {});
    const headers = columns.map((column) => column.header);
    expect(headers.slice(-4)).toEqual([
      "updated_at",
      "lax_auctions_joined_at",
      "lax_auctions_first_signed_in_at",
      "lax_auctions_last_signed_in_at",
    ]);
  });

  it("writes the three times as ISO strings, like the file's other dates", async () => {
    const { out } = await rowsFor([
      row({
        laxAuctionsJoinedAt: new Date("2027-01-14T04:49:00.000Z"),
        laxAuctionsFirstSignedInAt: new Date("2027-01-14T04:53:00.000Z"),
        laxAuctionsLastSignedInAt: new Date("2027-02-24T19:12:00.000Z"),
      }),
    ]);
    expect(out[0]).toMatchObject({
      laxAuctionsJoinedAt: "2027-01-14T04:49:00.000Z",
      laxAuctionsFirstSignedInAt: "2027-01-14T04:53:00.000Z",
      laxAuctionsLastSignedInAt: "2027-02-24T19:12:00.000Z",
    });
  });

  it("leaves them empty when nothing is recorded", async () => {
    const { out } = await rowsFor([row()]);
    expect(out[0]).toMatchObject({
      laxAuctionsJoinedAt: "",
      laxAuctionsFirstSignedInAt: "",
      laxAuctionsLastSignedInAt: "",
    });
  });

  it("applies the new filters to the export's count and rows", async () => {
    const { provider, list } = await rowsFor([row()]);
    const filters = {
      laxAuctions: "existing" as const,
      laxFirstFrom: "2027-02-22",
      laxFirstTo: "2027-02-28",
    };
    await provider.estimateCount({} as never, filters);
    expect(list).toHaveBeenLastCalledWith(
      expect.objectContaining({
        laxAuctions: "existing",
        laxFirstFrom: new Date("2027-02-22T00:00:00.000Z"),
        laxFirstToExclusive: new Date("2027-03-01T00:00:00.000Z"),
      }),
    );
  });
});
