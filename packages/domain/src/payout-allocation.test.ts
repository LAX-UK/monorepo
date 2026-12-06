import { describe, expect, it } from "vitest";
import {
  type AllocationOtherLine,
  type AllocationSale,
  allocatePayoutNet,
  netMatchesGrossLessFees,
} from "./payout-allocation.js";

const sale = (
  lineId: string,
  netMinor: number,
  chargeRemainingMinor: number | null = Number.MAX_SAFE_INTEGER,
): AllocationSale => ({ lineId, netMinor, chargeRemainingMinor });

const other = (
  lineId: string,
  amountMinor: number,
  approved = false,
  againstLineId: string | null = null,
): AllocationOtherLine => ({ lineId, amountMinor, approved, againstLineId });

function ok(result: ReturnType<typeof allocatePayoutNet>) {
  if (!result.ok) throw new Error(`refused: ${result.refusal.message}`);
  return result;
}

const amounts = (result: ReturnType<typeof ok>) => result.transfers.map((t) => t.amountMinor);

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

  describe("money taken off", () => {
    it("takes a refund tied to a lot off that lot first", () => {
      const result = ok(
        allocatePayoutNet({
          sales: [sale("a", 700_00), sale("b", 300_00)],
          otherLines: [other("r", -100_00, false, "b")],
        }),
      );
      expect(amounts(result)).toEqual([700_00, 200_00]);
      expect(result.netMinor).toBe(900_00);
    });

    it("takes the rest of a linked deduction off the largest sale", () => {
      const result = ok(
        allocatePayoutNet({
          sales: [sale("a", 700_00), sale("b", 100_00)],
          otherLines: [other("r", -150_00, false, "b")],
        }),
      );
      // b is taken to zero, the remaining 50 comes off a.
      expect(amounts(result)).toEqual([650_00, 0]);
    });

    it("takes deductions with no lot off the largest sale first, down to zero before the next", () => {
      const result = ok(
        allocatePayoutNet({
          sales: [sale("a", 200_00), sale("b", 500_00), sale("c", 100_00)],
          otherLines: [other("bf", -600_00)],
        }),
      );
      expect(amounts(result)).toEqual([100_00, 0, 100_00]);
      expect(result.netMinor).toBe(200_00);
    });

    it("a deduction tied to a lot that is not on this payout is taken like one with no lot", () => {
      const result = ok(
        allocatePayoutNet({
          sales: [sale("a", 700_00), sale("b", 300_00)],
          otherLines: [other("r", -180_00, false, "elsewhere")],
        }),
      );
      expect(amounts(result)).toEqual([520_00, 300_00]);
    });

    it("lets a refund on a lot pass when that lot's charge shrank by the refund", () => {
      const result = ok(
        allocatePayoutNet({
          sales: [sale("x", 1_000_00, 700_00), sale("y", 1_000_00, 1_000_00)],
          otherLines: [other("r", -300_00, false, "x")],
        }),
      );
      expect(amounts(result)).toEqual([700_00, 1_000_00]);
    });

    it("breaks ties between equal sales by line id, whatever the input order", () => {
      const a = ok(
        allocatePayoutNet({ sales: [sale("a", 10), sale("b", 10)], otherLines: [other("r", -3)] }),
      );
      const b = ok(
        allocatePayoutNet({ sales: [sale("b", 10), sale("a", 10)], otherLines: [other("r", -3)] }),
      );
      const byId = (r: typeof a) =>
        Object.fromEntries(r.transfers.map((t) => [t.lineId, t.amountMinor]));
      expect(byId(a)).toEqual({ a: 7, b: 10 });
      expect(byId(b)).toEqual({ a: 7, b: 10 });
    });

    it("does not send a transfer of zero", () => {
      const result = ok(
        allocatePayoutNet({
          sales: [sale("a", 1_000_00), sale("b", 1)],
          otherLines: [other("r", -1_000_00)],
        }),
      );
      expect(result.transfers.find((t) => t.lineId === "a")).toMatchObject({
        amountMinor: 0,
        send: false,
      });
      expect(result.netMinor).toBe(1);
    });
  });

  describe("extra payments", () => {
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
      expect(
        allocatePayoutNet({ sales: [sale("a", 500_00)], otherLines: [other("adj", 250_00)] }),
      ).toEqual({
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
  });

  describe("nothing to pay", () => {
    it("refuses when the seller owes money, and says how much", () => {
      expect(
        allocatePayoutNet({ sales: [sale("a", 100_00)], otherLines: [other("r", -400_00)] }),
      ).toEqual({
        ok: false,
        refusal: { code: "nothing_to_pay", message: "Nothing to pay: the seller owes £300.00" },
        owedBackMinor: 300_00,
      });
    });

    it("refuses an exact zero net without claiming a debt", () => {
      expect(
        allocatePayoutNet({ sales: [sale("a", 100_00)], otherLines: [other("r", -100_00)] }),
      ).toMatchObject({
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
  });

  describe("what a sale's charge can fund", () => {
    it("allows a transfer up to the charge", () => {
      const result = ok(
        allocatePayoutNet({ sales: [sale("a", 2_100_00, 2_100_00)], otherLines: [] }),
      );
      expect(result.transfers[0]?.amountMinor).toBe(2_100_00);
    });

    it("refuses a transfer above the charge, naming the lot and what to do", () => {
      expect(
        allocatePayoutNet({
          sales: [
            { lineId: "a", netMinor: 2_380_00, chargeRemainingMinor: 2_100_00, lotLabel: "lot 17" },
          ],
          otherLines: [],
        }),
      ).toEqual({
        ok: false,
        refusal: {
          code: "charge_too_small",
          message:
            "Lot 17's payment can fund only £2,100.00 of its £2,380.00. Check the refund on lot 17, or move it to the next payout.",
          lineId: "a",
        },
      });
    });

    it("names an unlabelled sale plainly", () => {
      const result = allocatePayoutNet({
        sales: [{ lineId: "a", netMinor: 10, chargeRemainingMinor: 5 }],
        otherLines: [],
      });
      if (result.ok) throw new Error("expected refusal");
      expect(result.refusal.message).toBe(
        "A sale's payment can fund only £0.05 of its £0.10. Check the refund on that lot, or move it to the next payout.",
      );
    });

    it("refuses a sale with no Stripe charge, even for a zero transfer", () => {
      for (const net of [5, 0]) {
        expect(
          allocatePayoutNet({ sales: [sale("ok", 10_00), sale("a", net, null)], otherLines: [] }),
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
  });

  describe("input checks", () => {
    it.each([
      ["a fractional sale net", { sales: [sale("a", 1.5)], otherLines: [] }],
      ["a negative sale net", { sales: [sale("a", -5)], otherLines: [] }],
      ["a fractional charge", { sales: [sale("a", 5, 2.5)], otherLines: [] }],
      ["a negative charge", { sales: [sale("a", 5, -1)], otherLines: [] }],
      ["a fractional line", { sales: [sale("a", 500)], otherLines: [other("r", -0.5)] }],
      ["a not-a-number line", { sales: [sale("a", 500)], otherLines: [other("r", Number.NaN)] }],
      ["an unsafe sale net", { sales: [sale("a", 2 ** 60)], otherLines: [] }],
    ])("refuses %s cleanly", (_name, input) => {
      expect(allocatePayoutNet(input)).toMatchObject({
        ok: false,
        refusal: { code: "invalid_amount" },
      });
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

  function scenario(next: () => number) {
    const saleCount = 1 + Math.floor(next() * 8);
    const sales = Array.from({ length: saleCount }, (_, index) => {
      const netMinor = Math.floor(next() * 500_000);
      return sale(
        `s${index}`,
        netMinor,
        next() < 0.3 ? netMinor + Math.floor(next() * 1_000) : Number.MAX_SAFE_INTEGER,
      );
    });
    const otherLines = Array.from({ length: Math.floor(next() * 5) }, (_, index) => {
      if (next() < 0.3) return other(`p${index}`, Math.floor(next() * 50_000), true);
      const against = next() < 0.5 ? `s${Math.floor(next() * saleCount)}` : null;
      return other(`n${index}`, -Math.floor(next() * 300_000), false, against);
    });
    return { sales, otherLines };
  }

  it("transfers add up to the net, stay within 0 and the charge, and are whole pence", () => {
    const next = random(42);
    let allocated = 0;
    for (let round = 0; round < 3_000; round++) {
      const { sales, otherLines } = scenario(next);
      const result = allocatePayoutNet({ sales, otherLines });
      if (!result.ok) continue;
      allocated += 1;
      const total =
        result.transfers.reduce((sum, transfer) => sum + transfer.amountMinor, 0) +
        result.extraTransferMinor;
      expect(total).toBe(result.netMinor);
      for (const transfer of result.transfers) {
        const source = sales.find((s) => s.lineId === transfer.lineId);
        expect(Number.isInteger(transfer.amountMinor)).toBe(true);
        expect(transfer.amountMinor).toBeGreaterThanOrEqual(0);
        expect(transfer.send).toBe(transfer.amountMinor > 0);
        expect(transfer.amountMinor).toBeLessThanOrEqual(source?.netMinor ?? -1);
        expect(transfer.amountMinor).toBeLessThanOrEqual(source?.chargeRemainingMinor ?? -1);
      }
      expect(result.extraTransferMinor).toBeGreaterThanOrEqual(0);
    }
    expect(allocated).toBeGreaterThan(300);
  });

  it("a linked deduction comes off its own lot first", () => {
    const next = random(11);
    for (let round = 0; round < 2_000; round++) {
      const { sales, otherLines } = scenario(next);
      const result = allocatePayoutNet({ sales, otherLines });
      if (!result.ok) continue;
      for (const sale of sales) {
        const linked = otherLines
          .filter((line) => line.amountMinor < 0 && line.againstLineId === sale.lineId)
          .reduce((sum, line) => sum - line.amountMinor, 0);
        const transfer = result.transfers.find((t) => t.lineId === sale.lineId);
        // The lot carries at least its own deduction, or is taken to zero.
        expect(transfer?.amountMinor).toBeLessThanOrEqual(Math.max(0, sale.netMinor - linked));
      }
    }
  });

  it("deductions with no lot come off the largest sale first: no sale is touched while a larger one still has money", () => {
    const next = random(5);
    for (let round = 0; round < 2_000; round++) {
      const sales = Array.from({ length: 2 + Math.floor(next() * 5) }, (_, index) =>
        sale(`s${index}`, 1 + Math.floor(next() * 100_000)),
      );
      const total = sales.reduce((sum, s) => sum + s.netMinor, 0);
      const deduction = 1 + Math.floor(next() * (total - 1));
      const result = ok(allocatePayoutNet({ sales, otherLines: [other("r", -deduction)] }));
      const taken = (id: string) => {
        const s = sales.find((x) => x.lineId === id);
        const t = result.transfers.find((x) => x.lineId === id);
        return (s?.netMinor ?? 0) - (t?.amountMinor ?? 0);
      };
      const ordered = [...sales].sort(
        (a, b) => b.netMinor - a.netMinor || (a.lineId < b.lineId ? -1 : 1),
      );
      let sawPartial = false;
      for (const s of ordered) {
        const cut = taken(s.lineId);
        if (sawPartial) expect(cut).toBe(0);
        if (cut < s.netMinor) sawPartial = true;
      }
      expect(sales.reduce((sum, s) => sum + taken(s.lineId), 0)).toBe(deduction);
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

describe("allocatePayoutNet with recovered money", () => {
  const recovered = (
    lineId: string,
    amountMinor: number,
    approved = false,
  ): AllocationOtherLine => ({
    lineId,
    amountMinor,
    approved,
    recovery: true,
  });

  it("cancels what the seller owes, so the sales are paid in full and nothing extra is sent", () => {
    const result = ok(
      allocatePayoutNet({
        sales: [sale("a", 1_000_00)],
        otherLines: [other("owed", -300_00), recovered("rev", 300_00)],
      }),
    );
    expect(amounts(result)).toEqual([1_000_00]);
    expect(result.netMinor).toBe(1_000_00);
    expect(result.extraTransferMinor).toBe(0);
  });

  it("leaves nothing to pay when recovered money only cancels what was owed", () => {
    const result = allocatePayoutNet({
      sales: [],
      otherLines: [other("owed", -300_00), recovered("rev", 300_00)],
    });
    expect(result).toMatchObject({ ok: false, refusal: { code: "nothing_to_pay" } });
  });

  it("still deducts the part of a debt that was not recovered", () => {
    const result = ok(
      allocatePayoutNet({
        sales: [sale("a", 1_000_00)],
        otherLines: [other("owed", -300_00), recovered("rev", 100_00)],
      }),
    );
    expect(amounts(result)).toEqual([800_00]);
  });

  it("does not need approval for recovered money that cancels a debt", () => {
    const result = allocatePayoutNet({
      sales: [sale("a", 500_00)],
      otherLines: [other("owed", -100_00), recovered("rev", 100_00, false)],
    });
    expect(result.ok).toBe(true);
  });

  it("treats recovered money beyond the debt as an extra payment that needs approval", () => {
    const refused = allocatePayoutNet({
      sales: [sale("a", 500_00)],
      otherLines: [other("owed", -100_00), recovered("rev", 150_00, false)],
    });
    expect(refused).toMatchObject({ ok: false, refusal: { code: "unapproved_extra" } });
    const approved = ok(
      allocatePayoutNet({
        sales: [sale("a", 500_00)],
        otherLines: [other("owed", -100_00), recovered("rev", 150_00, true)],
      }),
    );
    expect(approved.extraTransferMinor).toBe(50_00);
    expect(approved.netMinor).toBe(550_00);
  });

  it("leaves an ordinary positive line needing approval", () => {
    const result = allocatePayoutNet({
      sales: [sale("a", 500_00)],
      otherLines: [other("extra", 50_00, false)],
    });
    expect(result).toMatchObject({ ok: false, refusal: { code: "unapproved_extra" } });
  });
});
