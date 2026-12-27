import type { SaleStaffRead } from "@auction/domain";
import type { ISaleRepository } from "@auction/persistence";
import type { Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import type { IExportStaffStateReader } from "./ports/staff-state.js";
import { createSalesProvider } from "./sales.provider.js";

const NOW = new Date("2026-12-12T10:00:00.000Z");
const staff = { userId: "u1", userRole: "staff", userStaffRoles: ["sales_manager"] } as never;

const sale = (patch: Partial<Sale>): Sale =>
  ({
    id: "sale_1",
    title: "Winter sale",
    status: "draft",
    deliveryMode: "online",
    startTime: new Date("2026-12-01T10:00:00.000Z"),
    endTime: new Date("2026-12-20T10:00:00.000Z"),
    createdAt: new Date("2026-11-01T10:00:00.000Z"),
    ...patch,
  }) as Sale;

/** A draft sale ATG owns: published on ATG, open now, last checked a minute ago. */
const atgOwnedRead: SaleStaffRead = {
  atgAuctionType: "Timed",
  state: {
    status: "draft",
    startTime: "2026-12-01T10:00:00.000Z",
    endTime: "2026-12-20T10:00:00.000Z",
    atgSyncEnabled: true,
    sellingPlatform: "atg",
    atgRemoteStatus: "published",
    atgLinked: true,
    atgLotCount: 265,
    atgEndedLotCount: 0,
    atgSoldLotCount: 0,
    atgLastPolledAt: "2026-12-12T09:59:00.000Z",
  },
};

function setup(rows: Sale[], reads: Map<string, SaleStaffRead> = new Map()) {
  const list = vi.fn(async (f: { offset: number }) => (f.offset === 0 ? rows : []));
  const countMatching = vi.fn(async () => rows.length);
  const forSales = vi.fn(async () => reads);
  const staffState: IExportStaffStateReader = { forSales, forLots: vi.fn() };
  const provider = createSalesProvider(
    { list, countMatching } as unknown as ISaleRepository,
    staffState,
    () => NOW,
  );
  return { provider, list, countMatching, forSales };
}

async function collect(gen: AsyncGenerator<Record<string, unknown>>) {
  const out: Record<string, unknown>[] = [];
  for await (const row of gen) out.push(row);
  return out;
}

describe("sales export", () => {
  it("keeps the stored status and adds the state staff see and where the sale runs", async () => {
    const { provider } = setup(
      [sale({ id: "atg" }), sale({ id: "lax", status: "scheduled" })],
      new Map([["atg", atgOwnedRead]]),
    );
    const rows = await collect(provider.streamRows(staff, {}));
    expect(rows[0]).toMatchObject({ id: "atg", status: "draft", state: "Live", sellsOn: "ATG" });
    expect(rows[1]).toMatchObject({
      id: "lax",
      status: "scheduled",
      state: "Upcoming",
      sellsOn: "lax bid",
    });
  });

  it("labels a stale ATG sale as the list does", async () => {
    const stale: SaleStaffRead = {
      ...atgOwnedRead,
      state: { ...atgOwnedRead.state, atgLastPolledAt: "2026-12-12T07:00:00.000Z" },
    };
    const { provider } = setup([sale({ id: "atg" })], new Map([["atg", stale]]));
    const [row] = await collect(provider.streamRows(staff, {}));
    expect(row).toMatchObject({ state: "Not confirmed", sellsOn: "ATG" });
  });

  it("names the columns, with the new ones at the end", () => {
    const { provider } = setup([]);
    expect(provider.columns(staff, {}).map((c) => c.header)).toEqual([
      "id",
      "title",
      "status",
      "delivery_mode",
      "start_time",
      "end_time",
      "created_at",
      "state",
      "sells_on",
    ]);
  });

  it("filters by the staff state at one reading of the clock, for the count and the rows", async () => {
    const { provider, list, countMatching } = setup([sale({})]);
    await provider.estimateCount(staff, { staffState: "live", needsSetup: "1" });
    expect(countMatching).toHaveBeenCalledWith({
      staffState: { bucket: "live", now: NOW },
      needsSetup: true,
      searchStaffFields: true,
    });
    await collect(provider.streamRows(staff, { staffState: "live", q: "winter" }));
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({
        staffState: { bucket: "live", now: NOW },
        q: "winter",
        searchStaffFields: true,
      }),
    );
  });

  it("reads the staff state once per page, not once per row", async () => {
    const { provider, forSales } = setup([sale({ id: "a" }), sale({ id: "b" }), sale({ id: "c" })]);
    await collect(provider.streamRows(staff, {}));
    expect(forSales).toHaveBeenCalledTimes(1);
  });

  it("refuses people without catalogue access", () => {
    const { provider } = setup([]);
    const client = { userId: "u2", userRole: "client", userStaffRoles: [] } as never;
    expect(() => provider.authorize(client, {})).toThrow();
  });
});
