import {
  coverTitleView,
  creditLotOf,
  latestSoldCoverLot,
  sellCoverView,
} from "@/lib/sell-pages/sell-cover";
import type { Lot, PageCoverPick } from "@auction/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function lot(id: string, over: Partial<Lot> = {}): Lot {
  return {
    id,
    title: `Work ${id}`,
    lotNumber: 12,
    status: "ended",
    hasWinner: true,
    currentPrice: "1000.00",
    buyerPremiumRate: "0.2",
    images: [`lots/${id}.jpg`],
    imageAssets: [{ width: 1200, height: 900 }],
    ...over,
  } as unknown as Lot;
}

const PICK: PageCoverPick = {
  pageKey: "sell",
  imageKey: "covers/sell.jpg",
  width: 3000,
  height: 1500,
  focal: { x: 0.5, y: 0.5 },
  phoneCrop: null,
  look: "photo",
  creditLotId: "l1",
  alt: null,
};

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "https://cdn.test"));
afterEach(() => vi.unstubAllEnvs());

describe("creditLotOf", () => {
  it("names a sold lot with its price including the premium", () => {
    expect(creditLotOf(lot("a"))).toMatchObject({ id: "a", lotNumber: 12, soldPrice: "1200.00" });
  });

  it("gives no credit for an unsold lot, a lot without a number or one run on ATG", () => {
    expect(creditLotOf(lot("a", { hasWinner: false }))).toBeNull();
    expect(creditLotOf(lot("a", { lotNumber: null }))).toBeNull();
    expect(creditLotOf({ ...lot("a"), atgSaleState: "closed" } as never)).toBeNull();
    expect(creditLotOf(null)).toBeNull();
  });
});

describe("latestSoldCoverLot", () => {
  it("takes the first lot that has a picture and a number, with its size", () => {
    const found = latestSoldCoverLot([
      lot("bare", { images: [] }),
      lot("unnumbered", { lotNumber: null }),
      lot("ok"),
    ]);
    expect(found).toMatchObject({
      id: "ok",
      image: { key: "lots/ok.jpg", width: 1200, height: 900 },
    });
  });

  it("is null when no lot qualifies", () => {
    expect(latestSoldCoverLot([])).toBeNull();
  });
});

describe("coverTitleView", () => {
  it("is plain for a plain cover and for a picture with no address", () => {
    expect(coverTitleView({ look: "plain" }, "Sell")).toEqual({ look: "plain" });
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "");
    expect(
      coverTitleView(
        {
          look: "photo",
          image: { key: "covers/a.jpg", width: 1, height: 1 },
          focal: { x: 0.5, y: 0.5 },
          crop: null,
          credit: null,
          alt: null,
        },
        "Sell",
      ),
    ).toEqual({ look: "plain" });
  });

  const resolved = (look: "photo" | "object", alt: string | null) =>
    ({
      look,
      image: { key: "covers/a.jpg", width: 1, height: 1 },
      focal: { x: 0.5, y: 0.5 },
      crop: null,
      credit: null,
      alt,
    }) as const;

  it("describes an object cover with the page title when staff gave no description", () => {
    expect(coverTitleView(resolved("object", null), "Watches")).toMatchObject({ alt: "Watches" });
    expect(coverTitleView(resolved("object", "A Rolex"), "Watches")).toMatchObject({
      alt: "A Rolex",
    });
  });

  it("leaves a photo with no description decorative", () => {
    expect(coverTitleView(resolved("photo", null), "Prints")).toMatchObject({ alt: "" });
  });
});

describe("sellCoverView", () => {
  const base = {
    page: { kind: "general", page: "sell" } as const,
    title: "Sell",
    staffPick: null,
    staffPickLot: null,
    departmentImageKey: null,
    soldLots: [] as Lot[],
  };

  it("shows the staff pick as chosen, credited to its lot with a link", () => {
    const view = sellCoverView({ ...base, staffPick: PICK, staffPickLot: lot("l1") });
    expect(view).toMatchObject({ look: "photo", src: "https://cdn.test/covers/sell.jpg" });
    expect(view.look !== "plain" && view.credit?.text).toContain("Lot 12 · Work l1 · Sold for");
    expect(view.look !== "plain" && view.credit?.href).toBe("/lot/work-l1/l1");
  });

  it("shows a pick whose lot cannot be read, without a credit", () => {
    const view = sellCoverView({ ...base, staffPick: PICK });
    expect(view).toMatchObject({ look: "photo", credit: null });
  });

  it("falls to the latest sold lot as an object, then to the plain title", () => {
    expect(sellCoverView({ ...base, soldLots: [lot("s1")] })).toMatchObject({
      look: "object",
      alt: "Sell",
    });
    expect(sellCoverView(base)).toEqual({ look: "plain" });
  });

  it("shows a department's picture in the look of its display style", () => {
    const dept = (slug: string) =>
      sellCoverView({
        ...base,
        page: { kind: "department", slug },
        departmentImageKey: "categories/x.jpg",
      });
    expect(dept("fine-prints")).toMatchObject({ look: "photo" });
    expect(dept("motor-cars")).toMatchObject({ look: "object" });
    expect(dept("watches-clocks")).toMatchObject({ look: "object" });
  });

  it("never shows a hatched band: a department with no picture and no sold work is plain", () => {
    expect(sellCoverView({ ...base, page: { kind: "department", slug: "estate" } })).toEqual({
      look: "plain",
    });
  });
});
