import type { Lot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { listLotsForPublicApi } from "./lot-public-api.js";
import type { LotServiceDeps } from "./lot-types.js";

const lot = (id: string, saleId: string): Lot =>
  ({ id, saleId, status: "active", auctionType: "english" }) as Lot;

function deps(deliveryMode: Sale["deliveryMode"]) {
  const findByIds = vi.fn(async () => [{ id: "s1", deliveryMode } as Sale]);
  const value = {
    lotRepo: { list: vi.fn(async () => [lot("a", "s1")]) },
    saleRepo: { findByIds },
    saleChannelReader: null,
    publicLotResults: { pendingAmong: async () => new Set<string>() },
  } as unknown as LotServiceDeps;
  return { value, findByIds };
}

const BASE = { limit: 10, offset: 0, resolveImages: false };

describe("public lot lists and the sale's room", () => {
  it("makes no extra sale read for a list of one sale", async () => {
    const { value, findByIds } = deps("online");
    await listLotsForPublicApi(value, { ...BASE, saleId: "s1" }, undefined);
    expect(findByIds).not.toHaveBeenCalled();
  });

  it("tells a lot of an in-room-only sale in a sale-less list", async () => {
    const { value, findByIds } = deps("onsite");
    const { data } = await listLotsForPublicApi(value, BASE, undefined);
    expect(findByIds).toHaveBeenCalledOnce();
    expect(data[0]).toMatchObject({ inRoomOnly: true });
  });
});
