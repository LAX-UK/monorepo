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
    booksBills: [{ documentId: "d1", payoutId: "o2", state: "pending" }],
  },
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
    expect(lines.join("\n")).toContain(
      "REPORT ONLY, seller s1: open payouts would combine onto o1",
    );
    expect(lines.join("\n")).toContain("move line l1 (sale, £40.00)");
    expect(lines.join("\n")).toContain("REPORT ONLY, Books bill d1 (pending) of payout o2");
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
