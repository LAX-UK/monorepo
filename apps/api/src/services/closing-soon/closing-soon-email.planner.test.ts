import { RecipientClock } from "@auction/email";
import type { Bid, Lot, Sale } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  ClosingSoonEmailPlanner,
  type IClosingSoonSentLedger,
} from "./closing-soon-email.planner.js";

const NOW = new Date("2026-11-12T17:00:00Z");
const USER = "user-1";
const OTHER = "user-2";
const inMinutes = (n: number) => new Date(NOW.getTime() + n * 60_000);

const lot = (id: string, over: Partial<Lot> = {}): Lot =>
  ({
    id,
    saleId: "sale-1",
    title: `Lot ${id}`,
    status: "active",
    currentPrice: "1250",
    images: [`img/${id}.jpg`],
    endTime: inMinutes(60),
    extendedUntil: null,
    ...over,
  }) as unknown as Lot;

const bid = (lotId: string, userId: string, amount: string): Bid =>
  ({ id: `${lotId}-${userId}-${amount}`, lotId, placedByUserId: userId, amount }) as unknown as Bid;

type World = {
  lots?: Lot[];
  sale?: Partial<Sale>;
  highest?: Record<string, Bid | null>;
  mine?: Bid[];
  reminders?: { lotId: string; kind: string }[];
  sent?: Set<string>;
};

function setup(world: World) {
  const sent = world.sent ?? new Set<string>();
  const ledger: IClosingSoonSentLedger = {
    async has(key) {
      return sent.has(key);
    },
    async mark(keys) {
      for (const k of keys) sent.add(k);
    },
  };
  const sale = {
    id: "sale-1",
    status: "active",
    deliveryMode: "online",
    timeZone: "Europe/London",
    ...world.sale,
  };
  const planner = new ClosingSoonEmailPlanner({
    lots: { findByIds: async (ids) => (world.lots ?? []).filter((l) => ids.includes(l.id)) },
    sales: { findByIds: async () => [sale as unknown as Sale] },
    bids: {
      findHighestForLot: async (id) => world.highest?.[id] ?? null,
      listForBidder: async () => world.mine ?? [],
    },
    reminders: {
      listForUser: async () =>
        (world.reminders ?? []).map((r) => ({
          lotId: r.lotId,
          kind: r.kind,
          note: null,
          sentAt: null,
          updatedAt: NOW,
        })) as never,
    },
    images: { resolve: async (v) => (v ? `https://cdn.test/${v}` : null) },
    sent: ledger,
  });
  const plan = (lotId: string, runLotIds: string[] = [lotId], savedZone: string | null = null) =>
    planner.plan({
      userId: USER,
      legalEntityId: null,
      lotId,
      runLotIds,
      clock: new RecipientClock(savedZone, NOW, "https://account.test/zone"),
      lotUrl: (l) => `https://test.lax.bid/lot/${l.id}`,
      now: NOW,
    });
  return { plan, sent };
}

