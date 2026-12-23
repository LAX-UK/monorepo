import { describe, expect, it } from "vitest";
import { parseAdminSaleReadinessRow } from "./admin-sale-readiness.schema";

const base = { saleId: "s1", title: "Sale", href: "/admin/sales/s1" };

describe("parseAdminSaleReadinessRow", () => {
  it("reads a row from before department, cover and progress existed", () => {
    expect(parseAdminSaleReadinessRow(base)).toMatchObject({
      closesAt: null,
      department: null,
      coverUrl: null,
      live: null,
    });
  });

  it("keeps the department, closing time, cover URL and live progress", () => {
    const row = parseAdminSaleReadinessRow({
      ...base,
      closesAt: "2026-12-21T18:00:00.000Z",
      department: "watches-clocks",
      coverUrl: "https://cdn.example.test/cover.jpg",
      live: {
        firstLotClosesAt: null,
        lot: { number: 17, of: 180 },
        sold: 16,
        bids: 1412,
        bidders: 324,
        hammerPence: 21_300_000,
      },
    });
    expect(row).toMatchObject({
      closesAt: "2026-12-21T18:00:00.000Z",
      department: "watches-clocks",
      coverUrl: "https://cdn.example.test/cover.jpg",
      live: {
        lot: { number: 17, of: 180 },
        sold: 16,
        bids: 1412,
        bidders: 324,
        hammerPence: 21_300_000,
      },
    });
  });

  it("leaves hammer absent when the API sent none, never 0", () => {
    const row = parseAdminSaleReadinessRow({
      ...base,
      live: {
        firstLotClosesAt: "2026-12-21T18:00:00.000Z",
        lot: null,
        sold: null,
        bids: 3,
        bidders: 2,
      },
    });
    expect(row?.live).toEqual({
      firstLotClosesAt: "2026-12-21T18:00:00.000Z",
      lot: null,
      sold: null,
      bids: 3,
      bidders: 2,
    });
  });
});
