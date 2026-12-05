import { describe, expect, it } from "vitest";
import {
  type AllocationOtherLine,
  type AllocationSale,
  allocatePayoutNet,
  mulDivHalfUp,
  netMatchesGrossLessFees,
} from "./payout-allocation.js";

const sale = (
  lineId: string,
  netMinor: number,
  chargeRemainingMinor: number | null = Number.MAX_SAFE_INTEGER,
): AllocationSale => ({
  lineId,
  netMinor,
  chargeRemainingMinor,
});
const other = (lineId: string, amountMinor: number, approved = false): AllocationOtherLine => ({
  lineId,
  amountMinor,
  approved,
});

function ok(result: ReturnType<typeof allocatePayoutNet>) {
  if (!result.ok) throw new Error(`refused: ${result.refusal.message}`);
  return result;
}

describe("mulDivHalfUp", () => {
  it.each([
    [1, 1, 2, 1], // 0.5 -> 1
    [1, 1, 3, 0], // 0.33 -> 0
    [2, 1, 3, 1], // 0.66 -> 1
    [5, 1, 10, 1], // 0.5 -> 1
    [4, 1, 10, 0], // 0.4 -> 0
    [3, 1, 2, 2], // 1.5 -> 2
    [0, 5, 7, 0],
    [7, 0, 7, 0],
    [7, 5, 0, 0],
  ])("%i x %i / %i = %i", (a, b, c, expected) => {
    expect(mulDivHalfUp(a, b, c)).toBe(expected);
  });
});

