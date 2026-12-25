import type { CreditNoteRefundPort, TargetMode } from "@auction/accounting-domain";
import type {
  DirectBankRefundBooksRecord,
  DirectBankRefundDue,
  DirectBankRefundRow,
  IDirectBankRefundBooks,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { ACCOUNTING_ALERTS } from "./accounting-alerts.js";
import { AccountingDirectBankRefund } from "./accounting-direct-bank-refund.service.js";

const NOTE = {
  kind: "credit_note",
  product: "bid",
  entity: "london_auction_xchange",
  reference: "LAX-BID-CN-dft-1",
  contactReference: "LAX-BID-CON-1",
  issuedOn: "2026-11-13",
  totals: { grossPence: 25_000 },
};

function due(over: Partial<DirectBankRefundRow> = {}, mode: TargetMode = "test_org") {
  return {
    refund: {
      id: "refund-1",
      creditNoteReference: "LAX-BID-CN-dft-1",
      amountPence: 12_000,
      paidOn: "2026-12-02",
      sortCode: "123456",
      accountLast4: "4321",
      ...over,
    } as DirectBankRefundRow,
    creditNote: { document: NOTE, target: { mode } },
  } as unknown as DirectBankRefundDue;
}

function setup(
  items: DirectBankRefundDue[],
  port: CreditNoteRefundPort,
  opts: { alerts?: boolean } = {},
) {
  const records: DirectBankRefundBooksRecord[] = [];
  const refunds: IDirectBankRefundBooks = {
    listDue: async () => ({ due: items, unreadable: [] }),
    settleExclusively: async (_id, step) => {
      const record = await step();
      if (record === null) return "skipped";
      records.push(record);
      return "settled";
    },
  };
  const log = { info: vi.fn(), warn: vi.fn() };
  const alerts = { raise: vi.fn() };
  const service = new AccountingDirectBankRefund({
    refunds,
    settings: { read: async () => ({ ok: true, value: { bid: { books: "test_org" } } }) } as never,
    portsByMode: { test_org: port, dry_run: port },
    log,
    ...(opts.alerts ? { alerts } : {}),
  });
  return { service, records, log, alerts };
}

describe("AccountingDirectBankRefund", () => {
  it("asks the books for a refund from the bank of exactly the amount paid", async () => {
    const refundCreditNote = vi.fn(async () => ({ status: "refunded", rehearsal: false }) as const);
    const { service, records } = setup([due()], { refundCreditNote });
    expect(await service.tick()).toEqual({ refunded: 1, refused: 0 });
    expect(refundCreditNote).toHaveBeenCalledWith(
      expect.objectContaining({
        account: "bank",
        amountPence: 12_000,
        refundedOn: "2026-12-02",
        creditNoteReference: "LAX-BID-CN-dft-1",
      }),
    );
    expect(records).toEqual([{ outcome: "refunded", rehearsal: false }]);
  });

  it("counts an answer the books already held as refunded, and records it as such", async () => {
    const { service, records } = setup([due()], {
      refundCreditNote: async () => ({ status: "already_refunded", rehearsal: false }),
    });
    expect(await service.tick()).toEqual({ refunded: 1, refused: 0 });
    expect(records[0]?.outcome).toBe("already_refunded");
  });

  it("records nothing when the books' answer is unknown, so the next run asks again", async () => {
    const { service, records, log } = setup([due()], {
      refundCreditNote: async () => ({ status: "unknown", detail: "timeout" }),
    });
    expect(await service.tick()).toEqual({ refunded: 0, refused: 0 });
    expect(records).toEqual([]);
    expect(log.warn).toHaveBeenCalledWith(
      { refundId: "refund-1", mode: "test_org", detail: "timeout" },
      "accounting_direct_bank_refund_unknown",
    );
  });

  it("records a refusal and raises the alert, naming the refund and credit note but no account", async () => {
    const { service, records, alerts } = setup(
      [due()],
      {
        refundCreditNote: async () => ({
          status: "rejected",
          reason: "zoho_books_credit_note_refund_differs",
        }),
      },
      { alerts: true },
    );
    expect(await service.tick()).toEqual({ refunded: 0, refused: 1 });
    expect(records[0]).toMatchObject({ outcome: "rejected" });
    expect(alerts.raise).toHaveBeenCalledWith(ACCOUNTING_ALERTS.directBankRefundRefused, {
      refundId: "refund-1",
      creditNoteReference: "LAX-BID-CN-dft-1",
      mode: "test_org",
      reason: "zoho_books_credit_note_refund_differs",
    });
    expect(JSON.stringify(alerts.raise.mock.calls)).not.toMatch(/123456|4321/);
  });

  it("refuses without calling the books when the refund cannot be planned", async () => {
    const refundCreditNote = vi.fn();
    const { service, records } = setup([due({ amountPence: 30_000 })], { refundCreditNote });
    expect(await service.tick()).toEqual({ refunded: 0, refused: 1 });
    expect(refundCreditNote).not.toHaveBeenCalled();
    expect(records[0]).toMatchObject({
      outcome: "rejected",
      reason: "accounting_direct_bank_refund_more_than_gross",
    });
  });

  it("records a rehearsal for a dry run", async () => {
    const { service, records } = setup([due({}, "dry_run")], {
      refundCreditNote: async () => ({ status: "refunded", rehearsal: true }),
    });
    await service.tick();
    expect(records).toEqual([{ outcome: "refunded", rehearsal: true }]);
  });
});
