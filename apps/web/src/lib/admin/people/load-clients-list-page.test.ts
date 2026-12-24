import { describe, expect, it, vi } from "vitest";
import { loadAdminClientsListPage } from "./load-clients-list-page";

const { getList, getRecording, getSummary } = vi.hoisted(() => ({
  getList: vi.fn(),
  getRecording: vi.fn(),
  getSummary: vi.fn(),
}));

vi.mock("@/lib/data/http/admin-users.reader", () => ({
  getAdminUserList: getList,
}));
vi.mock("@/lib/data/http/admin-lax-auctions-summary.server", () => ({
  getAdminLaxAuctionsRecording: getRecording,
  getAdminLaxAuctionsSummary: getSummary,
}));

const EMPTY_PAGE = {
  rows: [],
  total: 0,
  offset: 0,
  limit: 50,
  summary: { total: 0, active: 0, suspended: 0, emailVerified: 0, kycVerified: 0 },
  hasNextPage: false,
};
const NOT_STARTED = { recordingStarted: false };
const STARTED = { recordingStarted: true, recordedFrom: "2027-01-11T00:00:00.000Z" };

describe("loadAdminClientsListPage", () => {
  it("returns authoritative summary from API meta", async () => {
    getList.mockResolvedValue({
      rows: [{ id: "u1", email: "alice@example.com", name: "Alice" }],
      total: 40,
      offset: 25,
      limit: 25,
      summary: {
        total: 40,
        active: 35,
        suspended: 5,
        emailVerified: 30,
        kycVerified: 20,
      },
      hasNextPage: false,
    });

    const result = await loadAdminClientsListPage({
      offset: "25",
      emailVerified: "1",
    });

    expect(result.loadError).toBeNull();
    expect(result.summary.active).toBe(35);
    expect(result.model.hasFilters).toBe(true);
    expect(result.model.listQueryParams.role).toBe("client");
  });

  it("passes the LAX Auctions filters to the list and shows the section once recording started", async () => {
    getList.mockResolvedValue({
      rows: [],
      total: 0,
      offset: 0,
      limit: 50,
      summary: { total: 0, active: 0, suspended: 0, emailVerified: 0, kycVerified: 0 },
      hasNextPage: false,
    });
    getRecording.mockResolvedValue(STARTED);

    const result = await loadAdminClientsListPage({
      laxAuctions: "existing",
      laxFirstFrom: "2027-02-22",
      laxFirstTo: "2027-02-28",
    });

    expect(result.model.listQueryParams).toMatchObject({
      laxAuctions: "existing",
      laxFirstFrom: "2027-02-22",
      laxFirstTo: "2027-02-28",
    });
    expect(result.model.exportFilters).toMatchObject({ laxAuctions: "existing" });
    expect(result.laxAuctions).toEqual({ recordedFrom: "2027-01-11T00:00:00.000Z" });
  });

  it("shows nothing LAX Auctions before recording starts", async () => {
    getList.mockResolvedValue(EMPTY_PAGE);
    getRecording.mockResolvedValue(NOT_STARTED);
    expect((await loadAdminClientsListPage({})).laxAuctions).toBeNull();
  });

  it("reads the light recording endpoint and never the summary", async () => {
    getList.mockResolvedValue(EMPTY_PAGE);
    getRecording.mockResolvedValue(STARTED);
    getSummary.mockClear();
    await loadAdminClientsListPage({});
    expect(getRecording).toHaveBeenCalled();
    expect(getSummary).not.toHaveBeenCalled();
  });

  it("keeps the list when the recording date cannot be read", async () => {
    getList.mockResolvedValue(EMPTY_PAGE);
    getRecording.mockRejectedValue(new Error("Recording unavailable: 500"));
    const result = await loadAdminClientsListPage({});
    expect(result.loadError).toBeNull();
    expect(result.laxAuctions).toBeNull();
  });

  it("contains list failures and preserves the page model", async () => {
    getList.mockRejectedValue(new Error("Clients unavailable"));

    const result = await loadAdminClientsListPage({ q: "alice" });

    expect(result.loadError).toBe("Clients unavailable");
    expect(result.rows).toEqual([]);
    expect(result.summary.total).toBe(0);
    expect(result.model.hasFilters).toBe(true);
  });
});
