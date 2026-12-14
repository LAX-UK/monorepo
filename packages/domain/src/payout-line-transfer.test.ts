import { describe, expect, it } from "vitest";
import {
  type PlanInput,
  type PlanSale,
  extraTransferKey,
  lineTransferKey,
  lineTransferMetadata,
  payoutTransferGroup,
  planTransfers,
} from "./payout-line-transfer.js";

const sale = (
  lineId: string,
  netMinor: number,
  chargeId: string | null = `ch_${lineId}`,
): PlanSale => ({
  lineId,
  netMinor,
  chargeId,
  lotLabel: lineId,
});

const base = (over: Partial<PlanInput> = {}): PlanInput => ({
  sales: [],
  otherLines: [],
  chargeRemaining: new Map(),
  liveLineTransfers: new Map(),
  liveExtraMinor: 0,
  ...over,
});

const funded = (...sales: PlanSale[]) =>
  new Map(sales.flatMap((s) => (s.chargeId ? [[s.chargeId, 10_000_000] as const] : [])));

describe("keys and metadata", () => {
  it("names the attempt in the key, so a retry is a new key and a replay is the same key", () => {
    const a = { payoutId: "p1", lineId: "l1", amountMinor: 1234, attempt: 1 };
    expect(lineTransferKey(a)).toBe("payout:p1:line:l1:1234:1");
    expect(lineTransferKey(a)).toBe(lineTransferKey({ ...a }));
    expect(lineTransferKey({ ...a, attempt: 2 })).not.toBe(lineTransferKey(a));
    expect(extraTransferKey({ payoutId: "p1", amountMinor: 500, attempt: 1 })).toBe(
      "payout:p1:extra:500:1",
    );
    expect(payoutTransferGroup("p1")).toBe("payout:p1");
  });

  it("tells a line transfer from the extra transfer in its metadata", () => {
    const line = lineTransferMetadata({
      payoutId: "p",
      legalEntityId: "e",
      disbursementId: "d",
      lineId: "l",
    });
    expect(line).toMatchObject({ transferKind: "line", lineId: "l", disbursementId: "d" });
    const extra = lineTransferMetadata({
      payoutId: "p",
      legalEntityId: "e",
      disbursementId: "d",
      lineId: null,
    });
    expect(extra.transferKind).toBe("extra");
    expect(extra.lineId).toBeUndefined();
  });
});

