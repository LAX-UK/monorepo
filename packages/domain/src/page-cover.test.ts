import type { PageCoverPick } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  type CoverCreditLot,
  type CoverSoldLot,
  PAGE_COVER_FALLBACK,
  type ResolvePageCoverInput,
  isCreditableCoverLot,
  pageCoverPictureIssue,
  resolvePageCover,
} from "./page-cover.js";

const format = { money: (amount: string, currency: string) => `${currency} ${amount}` };

const pick: PageCoverPick = {
  pageKey: "sell",
  imageKey: "pages/sell.jpg",
  width: 3000,
  height: 1500,
  focal: { x: 0.3, y: 0.6 },
  phoneCrop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
  look: "photo",
  creditLotId: "lot-7",
  alt: null,
};

const creditLot: CoverCreditLot = {
  id: "lot-7",
  title: "Blue Bowl",
  lotNumber: 12,
  soldPrice: "1200.00",
  currency: "GBP",
};

const soldLot: CoverSoldLot = {
  id: "lot-9",
  title: "Steel Watch",
  lotNumber: "4A",
  soldPrice: "5400.00",
  currency: "GBP",
  image: { key: "lots/watch.jpg", width: 1800, height: 2400 },
};

const base: ResolvePageCoverInput = {
  page: { kind: "general", page: "sell" },
  staffPick: null,
  staffPickCreditLot: null,
  departmentImageKey: null,
  latestSoldLot: null,
};

const department = (slug: string): ResolvePageCoverInput => ({
  ...base,
  page: { kind: "department", slug },
  departmentImageKey: "categories/hero.jpg",
});

