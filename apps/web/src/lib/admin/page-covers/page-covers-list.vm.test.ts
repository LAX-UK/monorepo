import type { AdminPageCover } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  pageCoverHref,
  pageCoverStatus,
  pictureSummary,
  toPageCoverRows,
} from "./page-covers-list.vm";

const sell: AdminPageCover = {
  pageKey: "sell",
  imageKey: "pages/sell.jpg",
  width: 3000,
  height: 1500,
  focal: { x: 0.5, y: 0.5 },
  phoneCrop: null,
  look: "object",
  creditLotId: null,
  alt: null,
  updatedAt: "2026-12-11T10:00:00.000Z",
  updatedBy: "user-1",
};

describe("toPageCoverRows", () => {
  it("lists Sell, About and Private sales in order, with a picture only where one is chosen", () => {
    const rows = toPageCoverRows({ sell });
    expect(rows.map((row) => row.page.key)).toEqual(["sell", "about", "private_sales"]);
    expect(rows.map((row) => row.pick?.pageKey ?? null)).toEqual(["sell", null, null]);
  });

  it("lists every page as automatic when the pictures could not load", () => {
    expect(toPageCoverRows(null).every((row) => row.pick === null)).toBe(true);
  });
});

describe("pageCoverHref", () => {
  it("opens the page's own form", () => {
    const [, , privateSales] = toPageCoverRows({});
    expect(privateSales && pageCoverHref(privateSales)).toBe(
      "/admin/settings/page-pictures/private_sales",
    );
  });
});

describe("pictureSummary", () => {
  it("names the look and size of a chosen picture", () => {
    const [row] = toPageCoverRows({ sell });
    expect(row && pictureSummary(row)).toEqual({
      primary: "Object cover",
      secondary: "3000 × 1500px",
    });
  });

  it("says what a page without a picture shows", () => {
    const [, about] = toPageCoverRows({});
    expect(about && pictureSummary(about)).toEqual({
      primary: "Shows a plain title",
      secondary: null,
    });
  });
});

describe("pageCoverStatus", () => {
  it("is automatic without a picture", () => {
    const [, about] = toPageCoverRows({});
    expect(about && pageCoverStatus(about)).toEqual({ label: "Automatic", tone: "neutral" });
  });

  it("is chosen for a picture that suits its look", () => {
    const [row] = toPageCoverRows({ sell: { ...sell, look: "photo" } });
    expect(row && pageCoverStatus(row)).toEqual({ label: "Picture chosen", tone: "success" });
  });

  it("warns about a photo cover under 2000px wide, but not an object cover", () => {
    const [photo] = toPageCoverRows({ sell: { ...sell, look: "photo", width: 1200 } });
    expect(photo && pageCoverStatus(photo)).toEqual({ label: "Narrow picture", tone: "warning" });
    const [object] = toPageCoverRows({ sell: { ...sell, look: "object", width: 1200 } });
    expect(object && pageCoverStatus(object)).toEqual({ label: "Picture chosen", tone: "success" });
  });
});
