import {
  SELL_PROMO_LINE,
  SELL_PROMO_TITLE,
  selectMenuSellPromo,
} from "@/lib/marketing/menu-sell-promo";
import { sellIntakeHref } from "@/lib/marketing/sell-intake";
import type { PageCoverPick } from "@auction/types";
import { describe, expect, it, vi } from "vitest";

const resolveMediaSrc = vi.hoisted(() => vi.fn((key: string) => `https://media.test/${key}`));
vi.mock("@/lib/media/resolve-media-src", () => ({ resolveMediaSrc }));

const pick: PageCoverPick = {
  pageKey: "sell",
  imageKey: "covers/sell.jpg",
  width: 2400,
  height: 1600,
  focal: { x: 0.3, y: 0.6 },
  phoneCrop: null,
  look: "photo",
  creditLotId: null,
  alt: null,
};

describe("selectMenuSellPromo", () => {
  it("is the approved words over the Sell cover, led to the submission", () => {
    expect(selectMenuSellPromo(pick)).toEqual({
      href: sellIntakeHref(),
      title: "Start a submission",
      line: "Free valuation from our specialists",
      picture: { kind: "cover", src: "covers/sell.jpg", focal: { x: 0.3, y: 0.6 } },
    });
    expect(SELL_PROMO_TITLE).toBe("Start a submission");
    expect(SELL_PROMO_LINE).toBe("Free valuation from our specialists");
  });

  it("is none when staff set no Sell cover", () => {
    expect(selectMenuSellPromo(null)).toBeNull();
  });

  it("is none when the picture's address cannot be built", () => {
    resolveMediaSrc.mockReturnValueOnce("");
    expect(selectMenuSellPromo(pick)).toBeNull();
  });

  it("is none when the image route cannot resize the picture, as the tile would be hatched", () => {
    resolveMediaSrc.mockReturnValueOnce("/covers/sell.svg");
    expect(selectMenuSellPromo({ ...pick, imageKey: "covers/sell.svg" })).toBeNull();
  });
});