describe("resolvePageCover", () => {
  it("uses the staff pick first, with the look staff chose", () => {
    const cover = resolvePageCover(
      { ...base, staffPick: pick, staffPickCreditLot: creditLot, latestSoldLot: soldLot },
      format,
    );
    expect(cover).toEqual({
      look: "photo",
      image: { key: "pages/sell.jpg", width: 3000, height: 1500 },
      focal: { x: 0.3, y: 0.6 },
      crop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
      credit: { text: "Lot 12 · Blue Bowl · Sold for GBP 1200.00", href: "/lot/blue-bowl/lot-7" },
      alt: null,
    });
  });

  it("keeps the object look when staff chose it", () => {
    const cover = resolvePageCover({ ...base, staffPick: { ...pick, look: "object" } }, format);
    expect(cover).toMatchObject({ look: "object", credit: null });
  });

  it("beats a department's own picture", () => {
    const cover = resolvePageCover({ ...department("paintings"), staffPick: pick }, format);
    expect(cover).toMatchObject({ look: "photo", image: { key: "pages/sell.jpg" } });
  });

  it.each([
    ["paintings", "photo"],
    ["photography", "photo"],
    ["sculpture", "object"],
    ["watches-clocks", "object"],
    ["books-manuscripts", "object"],
    ["motor-cars", "object"],
  ])("shows the %s department picture as %s", (slug, look) => {
    expect(resolvePageCover(department(slug), format)).toMatchObject({
      look,
      image: { key: "categories/hero.jpg", width: null, height: null },
      focal: { x: 0.5, y: 0.5 },
      crop: null,
      credit: null,
    });
  });

  it("describes an object department picture by the department, and a photo by nothing", () => {
    expect(resolvePageCover(department("sculpture"), format)).toMatchObject({ alt: "Sculpture" });
    expect(resolvePageCover(department("antiques"), format)).toMatchObject({ alt: "antiques" });
    expect(resolvePageCover(department("paintings"), format)).toMatchObject({ alt: null });
  });

  it("shows a department outside the fourteen as an object", () => {
    expect(resolvePageCover(department("antiques"), format)).toMatchObject({ look: "object" });
  });

  it("beats the latest sold lot with a department picture", () => {
    const cover = resolvePageCover({ ...department("paintings"), latestSoldLot: soldLot }, format);
    expect(cover).toMatchObject({ image: { key: "categories/hero.jpg" }, credit: null });
  });

  it("falls to the latest sold lot as an object, never a photo, with a credit", () => {
    const cover = resolvePageCover({ ...base, latestSoldLot: soldLot }, format);
    expect(cover).toEqual({
      look: "object",
      image: { key: "lots/watch.jpg", width: 1800, height: 2400 },
      focal: { x: 0.5, y: 0.5 },
      crop: null,
      credit: {
        text: "Lot 4A · Steel Watch · Sold for GBP 5400.00",
        href: "/lot/steel-watch/lot-9",
      },
      alt: null,
    });
  });

  it("describes an automatic sold lot by its title when no credit can be written", () => {
    const cover = resolvePageCover(
      { ...base, latestSoldLot: { ...soldLot, soldPrice: null } },
      format,
    );
    expect(cover).toMatchObject({ credit: null, alt: "Steel Watch" });
  });

  it("uses the sold lot for a wall department with no picture of its own", () => {
    const cover = resolvePageCover(
      { ...department("paintings"), departmentImageKey: null, latestSoldLot: soldLot },
      format,
    );
    expect(cover).toMatchObject({ look: "object", image: { key: "lots/watch.jpg" } });
  });

  it("ignores a department picture on a general page", () => {
    const cover = resolvePageCover({ ...base, departmentImageKey: "categories/hero.jpg" }, format);
    expect(cover).toEqual({ look: "plain" });
  });

  it("is a plain title when nothing is available", () => {
    expect(resolvePageCover(base, format)).toEqual({ look: "plain" });
    expect(resolvePageCover(department("paintings"), format)).toMatchObject({ look: "photo" });
    expect(
      resolvePageCover({ ...department("paintings"), departmentImageKey: null }, format),
    ).toEqual({ look: "plain" });
  });

  it("gives no credit for a lot without a sold price", () => {
    const unsold = { ...soldLot, soldPrice: null };
    expect(resolvePageCover({ ...base, latestSoldLot: unsold }, format)).toMatchObject({
      look: "object",
      credit: null,
    });
    expect(
      resolvePageCover(
        { ...base, staffPick: pick, staffPickCreditLot: { ...creditLot, soldPrice: null } },
        format,
      ),
    ).toMatchObject({ credit: null });
  });

  it("carries the staff pick's description of the picture", () => {
    const cover = resolvePageCover(
      { ...base, staffPick: { ...pick, look: "object", creditLotId: null, alt: "A blue bowl" } },
      format,
    );
    expect(cover).toMatchObject({ alt: "A blue bowl" });
  });

  it("follows each page's fallback: only a page that names the latest sold lot shows it", () => {
    expect(PAGE_COVER_FALLBACK).toEqual({
      sell: "latest_sold_lot",
      about: "plain",
      private_sales: "plain",
    });
    const about = { ...base, page: { kind: "general", page: "about" } as const };
    expect(resolvePageCover({ ...about, latestSoldLot: soldLot }, format)).toEqual({
      look: "plain",
    });
  });

  it("gives a staff pick no credit when it names no lot", () => {
    expect(resolvePageCover({ ...base, staffPick: pick }, format)).toMatchObject({ credit: null });
  });
});

describe("pageCoverPictureIssue", () => {
  it("warns about a photo cover under 2000px wide", () => {
    expect(pageCoverPictureIssue("photo", 1999)).toEqual({
      code: "photo_below_min_width",
      width: 1999,
      need: 2000,
    });
  });

  it("accepts 2000px and wider", () => {
    expect(pageCoverPictureIssue("photo", 2000)).toBeNull();
  });

  it("does not warn about the object look at any width", () => {
    expect(pageCoverPictureIssue("object", 600)).toBeNull();
  });
});

describe("isCreditableCoverLot", () => {
  it("accepts a lot that ended with a winner", () => {
    expect(isCreditableCoverLot({ status: "ended", hasWinner: true })).toBe(true);
  });

  it.each(["draft", "scheduled", "active", "cancelled", "voided"] as const)(
    "refuses a %s lot",
    (status) => {
      expect(isCreditableCoverLot({ status, hasWinner: true })).toBe(false);
    },
  );

  it("refuses an ended lot nobody won", () => {
    expect(isCreditableCoverLot({ status: "ended", hasWinner: false })).toBe(false);
  });
});
