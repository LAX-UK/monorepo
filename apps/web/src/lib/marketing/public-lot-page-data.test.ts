import type { LotPageShellData } from "@/lib/marketing/lot-page-data.service";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const getServerSaleroomStatus = vi.fn();
vi.mock("@/lib/data/http/saleroom-status.server", () => ({
  getServerSaleroomStatus: (...args: unknown[]) => getServerSaleroomStatus(...args),
}));
vi.mock("@/lib/data/http/artist-profile-public", () => ({}));
vi.mock("@/lib/data/http/public-catalogue.server", () => ({}));
vi.mock("@/lib/data/http/users-public.reader", () => ({}));

const { loadPublicLotSecondary } = await import("./public-lot-page-data");

function shell(deliveryMode: string): LotPageShellData {
  return {
    auction: { saleId: "sale-1" },
    saleBundle: { sale: { deliveryMode } },
  } as unknown as LotPageShellData;
}

const LIVE = { status: "live", currentLotId: "lot-9" };

describe("loadPublicLotSecondary", () => {
  beforeEach(() => {
    getServerSaleroomStatus.mockReset();
    getServerSaleroomStatus.mockResolvedValue(LIVE);
  });

  it.each(["hybrid", "onsite"])("reads the room's state for a %s sale", async (mode) => {
    const result = await loadPublicLotSecondary(shell(mode));
    expect(getServerSaleroomStatus).toHaveBeenCalledWith("sale-1");
    expect(result.initialSaleroomStatus).toEqual(LIVE);
  });

  it("does not read it for an online sale", async () => {
    const result = await loadPublicLotSecondary(shell("online"));
    expect(getServerSaleroomStatus).not.toHaveBeenCalled();
    expect(result.initialSaleroomStatus).toEqual({ status: "none", currentLotId: null });
  });
});
