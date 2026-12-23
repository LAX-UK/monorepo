import { invoiceDueAt } from "@auction/domain";
import { describe, expect, it } from "vitest";
import { assertDemoTopUpTarget } from "../runners/demo-topup-cli.js";
import { ART, buildDemoCatalogue } from "./demo-topup-catalogue.js";

const NOW = Date.UTC(2026, 9, 30, 10, 0, 0);
const actors = {
  collectorUserId: "collector",
  collectorEntityId: "collector-entity",
  rivalUserId: "rival",
  rivalEntityId: "rival-entity",
  northbankBuyerUserId: "buyer",
  northbankOwnerUserId: "owner",
  northbankId: "northbank",
  consignorUserId: "consignor",
  laxStockId: "lax",
};
const catalogue = buildDemoCatalogue(NOW, actors);
const DAY = 86_400_000;
const imageOf = (title: string) => catalogue.lots.find((l) => l.title === title)?.image;

describe("demo top-up invoices", () => {
  it("stores an invoice for every payment, with lines that add up to its total", () => {
    for (const p of catalogue.payments) {
      expect(p.invoice.lines.reduce((sum, l) => sum + l.amountPence, 0)).toBe(p.invoice.totalPence);
      expect(p.invoice.dueAt.getTime()).toBe(invoiceDueAt(p.createdAt).getTime());
    }
  });

  it("has an invoice raised more than 8 days ago that is overdue", () => {
    const paleShore = catalogue.payments.find(
      (p) => p.status === "pending" && p.invoice.dueAt.getTime() < NOW,
    );
    expect(paleShore).toBeDefined();
    expect(NOW - (paleShore?.createdAt.getTime() ?? NOW)).toBeGreaterThan(8 * DAY);
  });
});

describe("demo top-up catalogue", () => {
  it("has a live, a saleroom, an upcoming and two finished sales around the clock", () => {
    const byKey = Object.fromEntries(catalogue.sales.map((s) => [s.key, s]));
    expect(byKey.live?.startTime.getTime()).toBeLessThan(NOW);
    expect(byKey.live?.endTime.getTime()).toBeGreaterThan(NOW);
    expect(byKey.saleroom?.deliveryMode).toBe("hybrid");
    expect(byKey.upcoming?.startTime.getTime()).toBeGreaterThan(NOW);
    expect(byKey.finished?.endTime.getTime()).toBeLessThan(NOW);
    expect(byKey.older?.endTime.getTime()).toBeLessThan(NOW - 7 * DAY);
  });

  it("has an in-room-only sale a week away, with a venue, a viewing and a stream, and 8 lots", () => {
    const sale = catalogue.sales.find((s) => s.key === "inroom");
    expect(sale?.deliveryMode).toBe("onsite");
    expect(sale?.status).toBe("scheduled");
    expect(sale?.atVenue).toBe(true);
    expect(sale?.streamUrl).toMatch(/^https:\/\//);
    // The viewing is open now and runs up to the sale.
    expect(sale?.previewStartTime.getTime()).toBeLessThan(NOW);
    expect(sale?.startTime.getTime()).toBeGreaterThan(NOW);
    const lots = catalogue.lots.filter((l) => l.saleId === sale?.id);
    expect(lots).toHaveLength(8);
    expect(lots.every((l) => l.status === "scheduled")).toBe(true);
    expect(catalogue.bids.filter((b) => lots.some((l) => l.id === b.lotId))).toHaveLength(0);
  });

  it("gives every lot a unique number in its sale and keeps live lots open", () => {
    const keys = catalogue.lots.map((l) => `${l.saleId}:${l.lotNumber}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const lot of catalogue.lots.filter((l) => l.status === "active")) {
      expect(lot.endTime.getTime()).toBeGreaterThan(NOW);
    }
  });

  it("gives the harbour and the blue abstract photographs that fit them", () => {
    expect(imageOf("Harbour at First Light")).toBe(ART[1]);
    expect(imageOf("Blue Abstract No. 3")).toBe(ART[3]);
  });

  it("keeps the rotation photograph on lots with no chosen one", () => {
    expect(imageOf("Estuary, Evening")).toBe(ART[3]);
    expect(imageOf("Head of a Young Man")).toBe(ART[8]);
  });

  it("never shows one photograph on two lots of the same sale", () => {
    const seen = new Set<string>();
    for (const lot of catalogue.lots) {
      const key = `${lot.saleId}:${lot.image}`;
      expect(seen.has(key), `${lot.title} repeats a photograph in its sale`).toBe(false);
      seen.add(key);
    }
  });

  it("has at most one winning bid per lot, matching the lot's price", () => {
    for (const lot of catalogue.lots) {
      const bids = catalogue.bids.filter((b) => b.lotId === lot.id);
      const winning = bids.filter((b) => b.isWinning);
      expect(winning.length).toBeLessThanOrEqual(1);
      if (bids.length > 0) {
        expect(lot.currentPrice).toBe(Math.max(...bids.map((b) => b.amount)));
      }
      if (lot.winnerUserId) expect(winning[0]?.bidderUserId).toBe(lot.winnerUserId);
    }
  });

  it("puts the collector both in the lead and outbid in the live sale", () => {
    const live = catalogue.sales.find((s) => s.key === "live");
    const liveLots = catalogue.lots.filter((l) => l.saleId === live?.id);
    const top = (lotId: string) =>
      catalogue.bids.filter((b) => b.lotId === lotId).sort((a, b) => b.amount - a.amount)[0];
    const collectorBidLots = liveLots.filter((l) =>
      catalogue.bids.some((b) => b.lotId === l.id && b.bidderUserId === "collector"),
    );
    const leading = collectorBidLots.filter((l) => top(l.id)?.bidderUserId === "collector");
    expect(leading.length).toBeGreaterThan(0);
    expect(collectorBidLots.length).toBeGreaterThan(leading.length);
  });

  it("raises invoices that are due, overdue and paid", () => {
    const states = catalogue.payments.map((p) => {
      if (p.status === "captured") return "paid";
      return NOW - p.createdAt.getTime() > 7 * DAY ? "overdue" : "due";
    });
    expect(new Set(states)).toEqual(new Set(["paid", "due", "overdue"]));
  });

  it("covers every consignment stage for Northbank", () => {
    const stages = new Set(
      catalogue.submissions.filter((s) => s.legalEntityId === "northbank").map((s) => s.status),
    );
    for (const stage of ["draft", "submitted", "changes_requested", "approved", "converted"]) {
      expect(stages.has(stage as never)).toBe(true);
    }
    const unsold = catalogue.lots.find((l) => l.title === "Field Notes II");
    expect(unsold?.status).toBe("ended");
    expect(unsold?.winnerUserId).toBeNull();
  });
});

describe("demo top-up target guard", () => {
  it("refuses production", () => {
    expect(() =>
      assertDemoTopUpTarget({ databaseUrl: "postgres://x@localhost/db", nodeEnv: "production" }),
    ).toThrow(/production/);
    expect(() =>
      assertDemoTopUpTarget({ databaseUrl: "postgres://x@lax-prod-postgres.example/db" }),
    ).toThrow(/production/);
  });

  it("accepts a test database", () => {
    expect(
      assertDemoTopUpTarget({ databaseUrl: "postgres://x@lax-test-postgres.example/db" }),
    ).toContain("lax-test-postgres");
  });
});