describe("allocatePayoutNet", () => {
  it("pays each sale its own net when nothing is taken off", () => {
    const result = ok(
      allocatePayoutNet({ sales: [sale("a", 700_00), sale("b", 300_00)], otherLines: [] }),
    );
    expect(result.transfers).toEqual([
      { lineId: "a", amountMinor: 700_00, send: true },
      { lineId: "b", amountMinor: 300_00, send: true },
    ]);
    expect(result.netMinor).toBe(1_000_00);
    expect(result.extraTransferMinor).toBe(0);
  });

  it("takes a refund off in proportion to each sale", () => {
    const result = ok(
      allocatePayoutNet({
        sales: [sale("a", 700_00), sale("b", 300_00)],
        otherLines: [other("r", -100_00)],
      }),
    );
    expect(result.transfers.map((t) => t.amountMinor)).toEqual([630_00, 270_00]);
    expect(result.netMinor).toBe(900_00);
  });

  it("rounds each share half up and gives the leftover penny to the largest sale", () => {
    // 1 penny taken off three sales of 1p, 1p, 1p x 2: shares 0.33 each -> 0, leftover 1 -> largest/first.
    const result = ok(
      allocatePayoutNet({
        sales: [sale("a", 3), sale("b", 3), sale("c", 3)],
        otherLines: [other("r", -1)],
      }),
    );
    expect(result.transfers.map((t) => t.amountMinor)).toEqual([2, 3, 3]);
    expect(result.netMinor).toBe(8);
  });

  it("rounds half up when a share lands on exactly half a penny", () => {
    // Take 1p off two equal sales: each share 0.5 -> 1 each (sum 2), one penny comes back to the largest.
    const result = ok(
      allocatePayoutNet({ sales: [sale("a", 10), sale("b", 10)], otherLines: [other("r", -1)] }),
    );
    expect(result.transfers.map((t) => t.amountMinor)).toEqual([10, 9]);
    expect(result.netMinor).toBe(19);
  });

  it("breaks ties between equal sales by line id, so the result never depends on input order", () => {
    const forward = ok(
      allocatePayoutNet({ sales: [sale("a", 10), sale("b", 10)], otherLines: [other("r", -1)] }),
    );
    const reversed = ok(
      allocatePayoutNet({ sales: [sale("b", 10), sale("a", 10)], otherLines: [other("r", -1)] }),
    );
    const byId = (r: typeof forward) =>
      Object.fromEntries(r.transfers.map((t) => [t.lineId, t.amountMinor]));
    expect(byId(forward)).toEqual(byId(reversed));
  });

  it("takes a negative line larger than any one sale off several sales without going below zero", () => {
    const result = ok(
      allocatePayoutNet({
        sales: [sale("a", 200_00), sale("b", 100_00), sale("c", 50_00)],
        otherLines: [other("r", -330_00)],
      }),
    );
    expect(result.transfers.every((t) => t.amountMinor >= 0)).toBe(true);
    expect(result.netMinor).toBe(20_00);
    expect(result.transfers.reduce((s, t) => s + t.amountMinor, 0)).toBe(20_00);
  });

  it("does not send a transfer of zero", () => {
    const result = ok(
      allocatePayoutNet({
        sales: [sale("a", 1_000_00), sale("b", 1)],
        otherLines: [other("r", -1_000_00)],
      }),
    );
    expect(result.transfers.find((t) => t.lineId === "b")).toMatchObject({
      amountMinor: 0,
      send: false,
    });
    expect(result.netMinor).toBe(1);
  });

  it("sends one extra transfer for approved positive adjustments, and only those", () => {
    const result = ok(
      allocatePayoutNet({
        sales: [sale("a", 500_00)],
        otherLines: [other("adj", 250_00, true), other("adj2", 50_00, true)],
      }),
    );
    expect(result.extraTransferMinor).toBe(300_00);
    expect(result.netMinor).toBe(800_00);
    expect(result.transfers).toEqual([{ lineId: "a", amountMinor: 500_00, send: true }]);
  });

  it("refuses an unapproved positive adjustment", () => {
    const result = allocatePayoutNet({
      sales: [sale("a", 500_00)],
      otherLines: [other("adj", 250_00)],
    });
    expect(result).toEqual({
      ok: false,
      refusal: {
        code: "unapproved_extra",
        message: "A payment of £250.00 needs a second person to approve",
        lineId: "adj",
      },
    });
  });

  it("meets money owed beyond the sales from the approved extra payments", () => {
    const result = ok(
      allocatePayoutNet({
        sales: [sale("a", 100_00)],
        otherLines: [other("r", -150_00), other("adj", 100_00, true)],
      }),
    );
    expect(result.transfers[0]?.amountMinor).toBe(0);
    expect(result.extraTransferMinor).toBe(50_00);
    expect(result.netMinor).toBe(50_00);
  });

  it("refuses when the seller owes money, and says how much", () => {
    const result = allocatePayoutNet({
      sales: [sale("a", 100_00)],
      otherLines: [other("r", -400_00)],
    });
    expect(result).toEqual({
      ok: false,
      refusal: { code: "nothing_to_pay", message: "Nothing to pay: the seller owes £300.00" },
      owedBackMinor: 300_00,
    });
  });

  it("refuses an exact zero net without claiming a debt", () => {
    const result = allocatePayoutNet({
      sales: [sale("a", 100_00)],
      otherLines: [other("r", -100_00)],
    });
    expect(result).toMatchObject({
      ok: false,
      refusal: { code: "nothing_to_pay", message: "Nothing to pay on this payout" },
      owedBackMinor: 0,
    });
  });

  it("refuses a payout with no lines", () => {
    expect(allocatePayoutNet({ sales: [], otherLines: [] })).toMatchObject({
      ok: false,
      refusal: { code: "nothing_to_pay" },
    });
  });

  describe("what a sale's charge can fund", () => {
    it("allows a transfer up to the charge", () => {
      const result = ok(
        allocatePayoutNet({ sales: [sale("a", 2_100_00, 2_100_00)], otherLines: [] }),
      );
      expect(result.transfers[0]?.amountMinor).toBe(2_100_00);
    });

    it("refuses a transfer above the charge, naming the lot", () => {
      const result = allocatePayoutNet({
        sales: [
          { lineId: "a", netMinor: 2_380_00, chargeRemainingMinor: 2_100_00, lotLabel: "lot 17" },
        ],
        otherLines: [],
      });
      expect(result).toEqual({
        ok: false,
        refusal: {
          code: "charge_too_small",
          message: "Lot 17's payment can fund only £2,100.00 of its £2,380.00",
          lineId: "a",
        },
      });
    });

    it("measures the share after money is taken off", () => {
      const result = ok(
        allocatePayoutNet({
          sales: [sale("a", 1_000_00, 900_00)],
          otherLines: [other("r", -100_00)],
        }),
      );
      expect(result.transfers[0]?.amountMinor).toBe(900_00);
    });

    it("refuses a sale with no Stripe charge, even for a zero transfer", () => {
      for (const net of [5, 0]) {
        expect(
          allocatePayoutNet({
            sales: [sale("ok", 10_00), sale("a", net, null)],
            otherLines: [],
          }),
        ).toEqual({
          ok: false,
          refusal: {
            code: "no_source_payment",
            message:
              "A buyer on this payout paid outside Stripe. Pay this seller by bank transfer, or move that lot to the next payout.",
            lineId: "a",
          },
        });
      }
    });

    it("names an unlabelled sale plainly", () => {
      const result = allocatePayoutNet({
        sales: [{ lineId: "a", netMinor: 10, chargeRemainingMinor: 5 }],
        otherLines: [],
      });
      if (result.ok) throw new Error("expected refusal");
      expect(result.refusal.message).toBe("A sale's payment can fund only £0.05 of its £0.10");
    });
  });
});

