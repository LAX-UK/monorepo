import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchAdminJson = vi.fn();
vi.mock("./load-admin-data", () => ({ fetchAdminJson: (path: string) => fetchAdminJson(path) }));

const { loadRecordTrail } = await import("./load-record-trail");

const ok = <T>(data: T) => ({ status: "ok" as const, data });
const opened = (list: string) => Promise.resolve({ list });

const ORDERS = {
  items: [
    { orderId: "o1", totalPence: 300, createdAt: "2026-12-01T10:00:00Z" },
    { orderId: "o2", totalPence: 100, createdAt: "2026-12-02T10:00:00Z" },
    { orderId: "o3", totalPence: 200, createdAt: "2026-12-03T10:00:00Z" },
  ],
};

beforeEach(() => fetchAdminJson.mockReset());

describe("loadRecordTrail", () => {
  it("reads the same list and places the record in the order the list shows it", async () => {
    fetchAdminJson.mockResolvedValue(ok(ORDERS));
    const trail = await loadRecordTrail(
      "order",
      "o3",
      opened("via=orders&status=paid&sort=total&cursor=c2"),
    );

    const [path] = fetchAdminJson.mock.calls[0] as [string];
    expect(path).toContain("status=paid");
    expect(path).toContain("cursor=c2");
    // By total, smallest first: o2, o3, o1.
    expect(trail.pager).toMatchObject({
      position: 2,
      total: 3,
      previousHref: "/orders/o2",
      nextHref: "/orders/o1",
    });
    expect(trail.list).toEqual({
      label: "Orders",
      href: "/orders?status=paid&sort=total&cursor=c2",
    });
    expect(trail.noun).toBe("order");
  });

  it("has no previous on the first record and no next on the last", async () => {
    fetchAdminJson.mockResolvedValue(ok(ORDERS));
    // Newest first by default: o3, o2, o1.
    const first = await loadRecordTrail("order", "o3", opened("via=orders"));
    expect(first.pager).toMatchObject({ position: 1, previousHref: null, nextHref: "/orders/o2" });
    const last = await loadRecordTrail("order", "o1", opened("via=orders"));
    expect(last.pager).toMatchObject({ position: 3, previousHref: "/orders/o2", nextHref: null });
  });

  it("keeps the way back but shows no pager once the record has left the list", async () => {
    fetchAdminJson.mockResolvedValue(ok(ORDERS));
    const trail = await loadRecordTrail("order", "gone", opened("via=orders&status=paid"));
    expect(trail.pager).toBeNull();
    expect(trail.list?.href).toBe("/orders?status=paid");
  });

  it("shows no pager when the list cannot be read", async () => {
    fetchAdminJson.mockResolvedValue({ status: "failed" });
    const trail = await loadRecordTrail("order", "o1", opened("via=orders"));
    expect(trail.pager).toBeNull();
  });

  it("opens each order of a disputes list once, at its payment section", async () => {
    fetchAdminJson.mockResolvedValue(
      ok({ items: [{ orderId: "o1" }, { orderId: "o1" }, { orderId: "o2" }] }),
    );
    const trail = await loadRecordTrail("order", "o1", opened("via=disputes"));
    expect(trail.pager).toMatchObject({ total: 2, nextHref: "/orders/o2#payment" });
    expect(trail.list).toEqual({ label: "Disputes", href: "/disputes" });
  });

  it("names an enquiry by its kind and id", async () => {
    fetchAdminJson.mockResolvedValue(
      ok({
        items: [
          { kind: "art", id: "e1" },
          { kind: "shop", id: "e1" },
        ],
      }),
    );
    const trail = await loadRecordTrail("enquiry", "shop/e1", opened("via=enquiries"));
    expect(trail.pager).toMatchObject({ position: 2, previousHref: "/enquiries/art/e1" });
  });

  it("pages leads in the order the table opens in, newest seen first", async () => {
    fetchAdminJson.mockResolvedValue(
      ok({
        items: [
          { leadId: "old", lastSeenAt: "2026-11-01T00:00:00Z" },
          { leadId: "new", lastSeenAt: "2026-12-01T00:00:00Z" },
        ],
      }),
    );
    const trail = await loadRecordTrail("lead", "new", opened("via=leads"));
    expect(trail.pager).toMatchObject({ position: 1, nextHref: "/leads/old" });
  });

  it.each([
    ["nothing", undefined],
    ["an unknown list", "via=nowhere"],
    ["a list of another kind of record", "via=artworks"],
    ["an inherited property name", "via=constructor"],
  ])("ignores %s", async (_, list) => {
    const trail = await loadRecordTrail("order", "o1", Promise.resolve({ list }));
    expect(trail).toEqual({ list: null, noun: "order", pager: null });
    expect(fetchAdminJson).not.toHaveBeenCalled();
  });
});
