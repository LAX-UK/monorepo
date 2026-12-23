import { adminSaleListRowsSchema } from "@/lib/data/http/admin-sale-registrations.schema";
import { describe, expect, it } from "vitest";
import { toAdminSaleBoardRow } from "./admin-sales.vm";

const saleJson = {
  id: "s1",
  title: "Contemporary Art & Prints",
  status: "draft",
  deliveryMode: "online",
  coverImages: [],
  startTime: "2026-12-01T10:00:00Z",
  endTime: "2026-12-08T10:00:00Z",
  buyerPremiumRate: "0",
  createdAt: "2026-11-01T10:00:00Z",
  updatedAt: "2026-11-01T10:00:00Z",
};

const previewLot = (id: string) => ({ id, lotNumber: 1, title: id, status: "draft" });

describe("staff sales list lot count", () => {
  it("shows the sale's real lot count, not the length of the capped preview", () => {
    const [row] = adminSaleListRowsSchema.parse([
      { sale: saleJson, lots: ["a", "b", "c", "d"].map(previewLot), lotCount: 265 },
    ]);
    if (!row) throw new Error("row missing");

    expect(toAdminSaleBoardRow(row).lotCount).toBe(265);
  });

  it("is a real 0 for a sale without lots", () => {
    const [row] = adminSaleListRowsSchema.parse([{ sale: saleJson, lots: [], lotCount: 0 }]);
    if (!row) throw new Error("row missing");

    expect(toAdminSaleBoardRow(row).lotCount).toBe(0);
  });

  it("rejects a list row without a count instead of guessing from the preview", () => {
    expect(() =>
      adminSaleListRowsSchema.parse([{ sale: saleJson, lots: [previewLot("a")] }]),
    ).toThrow();
  });
});
