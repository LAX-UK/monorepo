import { describe, expect, it } from "vitest";
import { atgAttentionDashboardQueues, atgAttentionWorkItems } from "./atg-attention-queues";

const NOW = new Date("2026-12-12T10:00:00.000Z");

const entry = (...saleIds: string[]) => ({ count: saleIds.length, saleIds });
const read = (over = {}) => ({
  status: "ok" as const,
  attention: {
    ready_to_close: entry("s1"),
    not_confirmed: entry(),
    changed_on_atg: entry("s3", "s4"),
    no_lots_sent: entry("s5"),
    ...over,
  },
});

describe("the dashboard's ATG lines", () => {
  it("names each item that has something waiting, in the design's order, with the same words", () => {
    expect(atgAttentionDashboardQueues(read()).map((q) => [q.count, q.label])).toEqual([
      [1, "sale has finished bidding on ATG"],
      [2, "ATG sales have changed on ATG"],
      [1, "ATG sale has no lots"],
    ]);
  });

  it("links one sale to its ATG tab and several to the list of those sales", () => {
    const byId = Object.fromEntries(atgAttentionDashboardQueues(read()).map((q) => [q.id, q.href]));
    expect(byId["atg-ready_to_close"]).toBe("/admin/sales/s1/atg");
    expect(byId["atg-changed_on_atg"]).toBe("/admin/sales?atg_attention=changed_on_atg");
  });

  it("shows nothing for staff who do not manage ATG, or when it could not be read", () => {
    expect(atgAttentionDashboardQueues(null)).toEqual([]);
    expect(atgAttentionDashboardQueues({ status: "unavailable" })).toEqual([]);
  });
});

describe("the work inbox's ATG rows", () => {
  it("lists one row per item with something waiting, urgent for the ones that need closing", () => {
    const rows = atgAttentionWorkItems(read(), NOW);
    expect(rows.map((r) => [r.id, r.title, r.subtitle, r.severity])).toEqual([
      [
        "atg-attention-ready_to_close",
        "1 sale has finished bidding on ATG",
        "Close on ATG",
        "high",
      ],
      ["atg-attention-changed_on_atg", "2 ATG sales have changed on ATG", "Open ATG sync", "high"],
      ["atg-attention-no_lots_sent", "1 ATG sale has no lots", "Open ATG sync", "medium"],
    ]);
  });

  it("points one sale at its ATG tab and several at the list, with no actions of their own", () => {
    const [close, changed] = atgAttentionWorkItems(read(), NOW);
    expect(close).toMatchObject({ href: "/admin/sales/s1/atg", saleId: "s1", actions: [] });
    expect(changed).toMatchObject({
      href: "/admin/sales?atg_attention=changed_on_atg",
      saleId: null,
      actions: [],
    });
  });

  it("has no rows for staff who do not manage ATG, or when it could not be read", () => {
    expect(atgAttentionWorkItems(null, NOW)).toEqual([]);
    expect(atgAttentionWorkItems({ status: "unavailable" }, NOW)).toEqual([]);
  });
});
