import { saleShellDataSchema } from "@/lib/data/http/sales.schema";
import { describe, expect, it } from "vitest";

const sale = (status: string) => ({
  id: "sale-1",
  title: "Evening sale",
  status,
  startTime: "2026-01-01T10:00:00.000Z",
  endTime: "2026-01-02T10:00:00.000Z",
});

describe("saleShellDataSchema public status", () => {
  it("reads a sale that is over with every lot withdrawn as cancelled", () => {
    const shell = saleShellDataSchema.parse({
      sale: sale("ended"),
      lotTally: { total: 2, withdrawn: 2 },
    });
    expect(shell).toMatchObject({ publicStatus: "cancelled", withdrawnLotCount: 2 });
    expect(shell.sale.status).toBe("ended");
  });

  it("keeps the stored status when some lots were offered", () => {
    const shell = saleShellDataSchema.parse({
      sale: sale("ended"),
      lotTally: { total: 2, withdrawn: 1 },
    });
    expect(shell).toMatchObject({ publicStatus: "ended", withdrawnLotCount: 1 });
  });

  it("keeps the stored status when the API sends no tally", () => {
    const shell = saleShellDataSchema.parse({ sale: sale("cancelled") });
    expect(shell).toMatchObject({ publicStatus: "cancelled", withdrawnLotCount: 0 });
  });
});