describe("ClosingSoonEmailPlanner", () => {
  it("builds the vars from the lot as it is now: current bid, standing, close on both clocks", async () => {
    const { plan } = setup({
      lots: [lot("a")],
      highest: { a: bid("a", OTHER, "1250") },
      mine: [bid("a", USER, "1100")],
    });
    const result = await plan("a", ["a"], "Australia/Sydney");
    expect(result.kind).toBe("send");
    if (result.kind !== "send") return;
    const [row] = result.vars.lots;
    expect(row?.standing).toBe("outbid");
    expect(row?.currentBid).toContain("1,250");
    expect(row?.yourBid).toContain("1,100");
    expect(row?.imageUrl).toBe("https://cdn.test/img/a.jpg");
    expect(row?.closesAt.local).toBeTruthy();
    expect(result.vars.zoneNote?.changeUrl).toBe("https://account.test/zone");
    expect(result.idempotencyKey).toBe(`ending_soon_email:a:${USER}`);
  });

  it("says leading when the person holds the top bid, and not bid for a watcher", async () => {
    const leading = setup({
      lots: [lot("a")],
      highest: { a: bid("a", USER, "1250") },
      mine: [bid("a", USER, "1250")],
    });
    const l = await leading.plan("a");
    expect(l.kind === "send" && l.vars.lots[0]?.standing).toBe("leading");

    const watcher = setup({ lots: [lot("a")], highest: { a: null } });
    const w = await watcher.plan("a");
    expect(w.kind === "send" && w.vars.lots[0]?.standing).toBe("not_bid");
    expect(w.kind === "send" && w.vars.lots[0]?.currentBid).toBeNull();
    expect(w.kind === "send" && w.vars.lots[0]?.yourBid).toBeNull();
  });

  it("uses the extended close when a late bid moved it", async () => {
    const { plan } = setup({ lots: [lot("a", { extendedUntil: inMinutes(65) })] });
    const result = await plan("a");
    expect(result.kind).toBe("send");
  });

  describe("skip rules", () => {
    it("D2: skips when the person has an hour-before reminder on the lot, sent or pending", async () => {
      const { plan } = setup({
        lots: [lot("a")],
        reminders: [{ lotId: "a", kind: "hour_before_close" }],
      });
      expect(await plan("a")).toEqual({ kind: "skip", reason: "own_reminder" });
    });

    it("D2: a day-before or sale-start reminder does not suppress it", async () => {
      const { plan } = setup({
        lots: [lot("a")],
        reminders: [
          { lotId: "a", kind: "day_before_close" },
          { lotId: "a", kind: "sale_start" },
        ],
      });
      expect((await plan("a")).kind).toBe("send");
    });

    it("D2: a reminder on another lot does not suppress this one", async () => {
      const { plan } = setup({
        lots: [lot("a")],
        reminders: [{ lotId: "b", kind: "hour_before_close" }],
      });
      expect((await plan("a")).kind).toBe("send");
    });

    it("D7: skips for now when a late bid moved the close more than an hour out", async () => {
      const { plan } = setup({ lots: [lot("a", { extendedUntil: inMinutes(180) })] });
      expect(await plan("a")).toEqual({ kind: "skip", reason: "extended_out_of_window" });
    });

    it("D8: never sends for a live saleroom sale", async () => {
      const { plan } = setup({ lots: [lot("a")], sale: { deliveryMode: "onsite" } });
      expect(await plan("a")).toEqual({ kind: "skip", reason: "not_timed" });
    });

    it("D8: never sends for a lot with no planned close", async () => {
      const { plan } = setup({ lots: [lot("a", { endTime: null as never })] });
      expect(await plan("a")).toEqual({ kind: "skip", reason: "not_timed" });
    });

    it("D8: skips a lot withdrawn, cancelled or voided before the send", async () => {
      for (const status of ["cancelled", "voided"] as const) {
        const { plan } = setup({ lots: [lot("a", { status })] });
        expect(await plan("a")).toEqual({ kind: "skip", reason: "lot_not_open" });
      }
    });

    it("D8: skips a lot that ended before the send, and never sends late", async () => {
      const ended = setup({ lots: [lot("a", { status: "ended" })] });
      expect(await ended.plan("a")).toEqual({ kind: "skip", reason: "already_ended" });
      const late = setup({ lots: [lot("a", { endTime: inMinutes(-2) })] });
      expect(await late.plan("a")).toEqual({ kind: "skip", reason: "already_ended" });
    });

    it("D8: skips when the sale is cancelled", async () => {
      const { plan } = setup({ lots: [lot("a")], sale: { status: "cancelled" } });
      expect(await plan("a")).toEqual({ kind: "skip", reason: "sale_not_running" });
    });

    it("skips a lot that is gone", async () => {
      const { plan } = setup({ lots: [] });
      expect((await plan("a")).kind).toBe("skip");
    });
  });

  describe("D9: once per lot and person", () => {
    it("does not send again once the lot was marked sent", async () => {
      const { plan, sent } = setup({ lots: [lot("a")] });
      const first = await plan("a");
      expect(first.kind).toBe("send");
      if (first.kind === "send") sent.add(first.coveredKeys[0] as string);
      expect(await plan("a")).toEqual({ kind: "skip", reason: "already_sent" });
    });

    it("does not send a lot alone after it was listed in a digest", async () => {
      const { plan, sent } = setup({ lots: [lot("a"), lot("b", { endTime: inMinutes(61) })] });
      const digest = await plan("a", ["a", "b"]);
      expect(digest.kind === "send" && digest.coveredKeys).toEqual([
        `ending_soon_email:a:${USER}`,
        `ending_soon_email:b:${USER}`,
      ]);
      if (digest.kind === "send") for (const k of digest.coveredKeys) sent.add(k);
      expect(await plan("b")).toEqual({ kind: "skip", reason: "already_sent" });
    });
  });

  describe("D4: grouping lots closing in the same run", () => {
    it("sends one email for the lead lot listing every eligible lot, soonest first", async () => {
      const { plan } = setup({
        lots: [lot("a", { endTime: inMinutes(60) }), lot("b", { endTime: inMinutes(59) })],
      });
      const result = await plan("a", ["b", "a"]);
      expect(result).toEqual({ kind: "skip", reason: "grouped" });
      const lead = await plan("b", ["b", "a"]);
      expect(lead.kind === "send" && lead.vars.lots.map((l) => l.lotTitle)).toEqual([
        "Lot b",
        "Lot a",
      ]);
      expect(lead.kind === "send" && lead.idempotencyKey).toBe(`ending_soon_email:b:${USER}`);
    });

    it("leaves a lot with the person's own reminder out of the list", async () => {
      const { plan } = setup({
        lots: [lot("a", { endTime: inMinutes(59) }), lot("b", { endTime: inMinutes(60) })],
        reminders: [{ lotId: "a", kind: "hour_before_close" }],
      });
      expect(await plan("a", ["a", "b"])).toEqual({ kind: "skip", reason: "own_reminder" });
      const result = await plan("b", ["a", "b"]);
      expect(result.kind === "send" && result.vars.lots.map((l) => l.lotTitle)).toEqual(["Lot b"]);
    });

    it("lists up to five lots and counts the rest", async () => {
      const lots = Array.from({ length: 7 }, (_, i) =>
        lot(`l${i}`, { endTime: inMinutes(59 + i / 10) }),
      );
      const { plan } = setup({ lots });
      const ids = lots.map((l) => l.id);
      const result = await plan("l0", ids);
      expect(result.kind === "send" && result.vars.lots).toHaveLength(5);
      expect(result.kind === "send" && result.vars.moreCount).toBe(2);
    });

    it("a single lot in the run gets its own email", async () => {
      const { plan } = setup({ lots: [lot("a")] });
      const result = await plan("a", ["a"]);
      expect(result.kind === "send" && result.vars.lots).toHaveLength(1);
      expect(result.kind === "send" && result.vars.moreCount).toBeUndefined();
    });
  });
});
