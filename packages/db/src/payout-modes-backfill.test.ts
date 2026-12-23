import { describe, expect, it } from "vitest";
import { formatPayoutModesReport } from "./payout-modes-backfill-format.js";
import { applyPayoutModesBackfill, reportPayoutModesBackfill } from "./payout-modes-backfill.js";
import type { PayoutModesReport } from "./payout-modes-backfill.js";
import { parsePayoutModesBackfillArgs } from "./scripts/backfill-payout-modes-args.js";

const report: PayoutModesReport = {
  payouts: [
    {
      payoutId: "p1",
      legalEntityId: "s1",
      status: "paid",
      netMinor: 10000,
      reversedMinor: 30000,
      stripeTransferId: "tr_1",
      bucket: "stripe_transfer",
      addsDisbursement: true,
      setsPaidMethod: "stripe",
      markedPaidByHand: true,
    },
    {
      payoutId: "p2",
      legalEntityId: "s1",
      status: "paid",
      netMinor: 25000,
      reversedMinor: 0,
      stripeTransferId: "BACS ref 4471 for Marchmont",
      bucket: "unclassified",
      addsDisbursement: false,
      setsPaidMethod: null,
      markedPaidByHand: false,
    },
  ],
  counts: {
    legacyStripeDisbursements: 1,
    legacyOutsideStripeDisbursements: 0,
    paidMethodStripe: 1,
    paidMethodOutsideStripe: 0,
    paidMethodNone: 0,
    unclassified: 1,
  },
  combine: {
    sellers: [
      {
        legalEntityId: "s1",
        keepPayoutId: "o1",
        keptNetMinor: 10000,
        newNetMinor: 14000,
        closing: [
          {
            payoutId: "o2",
            netMinor: 4000,
            lines: [{ lineId: "l1", kind: "sale", amountMinor: 4000 }],
          },
        ],
      },
    ],
    booksBills: [
      {
        documentId: "d1",
        payoutId: "o2",
        state: "pending",
        target: "books/dry_run",
        billMinor: 4000,
        payoutNetMinor: 4000,
        figuresMoved: false,
        voidable: true,
        rebilledAs: null,
        closedInto: "o1",
      },
      {
        documentId: "d2",
        payoutId: "o1",
        state: "needs_review",
        target: null,
        billMinor: 10000,
        payoutNetMinor: 9000,
        figuresMoved: true,
        voidable: true,
        rebilledAs: "LAX-BID-BILL-o1-2",
        closedInto: null,
      },
    ],
  },
  leftWithSentBill: [
    {
      documentId: "d3",
      payoutId: "o9",
      state: "issued",
      target: "books/live",
      billMinor: 500,
      payoutNetMinor: 500,
      figuresMoved: false,
      voidable: false,
      rebilledAs: null,
      closedInto: null,
    },
  ],
  leftOpenSellers: ["s9"],
  openIndex: { state: "blocked", sellers: 1 },
  clawbackPending: [{ payoutId: "c1", netMinor: -3000 }],
  statements: { payoutsWithStoredAddress: 2 },
};

describe("payout modes backfill arguments", () => {
  it("is a dry run unless --apply is given, with a 5 second lock timeout", () => {
    expect(parsePayoutModesBackfillArgs([])).toEqual({ apply: false, lockTimeoutMs: 5000 });
    expect(parsePayoutModesBackfillArgs(["--", "--apply", "--lock-timeout=10s"])).toEqual({
      apply: true,
      lockTimeoutMs: 10_000,
    });
  });

  it("refuses anything it does not know, so a typo never falls back to a dry run", () => {
    expect(() => parsePayoutModesBackfillArgs(["--aply"])).toThrow(/Unknown argument/);
    expect(() => parsePayoutModesBackfillArgs(["--lock-timeout=soon"])).toThrow(/Not a duration/);
    expect(() => parsePayoutModesBackfillArgs(["--apply", "--apply"])).toThrow(/more than once/);
  });
});

describe("payout modes backfill report", () => {
  it("lists each payout with what --apply would do, and marks what is only reported", () => {
    const lines = formatPayoutModesReport(report);
    expect(lines[0]).toContain("payout p1 (paid, net £100.00, reversed £300.00, transfer tr_1)");
    // Typed text is never printed: only its length.
    expect(lines[1]).toContain("transfer free text (27 chars)");
    expect(lines.join("\n")).not.toContain("Marchmont");
    expect(lines[0]).toContain("add legacy Stripe money movement; set paid_method stripe");
    expect(lines[0]).toContain("marked paid by hand with a typed transfer ID");
    expect(lines[1]).toContain("UNCLASSIFIED, left as it is");
    expect(lines.join("\n")).toContain("1 payout(s) no rule covers");
    const text = lines.join("\n");
    expect(text).toContain("seller s1: open payouts would combine onto o1");
    expect(text).toContain("move line l1 (sale, £40.00)");
    // Each cancelled bill says which payout it belongs to and where that payout is billed again.
    expect(text).toContain(
      "Books bill d1 (pending, books/dry_run) would be cancelled: payout o2 is closed into o1 and is never billed",
    );
    expect(text).toContain(
      "Books bill d2 (needs_review) would be cancelled: payout o1 is billed again as LAX-BID-BILL-o1-2 at its first exit from open, dated that day; its figures moved since: the bill was £100.00, the payout now nets £90.00",
    );
    expect(text).toContain("LEFT AS IT IS, Books bill d3 (issued, books/live) of payout o9");
    expect(text).toContain("LEFT AS IT IS, seller s9 keeps more than one open payout");
    expect(text).toContain(
      "one-open-payout index: NOT created, 1 seller(s) still keep several open payouts",
    );
    expect(lines.join("\n")).toContain("clawback_pending payout c1 (£-30.00) stays as it is");
  });
});

describe("applying the backfill", () => {
  it("rolls back and rethrows when a statement fails, leaving nothing half written", async () => {
    const calls: string[] = [];
    const client = {
      async query(text: string) {
        calls.push(text.trim().split(/\s+/)[0] ?? "");
        if (text.includes("INSERT INTO payout_disbursement") && calls.length > 4) {
          throw new Error("lock timeout");
        }
        return { rows: [], rowCount: 0 };
      },
    };
    await expect(applyPayoutModesBackfill(client)).rejects.toThrow("lock timeout");
    expect(calls[0]).toBe("BEGIN");
    expect(calls.at(-1)).toBe("ROLLBACK");
    expect(calls).not.toContain("COMMIT");
  });

  it("refuses a lock timeout that is not a whole number of milliseconds", async () => {
    const client = { query: async () => ({ rows: [] }) };
    await expect(applyPayoutModesBackfill(client, { lockTimeoutMs: -1 })).rejects.toThrow(
      RangeError,
    );
  });
});

describe("the dry-run report", () => {
  it("reads inside one repeatable-read read-only transaction and ends it", async () => {
    const calls: string[] = [];
    const client = {
      async query(text: string) {
        calls.push(text.trim().split(/\s+/).slice(0, 5).join(" "));
        return { rows: [{ n: 0 }] };
      },
    };
    await reportPayoutModesBackfill(client);
    expect(calls[0]).toBe("BEGIN ISOLATION LEVEL REPEATABLE READ");
    expect(calls.at(-1)).toBe("COMMIT");
  });
});