describe("planTransfers", () => {
  it("sends one transfer per sale in line order", () => {
    const sales = [sale("b", 3000), sale("a", 2000)];
    const plan = planTransfers(base({ sales, chargeRemaining: funded(...sales) }));
    expect(plan).toMatchObject({ ok: true, netMinor: 5000, extraToSendMinor: 0 });
    if (plan.ok)
      expect(plan.toSend.map((t) => [t.lineId, t.amountMinor])).toEqual([
        ["a", 2000],
        ["b", 3000],
      ]);
  });

  it("refuses a sale with no charge", () => {
    const sales = [sale("a", 2000, null)];
    const plan = planTransfers(base({ sales }));
    expect(plan).toMatchObject({ ok: false, refusal: { code: "no_source_payment" } });
  });

  it("refuses sales on one charge that together exceed it", () => {
    const sales = [sale("a", 6000, "ch_shared"), sale("b", 6000, "ch_shared")];
    const plan = planTransfers(base({ sales, chargeRemaining: new Map([["ch_shared", 10_000]]) }));
    expect(plan).toMatchObject({ ok: false, refusal: { code: "charge_too_small", lineId: "b" } });
  });

  it("sends the extra transfer once, and not again when it is live", () => {
    const sales = [sale("a", 2000)];
    const otherLines = [{ lineId: "x", amountMinor: 500, approved: true }];
    const first = planTransfers(base({ sales, otherLines, chargeRemaining: funded(...sales) }));
    expect(first).toMatchObject({ ok: true, extraToSendMinor: 500 });
    const again = planTransfers(
      base({ sales, otherLines, chargeRemaining: funded(...sales), liveExtraMinor: 500 }),
    );
    expect(again).toMatchObject({ ok: true, extraToSendMinor: 0, shortfallMinor: 0 });
  });

  it("refuses an unapproved extra payment", () => {
    const plan = planTransfers(
      base({
        sales: [sale("a", 2000)],
        otherLines: [{ lineId: "x", amountMinor: 500, approved: false }],
        chargeRemaining: funded(sale("a", 2000)),
      }),
    );
    expect(plan).toMatchObject({ ok: false, refusal: { code: "unapproved_extra" } });
  });

  it("does not send a line already sent, and sends only what is left", () => {
    const sales = [sale("a", 2000), sale("b", 3000)];
    const plan = planTransfers(
      base({
        sales,
        chargeRemaining: funded(...sales),
        liveLineTransfers: new Map([["a", 2000]]),
      }),
    );
    expect(plan).toMatchObject({ ok: true, netMinor: 5000, shortfallMinor: 0 });
    if (plan.ok)
      expect(plan.toSend).toEqual([{ lineId: "b", amountMinor: 3000, chargeId: "ch_b" }]);
  });

  it("keeps sent plus planned equal to the net when a line is held before anything is sent", () => {
    // Lot c held: the money brought forward now comes off the next largest sale.
    const sales = [sale("a", 2000), sale("b", 3000)];
    const otherLines = [{ lineId: "debt", amountMinor: -500, approved: false }];
    const plan = planTransfers(base({ sales, otherLines, chargeRemaining: funded(...sales) }));
    expect(plan.ok && plan.toSend.reduce((s, t) => s + t.amountMinor, 0)).toBe(4500);
    expect(plan.ok && plan.netMinor).toBe(4500);
  });

  it("stops when a sent line was paid more than it now owes (its absorber was sent before a hold)", () => {
    // Before the hold, big sale c (6000) absorbed a 1000 debt. c is held; the debt now comes off b,
    // which was already sent in full.
    const sales = [sale("b", 3000), sale("a", 2000)];
    const otherLines = [{ lineId: "debt", amountMinor: -1000, approved: false }];
    const plan = planTransfers(
      base({
        sales,
        otherLines,
        chargeRemaining: funded(...sales),
        liveLineTransfers: new Map([["b", 3000]]),
      }),
    );
    expect(plan).toMatchObject({ ok: false, refusal: { code: "sent_more_than_owed" } });
  });

  it("leaves a shortfall when a sent line was paid less than it now owes", () => {
    const sales = [sale("a", 2000), sale("b", 3000)];
    const plan = planTransfers(
      base({
        sales,
        chargeRemaining: funded(...sales),
        liveLineTransfers: new Map([["b", 2500]]),
      }),
    );
    expect(plan).toMatchObject({ ok: true, shortfallMinor: 500 });
  });

  it.each([
    [[1000, 2000, 3000], 700],
    [[500, 500, 500, 500], 0],
    [[9999, 1], 4000],
    [[100, 200, 300, 400, 500], 1450],
  ])("conserves the net: sales %j, debt %i", (nets, debt) => {
    const sales = nets.map((n, i) => sale(`l${i}`, n));
    const otherLines = debt ? [{ lineId: "d", amountMinor: -debt, approved: false }] : [];
    for (let sent = 0; sent <= sales.length; sent += 1) {
      const full = planTransfers(base({ sales, otherLines, chargeRemaining: funded(...sales) }));
      if (!full.ok) return;
      const live = new Map(full.toSend.slice(0, sent).map((t) => [t.lineId, t.amountMinor]));
      const rest = planTransfers(
        base({ sales, otherLines, chargeRemaining: funded(...sales), liveLineTransfers: live }),
      );
      expect(rest.ok).toBe(true);
      if (!rest.ok) continue;
      const created = [...live.values()].reduce((s, v) => s + v, 0);
      const planned = rest.toSend.reduce((s, t) => s + t.amountMinor, 0);
      expect(created + planned).toBe(rest.netMinor);
    }
  });
});
