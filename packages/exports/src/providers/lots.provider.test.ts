import type { LotStaffRead } from "@auction/domain";
import type { ILotRepository } from "@auction/persistence";
import type { Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { createLotsProvider } from "./lots.provider.js";
import type { IExportStaffStateReader } from "./ports/staff-state.js";

const NOW = new Date("2026-12-12T10:00:00.000Z");
const staff = { userId: "u1", userRole: "staff", userStaffRoles: ["sales_manager"] } as never;

const lot = (patch: Partial<Lot>): Lot =>
  ({
    id: "lot_1",
    lotNumber: 1,
    title: "A lot",
    status: "draft",
    saleId: "sale_1",
    sellerLegalEntityId: null,
    currentPrice: "0.00",
    winnerId: null,
    startTime: null,
    endTime: null,
    createdAt: new Date("2026-11-01T10:00:00.000Z"),
    ...patch,
  }) as Lot;

/** A lot sent to ATG, in a sale ATG owns that is open now. */
const liveOnAtg: LotStaffRead = {
  sale: {
    status: "draft",
    startTime: "2026-12-01T10:00:00.000Z",
    endTime: "2026-12-20T10:00:00.000Z",
    atgSyncEnabled: true,
    sellingPlatform: "atg",
    atgRemoteStatus: "published",
    atgLotCount: 2,
    atgEndedLotCount: 0,
    atgLastPolledAt: "2026-12-12T09:59:00.000Z",
  },
  outcome: "open",
  hammerPrice: null,
  numberOfBids: 0,
};

function setup(rows: Lot[], reads: Map<string, LotStaffRead> = new Map()) {
  const list = vi.fn(async (f: { offset: number }) => (f.offset === 0 ? rows : []));
  const countMatching = vi.fn(async () => rows.length);
  const forLots = vi.fn(async () => reads);
  const staffState: IExportStaffStateReader = { forSales: vi.fn(), forLots };
  const provider = createLotsProvider(
    { list, countMatching } as unknown as ILotRepository,
    staffState,
    () => NOW,
  );
  return { provider, list, countMatching, forLots };
}

async function collect(gen: AsyncGenerator<Record<string, unknown>>) {
  const out: Record<string, unknown>[] = [];
  for await (const row of gen) out.push(row);
  return out;
}

describe("lots export", () => {
  it("keeps the stored status and adds the state the Lots list shows", async () => {
    const { provider } = setup(
      [
        lot({ id: "atg" }),
        lot({ id: "draft" }),
        lot({ id: "sold", status: "ended", winnerId: "u9" }),
        lot({ id: "passed", status: "ended" }),
        lot({ id: "out", status: "cancelled" }),
      ],
      new Map([["atg", liveOnAtg]]),
    );
    const rows = await collect(provider.streamRows(staff, {}));
    expect(rows.map((r) => [r.id, r.status, r.state])).toEqual([
      ["atg", "draft", "Live"],
      ["draft", "draft", "Draft"],
      ["sold", "ended", "Sold"],
      ["passed", "ended", "Unsold"],
      ["out", "cancelled", "Withdrawn"],
    ]);
  });

  it("reads the status filters as staff see them, and the search as the list does", async () => {
    const { provider, list, countMatching } = setup([lot({})]);
    const filters = { status: "active", q: "vase", needsPhotos: "1", sellerId: "s1" } as never;
    await provider.estimateCount(staff, filters);
    expect(countMatching).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "active",
        search: "vase",
        needsPhotos: true,
        sellerLegalEntityId: "s1",
        staffNow: NOW,
      }),
    );
    await collect(provider.streamRows(staff, filters));
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ staffNow: NOW, search: "vase" }));
  });

  it("reads the staff state once per page, not once per row", async () => {
    const { provider, forLots } = setup([lot({ id: "a" }), lot({ id: "b" })]);
    await collect(provider.streamRows(staff, {}));
    expect(forLots).toHaveBeenCalledTimes(1);
  });

  it("refuses people without catalogue access", () => {
    const { provider } = setup([]);
    const client = { userId: "u2", userRole: "client", userStaffRoles: [] } as never;
    expect(() => provider.authorize(client, {})).toThrow();
  });
});
