import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
// The loader's per-request cache is not under test.
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));

const loadUser = vi.fn();
const sessionUser = vi.fn();

vi.mock("@/lib/admin/load-admin-user-detail", () => ({
  loadAdminUserDetail: (...args: unknown[]) => loadUser(...args),
}));
vi.mock("@/lib/data/http/session.server", () => ({
  getServerSessionUser: () => sessionUser(),
}));
vi.mock("@/lib/data/http/admin.server", () => ({
  getAdminArtistsByOwnerUserId: async () => [],
  getAdminLotsWonByUser: async () => [],
  getAdminOrganisationsForUser: async () => [],
  getAdminPaymentsForUser: async () => [],
  getAdminUserAmlScreenings: async () => [],
  getAdminUserBids: async () => ({ rows: [], total: 0 }),
  getAdminUserKycSessions: async () => [],
}));
vi.mock("@/lib/data/http/compliance.server", () => ({
  getAdminUserSourceOfFunds: async () => [],
}));
vi.mock("@/lib/admin/admin-user-metrics", () => ({
  buildClientSummaryMetrics: () => ({}),
  sumCapturedPayments: () => 0,
  sumSubmissionTotalsForSellers: async () => 0,
}));
vi.mock("@/lib/admin/admin-user-readiness.vm", () => ({
  buildUserAttentionItems: () => [],
}));

import { loadAdminClientDetail } from "./load-admin-client-detail";

const RECORDED_FROM = "2026-01-11T00:00:00.000Z";

const client = (overrides: Record<string, unknown> = {}) => ({
  id: "u1",
  role: "client",
  createdAt: "2026-01-14T04:49:00.000Z",
  laxAuctionsJoinedAt: "2026-01-14T04:49:00.000Z",
  laxAuctionsFirstSignedInAt: "2026-01-14T04:53:00.000Z",
  laxAuctionsLastSignedInAt: "2026-02-24T19:12:00.000Z",
  laxAuctionsRecordedFrom: RECORDED_FROM,
  ...overrides,
});

const viewer = (staffRoles: string[]) => ({ id: "s1", role: "staff", staffRoles });

describe("loadAdminClientDetail LAX Auctions", () => {
  beforeEach(() => {
    loadUser.mockReset();
    sessionUser.mockReset();
  });

  it("shows the section to a viewer who can open Clients, from the detail's start date", async () => {
    loadUser.mockResolvedValue(client());
    sessionUser.mockResolvedValue(viewer(["client_services"]));

    const { laxAuctions } = await loadAdminClientDetail("u1");

    expect(laxAuctions).toMatchObject({
      visible: true,
      recordedFrom: RECORDED_FROM,
      joinedVia: true,
      state: "signed_in",
    });
  });

  it("hides the section from a viewer without Clients access", async () => {
    loadUser.mockResolvedValue(client());
    sessionUser.mockResolvedValue(viewer(["finance"]));

    const { laxAuctions } = await loadAdminClientDetail("u1");

    expect(laxAuctions).toEqual({ visible: false });
  });

  it("hides the section when the detail carries no usable start date", async () => {
    loadUser.mockResolvedValue(client({ laxAuctionsRecordedFrom: null }));
    sessionUser.mockResolvedValue(viewer(["client_services"]));

    const { laxAuctions } = await loadAdminClientDetail("u1");

    expect(laxAuctions).toEqual({ visible: false });
  });

  it("a failed detail read shows no page, so no section", async () => {
    loadUser.mockRejectedValue(new Error("Failed to load user: 500"));
    sessionUser.mockResolvedValue(viewer(["administrator"]));

    await expect(loadAdminClientDetail("u1")).rejects.toThrow("Failed to load user");
  });
});