describe("allocatePayoutNet invariants", () => {
  // A small deterministic generator, so a failure repeats.
  function random(seed: number) {
    let state = seed;
    return () => {
      state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
      return state / 4_294_967_296;
    };
  }

  it("transfers always add up to the net, never go below zero, and never exceed a charge", () => {
    const next = random(42);
    let allocated = 0;
    for (let round = 0; round < 3_000; round++) {
      const saleCount = 1 + Math.floor(next() * 8);
      const sales = Array.from({ length: saleCount }, (_, index) => {
        const netMinor = Math.floor(next() * 500_000);
        return sale(
          `s${index}`,
          netMinor,
          next() < 0.3 ? netMinor + Math.floor(next() * 1_000) : Number.MAX_SAFE_INTEGER,
        );
      });
      const otherCount = Math.floor(next() * 4);
      const otherLines = Array.from({ length: otherCount }, (_, index) =>
        next() < 0.7
          ? other(`n${index}`, -Math.floor(next() * 300_000))
          : other(`p${index}`, Math.floor(next() * 50_000), true),
      );
      const result = allocatePayoutNet({ sales, otherLines });
      if (!result.ok) continue;
      allocated += 1;
      const total =
        result.transfers.reduce((sum, transfer) => sum + transfer.amountMinor, 0) +
        result.extraTransferMinor;
      expect(total).toBe(result.netMinor);
      for (const transfer of result.transfers) {
        expect(transfer.amountMinor).toBeGreaterThanOrEqual(0);
        expect(Number.isInteger(transfer.amountMinor)).toBe(true);
        expect(transfer.send).toBe(transfer.amountMinor > 0);
        const source = sales.find((s) => s.lineId === transfer.lineId);
        expect(transfer.amountMinor).toBeLessThanOrEqual(source?.netMinor ?? 0);
        expect(transfer.amountMinor).toBeLessThanOrEqual(
          source?.chargeRemainingMinor ?? Number.NEGATIVE_INFINITY,
        );
      }
      expect(result.extraTransferMinor).toBeGreaterThanOrEqual(0);
    }
    expect(allocated).toBeGreaterThan(500);
  });

  it("each sale's cut is within a penny per sale of its exact proportional share", () => {
    const next = random(7);
    for (let round = 0; round < 1_000; round++) {
      const sales = Array.from({ length: 2 + Math.floor(next() * 5) }, (_, index) =>
        sale(`s${index}`, 1 + Math.floor(next() * 100_000)),
      );
      const total = sales.reduce((sum, s) => sum + s.netMinor, 0);
      const deduction = Math.floor(next() * total);
      const result = ok(
        allocatePayoutNet({ sales, otherLines: deduction > 0 ? [other("r", -deduction)] : [] }),
      );
      if (result.netMinor === 0) continue;
      for (const transfer of result.transfers) {
        const source = sales.find((s) => s.lineId === transfer.lineId);
        if (!source) throw new Error("unknown line");
        const exactShare = (deduction * source.netMinor) / total;
        const taken = source.netMinor - transfer.amountMinor;
        expect(Math.abs(taken - exactShare)).toBeLessThan(sales.length / 2 + 1);
      }
    }
  });
});

describe("netMatchesGrossLessFees", () => {
  it.each([
    [
      { grossMinor: 100_000, platformFeeMinor: 15_000, stripeFeeMinor: 1_450, netMinor: 83_550 },
      true,
    ],
    [{ grossMinor: 100_000, platformFeeMinor: 15_000, stripeFeeMinor: 0, netMinor: 85_000 }, true],
    [
      { grossMinor: 100_000, platformFeeMinor: 15_000, stripeFeeMinor: 1_450, netMinor: 83_551 },
      false,
    ],
    [{ grossMinor: 0, platformFeeMinor: 0, stripeFeeMinor: 0, netMinor: 0 }, true],
    [{ grossMinor: 5_000, platformFeeMinor: 6_000, stripeFeeMinor: 0, netMinor: -1_000 }, true],
  ])("%j -> %s", (figures, expected) => {
    expect(netMatchesGrossLessFees(figures)).toBe(expected);
  });
});
