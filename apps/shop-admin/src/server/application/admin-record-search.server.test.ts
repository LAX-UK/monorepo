import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchAdminJson = vi.fn();
const loadAdminSession = vi.fn();

vi.mock("./load-admin-data", () => ({ fetchAdminJson, loadAdminSession }));

const { searchAdminRecords } = await import("./admin-record-search.server");

const ORDER = { orderId: "o1", reference: "LAX-S-1", buyerName: "Ada", buyerEmail: null };

function signedInWith(...capabilities: string[]) {
  loadAdminSession.mockResolvedValue({ status: "ok", data: { capabilities } });
}

beforeEach(() => {
  fetchAdminJson.mockReset();
  loadAdminSession.mockReset();
});

describe("searchAdminRecords", () => {
  it("searches only the lists the person's session allows", async () => {
    signedInWith("order.read", "enquiry.read");
    fetchAdminJson.mockResolvedValue({ status: "ok", data: { items: [] } });

    await searchAdminRecords("  ada ");

    expect(fetchAdminJson.mock.calls.map(([path]) => path)).toEqual([
      "orders?q=ada&limit=5",
      "enquiries?q=ada&limit=5",
    ]);
  });

  it("keeps what was found and says when a list could not be searched", async () => {
    signedInWith("order.read", "enquiry.read");
    fetchAdminJson.mockImplementation(async (path: string) =>
      path.startsWith("orders") ? { status: "ok", data: { items: [ORDER] } } : { status: "failed" },
    );

    const outcome = await searchAdminRecords("ada");

    expect(outcome.records.map((record) => record.label)).toEqual(["LAX-S-1"]);
    expect(outcome.incomplete).toBe(true);
  });

  it("searches nothing without a session", async () => {
    loadAdminSession.mockResolvedValue({ status: "unauthorized" });

    await expect(searchAdminRecords("ada")).resolves.toEqual({ records: [], incomplete: true });
    expect(fetchAdminJson).not.toHaveBeenCalled();
  });

  it("does nothing for a blank query", async () => {
    await expect(searchAdminRecords("   ")).resolves.toEqual({ records: [], incomplete: false });
    expect(loadAdminSession).not.toHaveBeenCalled();
  });
});
