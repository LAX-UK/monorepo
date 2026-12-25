import { describe, expect, it, vi } from "vitest";
import { ensureSoldLotInvoices } from "./ensure-sold-lot-invoices.js";
import type { EnsureLotInvoiceResult } from "./lot-invoice-initiation.service.js";
import { LOT_INVOICE_NOT_RAISED_REASONS, lotInvoiceFollowUp } from "./lot-invoice-outcome.js";

/** A backlog the way the repository serves it: oldest first, paged by the lot before it. */
function backlog(ids: string[]) {
  return {
    listSoldLotsMissingPayment: vi.fn(async (limit: number, afterLotId?: string) => {
      const start = afterLotId ? ids.indexOf(afterLotId) + 1 : 0;
      return ids.slice(start, start + limit);
    }),
  };
}

describe("ensureSoldLotInvoices", () => {
  it("reaches lots behind a full page of lots that cannot be invoiced", async () => {
    const stuck = Array.from({ length: 4 }, (_, i) => `stuck-${i}`);
    const lots = backlog([...stuck, "fresh-1", "fresh-2"]);
    const ensureForLot = vi.fn(
      async (lotId: string): Promise<EnsureLotInvoiceResult> =>
        lotId.startsWith("stuck")
          ? { created: false, reason: "missing_seller_legal_entity", lotId }
          : { created: true, paymentId: `pay-${lotId}`, lotId },
    );

    const result = await ensureSoldLotInvoices(
      { lots, invoices: { ensureForLot } },
      { pageSize: 2 },
    );

    expect(ensureForLot).toHaveBeenCalledWith("fresh-2");
    expect(result).toMatchObject({ processed: 6, created: 2, failed: 0, needsStaff: 4 });
  });

  it("counts a lot that throws as failed and carries on", async () => {
    const ensureForLot = vi.fn(async (lotId: string): Promise<EnsureLotInvoiceResult> => {
      if (lotId === "a") throw new Error("db down");
      return { created: true, lotId };
    });

    const result = await ensureSoldLotInvoices(
      { lots: backlog(["a", "b"]), invoices: { ensureForLot } },
      { pageSize: 5 },
    );

    expect(result).toMatchObject({ processed: 2, created: 1, failed: 1, needsStaff: 0 });
    expect(result.results[0]).toEqual({ created: false, lotId: "a", error: "db down" });
  });

  it("stops after the page limit", async () => {
    const lots = backlog(["a", "b", "c", "d", "e", "f"]);
    const ensureForLot = vi.fn(
      async (lotId: string): Promise<EnsureLotInvoiceResult> => ({ created: true, lotId }),
    );

    const result = await ensureSoldLotInvoices(
      { lots, invoices: { ensureForLot } },
      { pageSize: 2, maxPages: 2 },
    );

    expect(result.processed).toBe(4);
  });

  it("says so when it stops with lots still waiting, and not when it reached the end", async () => {
    const ensureForLot = vi.fn(
      async (lotId: string): Promise<EnsureLotInvoiceResult> => ({ created: true, lotId }),
    );
    const observer = { backlogTruncated: vi.fn() };

    await ensureSoldLotInvoices(
      { lots: backlog(["a", "b", "c", "d", "e"]), invoices: { ensureForLot }, observer },
      { pageSize: 2, maxPages: 2 },
    );
    expect(observer.backlogTruncated).toHaveBeenCalledWith({ pages: 2, processed: 4 });

    observer.backlogTruncated.mockClear();
    await ensureSoldLotInvoices(
      { lots: backlog(["a", "b", "c"]), invoices: { ensureForLot }, observer },
      { pageSize: 2, maxPages: 2 },
    );
    expect(observer.backlogTruncated).not.toHaveBeenCalled();
  });
});

describe("lotInvoiceFollowUp", () => {
  it("asks for a person exactly when the data needs fixing", () => {
    const staff = LOT_INVOICE_NOT_RAISED_REASONS.filter((r) => lotInvoiceFollowUp(r) === "staff");
    expect(staff).toEqual([
      "missing_buyer_legal_entity",
      "missing_seller_legal_entity",
      "invalid_payment_amount",
      "hammer_above_bid_ceiling",
    ]);
  });
});
