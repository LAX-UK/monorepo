import type { Lot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import {
  PartnerClosingTodayEmailJob,
  type PartnerClosingTodayEmailJobDeps,
} from "./partner-closing-today-email.job.js";

const NOW = new Date("2027-01-19T09:05:00Z");
const FIRST_CLOSE = new Date("2027-01-19T19:00:00Z");

const sale = {
  id: "sale-1",
  title: "Winter paintings",
  endTime: FIRST_CLOSE,
  timeZone: "Europe/London",
} as unknown as Sale;

const lot = (n: number) =>
  ({
    id: `lot-${n}`,
    title: `Work ${n}`,
    lotNumber: n,
    images: [],
    startingPrice: "500.00",
    marketingDetails: {},
  }) as unknown as Lot;

type Options = {
  enabled?: boolean;
  now?: Date;
  lots?: number[];
  userIds?: string[];
  /** Notification types that reach the person. */
  delivers?: (type: string) => boolean;
  reminders?: { lotId: string; kind: string }[];
  partnerSaleUrl?: string | null;
  firstClose?: Date;
};

function setup(options: Options = {}) {
  const numbers = options.lots ?? [2, 1];
  const userIds = options.userIds ?? ["u1"];
  const delivers = options.delivers ?? (() => true);
  const watches = userIds.flatMap((userId) =>
    numbers.map((n) => ({
      userId,
      saleId: sale.id,
      lotId: `lot-${n}`,
      partnerSaleUrl: options.partnerSaleUrl ?? null,
    })),
  );
  const listWatches = vi.fn().mockResolvedValue(watches);
  const enqueue = vi.fn().mockResolvedValue({});
  const markCovered = vi.fn().mockResolvedValue(undefined);
  const deps = {
    enabled: () => options.enabled ?? true,
    watches: { listWatches },
    told: { markCovered },
    sales: {
      findByIds: vi
        .fn()
        .mockResolvedValue([{ ...sale, endTime: options.firstClose ?? FIRST_CLOSE }]),
    },
    lots: { findByIds: vi.fn().mockResolvedValue(numbers.map(lot)) },
    users: {
      findById: vi.fn(async (id: string) => ({ email: `${id}@example.test`, name: "Sam Example" })),
    },
    zones: { zonesFor: vi.fn().mockResolvedValue(new Map()) },
    reminders: { listForUser: vi.fn().mockResolvedValue(options.reminders ?? []) },
    delivery: {
      wouldDeliver: vi.fn(async (_userId: string, payload: { type: string }) =>
        delivers(payload.type),
      ),
    },
    emailChannel: { channelKind: "email", supports: () => true },
    email: { enqueue },
    images: { resolve: vi.fn().mockResolvedValue(null) },
    links: {
      webBaseUrl: "https://lax.bid/",
      partnerSiteUrl: null,
      changeZoneUrl: "https://account.lax.bid/zone",
      manageUrl: "https://lax.bid/settings#alerts",
      unsubscribeUrl: (userId: string, type: string) => `https://lax.bid/u/${userId}/${type}`,
    },
    signInWithAccount: false,
  } as unknown as PartnerClosingTodayEmailJobDeps;
  const job = new PartnerClosingTodayEmailJob(deps);
  return { run: () => job.sendDue(options.now ?? NOW), enqueue, markCovered, listWatches };
}

describe("PartnerClosingTodayEmailJob", () => {
  it("does nothing while the email is switched off", async () => {
    const t = setup({ enabled: false });
    await expect(t.run()).resolves.toEqual({ sent: 0, failed: 0 });
    expect(t.listWatches).not.toHaveBeenCalled();
    expect(t.enqueue).not.toHaveBeenCalled();
    expect(t.markCovered).not.toHaveBeenCalled();
  });

  it("reads first closes up to 09:00 UK time tomorrow", async () => {
    const t = setup();
    await t.run();
    expect(t.listWatches).toHaveBeenCalledWith(NOW, new Date("2027-01-20T09:00:00Z"));
  });

  it("sends one email per person and sale, lots in order, and records them", async () => {
    const t = setup();
    await expect(t.run()).resolves.toEqual({ sent: 1, failed: 0 });
    const input = t.enqueue.mock.calls[0]?.[0];
    expect(input).toMatchObject({
      template: "partner-closing-today",
      to: "u1@example.test",
      idempotencyKey: "partner_closing_today:sale-1:u1",
    });
    expect(input.vars).toMatchObject({
      userName: "Sam",
      closingDay: "today",
      ukTime: "19:00",
      partnerSaleUrl: "https://auctions.lax.bid/",
      unsubscribeUrl: "https://lax.bid/u/u1/watchlist_ending_soon",
    });
    expect(input.vars.lots.map((l: { lotNumber: number }) => l.lotNumber)).toEqual([1, 2]);
    expect(input.vars.lots[0].priceLine).toBe("Starting at £500");
    expect(input.vars.closesFrom).toBeUndefined();
    expect(t.markCovered).toHaveBeenCalledWith(
      "u1",
      ["lot-1", "lot-2"],
      "partner_closing_today:sale-1:u1",
    );
  });

  it("uses the sale's page on the partner site, and never another site", async () => {
    const own = setup({ partnerSaleUrl: "https://auctions.lax.bid/auctions/9/a" });
    await own.run();
    expect(own.enqueue.mock.calls[0]?.[0].vars.partnerSaleUrl).toBe(
      "https://auctions.lax.bid/auctions/9/a",
    );
    const other = setup({ partnerSaleUrl: "https://example.test/auctions/9" });
    await other.run();
    expect(other.enqueue.mock.calls[0]?.[0].vars.partnerSaleUrl).toBe("https://auctions.lax.bid/");
  });

  it("waits for 09:00 UK time and does not send once closing has begun", async () => {
    for (const now of [new Date("2027-01-19T08:55:00Z"), FIRST_CLOSE]) {
      const t = setup({ now });
      await t.run();
      expect(t.enqueue).not.toHaveBeenCalled();
    }
  });

  it("emails an early sale the day before, as tomorrow, under the same once-only key", async () => {
    const firstClose = new Date("2027-01-20T08:30:00Z");
    const eve = setup({ firstClose });
    await eve.run();
    const onTheDay = setup({ firstClose, now: new Date("2027-01-20T07:00:00Z") });
    await onTheDay.run();

    const [first] = eve.enqueue.mock.calls[0] ?? [];
    const [second] = onTheDay.enqueue.mock.calls[0] ?? [];
    expect(first.vars).toMatchObject({ closingDay: "tomorrow", ukTime: "08:30" });
    expect(second.vars).toMatchObject({ closingDay: "today" });
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
  });

  it("lists five lots, counts the rest and records them all", async () => {
    const t = setup({ lots: [1, 2, 3, 4, 5, 6, 7] });
    await t.run();
    const vars = t.enqueue.mock.calls[0]?.[0].vars;
    expect(vars.lots).toHaveLength(5);
    expect(vars.moreCount).toBe(2);
    expect(t.markCovered.mock.calls[0]?.[1]).toHaveLength(7);
  });

  it("sends nothing to someone the Ending soon email does not reach", async () => {
    const t = setup({ delivers: (type) => type !== "watchlist_ending_soon" });
    await t.run();
    expect(t.enqueue).not.toHaveBeenCalled();
    expect(t.markCovered).not.toHaveBeenCalled();
  });

  it("leaves out a lot whose day-before reminder email reaches the person", async () => {
    const reminders = [{ lotId: "lot-1", kind: "day_before_close" }];
    const some = setup({ reminders });
    await some.run();
    expect(some.markCovered.mock.calls[0]?.[1]).toEqual(["lot-2"]);

    const all = setup({ reminders, lots: [1] });
    await all.run();
    expect(all.enqueue).not.toHaveBeenCalled();
  });

  it("keeps the lot when that reminder's email would not be delivered", async () => {
    const t = setup({
      reminders: [{ lotId: "lot-1", kind: "day_before_close" }],
      delivers: (type) => type !== "watchlist_reminder",
    });
    await t.run();
    expect(t.markCovered.mock.calls[0]?.[1]).toEqual(["lot-1", "lot-2"]);
  });

  it("carries on past a failure and records nothing for it", async () => {
    const t = setup({ userIds: ["u1", "u2"] });
    t.enqueue.mockRejectedValueOnce(new Error("outbox unavailable"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(t.run()).resolves.toEqual({ sent: 1, failed: 1 });
    expect(t.markCovered).toHaveBeenCalledTimes(1);
    expect(t.markCovered.mock.calls[0]?.[0]).toBe("u2");
    vi.restoreAllMocks();
  });
});
