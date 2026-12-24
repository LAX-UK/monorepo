import { describe, expect, it, vi } from "vitest";
import { composeMenuSellPromo } from "./menu-sell-promo.composer";

vi.mock("@/lib/media/resolve-media-src", () => ({
  resolveMediaSrc: (key: string) => `https://media.test/${key}`,
}));

const pick = {
  pageKey: "sell" as const,
  imageKey: "covers/sell.jpg",
  width: 2400,
  height: 1600,
  focal: { x: 0.5, y: 0.5 },
  phoneCrop: null,
  look: "photo" as const,
  creditLotId: null,
  alt: null,
};

describe("composeMenuSellPromo", () => {
  it("reads the Sell cover once and builds the promo", async () => {
    const read = vi.fn(async () => pick);
    const promo = await composeMenuSellPromo(read);
    expect(read).toHaveBeenCalledExactlyOnceWith("sell");
    expect(promo?.title).toBe("Start a submission");
  });

  it("is none with no cover", async () => {
    expect(await composeMenuSellPromo(async () => null)).toBeNull();
  });

  it("is none when the read fails", async () => {
    const read = async () => {
      throw new Error("down");
    };
    expect(await composeMenuSellPromo(read)).toBeNull();
  });

  it("is none after the timeout, so a slow read never holds the header", async () => {
    const slow = () => new Promise<typeof pick>((resolve) => setTimeout(() => resolve(pick), 200));
    expect(await composeMenuSellPromo(slow, { timeoutMs: 10 })).toBeNull();
  });
});
