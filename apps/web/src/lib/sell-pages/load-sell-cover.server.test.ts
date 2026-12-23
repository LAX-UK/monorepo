import { loadSellCover } from "@/lib/sell-pages/load-sell-cover.server";
import type { Lot } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getPublicPageCover: vi.fn(),
  getPublicLotById: vi.fn(),
  sellCoverView: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/data/http/page-covers.server", () => ({
  getPublicPageCover: mocks.getPublicPageCover,
}));
vi.mock("@/lib/data/http/public-catalogue.server", () => ({
  getPublicLotById: mocks.getPublicLotById,
}));
vi.mock("@/lib/sell-pages/sell-cover", () => ({ sellCoverView: mocks.sellCoverView }));

const SOLD = [{ id: "s1" }] as unknown as Lot[];

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getPublicPageCover.mockResolvedValue(null);
});

describe("loadSellCover", () => {
  it("builds the cover from the pick and the sold lots, with the page title", async () => {
    mocks.sellCoverView.mockReturnValue({ look: "plain" });
    await loadSellCover(Promise.resolve(SOLD), "Sell");
    expect(mocks.sellCoverView).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Sell", soldLots: SOLD, staffPick: null }),
    );
  });

  it("is a plain cover when building the view throws on a bad price or format", async () => {
    mocks.sellCoverView.mockImplementation(() => {
      throw new RangeError("Invalid price");
    });
    await expect(loadSellCover(Promise.resolve(SOLD), "Sell")).resolves.toEqual({ look: "plain" });
  });

  it("is a plain cover when the staff pick read throws", async () => {
    mocks.getPublicPageCover.mockRejectedValue(new Error("down"));
    await expect(loadSellCover(Promise.resolve(SOLD), "Sell")).resolves.toEqual({ look: "plain" });
  });

  it("reads the staff pick while the sold lots are still loading", async () => {
    mocks.sellCoverView.mockReturnValue({ look: "plain" });
    let release: (lots: Lot[]) => void = () => {};
    const sold = new Promise<Lot[]>((resolve) => {
      release = resolve;
    });
    const cover = loadSellCover(sold, "Sell");
    await vi.waitFor(() => expect(mocks.getPublicPageCover).toHaveBeenCalledWith("sell"));
    expect(mocks.sellCoverView).not.toHaveBeenCalled();
    release(SOLD);
    await cover;
    expect(mocks.sellCoverView).toHaveBeenCalledTimes(1);
  });
});
