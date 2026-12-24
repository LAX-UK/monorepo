import { RecipientClock } from "@auction/email";
import type { Bid, Lot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { NotificationDeliveryPolicy } from "../notification-delivery.policy.js";
import {
  ClosingSoonEmailPlanner,
  type ClosingSoonPlanInput,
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
  /** Accounts the person muted. */
  muted?: string[];
  /** Reading the current leader fails. */
  failLeader?: boolean;
  reminders?: { lotId: string; kind: string }[];
  /** The person's email switch for the reminder (Watching email); on unless set to false. */
  reminderEmail?: boolean;
  /** The email channel does not support the reminder type. */
  channelIgnoresReminder?: boolean;
  /** Counts reads of the reminder's email switch. */
  switchReads?: { count: number };
  sent?: Set<string>;
  /** Releasing a claim fails, as when the store is down. */
  failDelete?: boolean;
  /** The owner already holding a run's claim, as left by an earlier attempt. */
  claimOwners?: Map<string, string>;
};

function setup(world: World) {
  const sent = world.sent ?? new Set<string>();
  const claims = new Set<string>();
  const owners = world.claimOwners ?? new Map<string, string>();
  const queried: string[][] = [];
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
      findHighestForLot: async (id) => {
        if (world.failLeader) throw new Error("db down");
        return world.highest?.[id] ?? null;
      },
      listForBidderOnLots: async (_user, lotIds) => {
        queried.push([...lotIds]);
        return (world.mine ?? []).filter((b) => lotIds.includes(b.lotId));
      },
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
    sent: {
      coveredLotIds: async (_user, ids) => new Set(ids.filter((id) => sent.has(id))),
      markCovered: async (_user, ids) => {
        for (const id of ids) sent.add(id);
      },
    },
    mutes: { listMutedAccountIds: async () => world.muted ?? [] },
    // The dispatcher's own delivery rule, with fake readers underneath.
    delivery: new NotificationDeliveryPolicy(
      {
        isChannelEnabled: async (_user, type, channel) => {
          if (world.switchReads) world.switchReads.count += 1;
          return type === "watchlist_reminder" && channel === "email"
            ? world.reminderEmail !== false
            : true;
        },
      },
      { listMutedAccountIds: async () => world.muted ?? [] },
    ),
    claims: {
      tryClaim: async (key, _ttl, owner) => {
        if (claims.has(key)) return false;
        claims.add(key);
        if (owner) owners.set(key, owner);
        return true;
      },
      get: async (key) => owners.get(key) ?? (claims.has(key) ? "__pending__" : null),
      delete: async (key) => {
        if (world.failDelete) throw new Error("redis down");
        claims.delete(key);
        owners.delete(key);
      },
    },
  });
  const plan = (
    lotId: string,
    runLotIds: string[] = [lotId],
    savedZone: string | null = null,
    extra: Partial<ClosingSoonPlanInput> = {},
  ) =>
    planner.plan({
      userId: USER,
      legalEntityId: null,
      notificationType: "lot_ending_soon",
      lotId,
      emailChannel: {
        channelKind: "email",
        supports: (type) => !(world.channelIgnoresReminder && type === "watchlist_reminder"),
      },
      runLotIds,
      clock: new RecipientClock(savedZone, NOW, "https://account.test/zone"),
      lotUrl: (l) => `https://test.lax.bid/lot/${l.id}`,
      now: NOW,
      ...extra,
    });
  return { plan, sent, claims, planner, queried };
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

    it("D2: a reminder whose email is off does not suppress it", async () => {
      const { plan } = setup({
        lots: [lot("a")],
        reminders: [{ lotId: "a", kind: "hour_before_close" }],
        reminderEmail: false,
      });
      expect((await plan("a")).kind).toBe("send");
    });

    it("D2: a reminder is never muted (the job sends it about no account), so a muted closing-soon account does not stop it suppressing the email", async () => {
      const { plan } = setup({
        lots: [lot("a")],
        reminders: [{ lotId: "a", kind: "hour_before_close" }],
        muted: ["org-muted"],
      });
      expect(
        await plan("a", ["a"], null, {
          legalEntityId: "org-muted",
          accountByLot: { a: "org-muted" },
        }),
      ).toEqual({ kind: "skip", reason: "own_reminder" });
    });

    it("D2: a reminder the email channel would not carry does not suppress it", async () => {
      const { plan } = setup({
        lots: [lot("a")],
        reminders: [{ lotId: "a", kind: "hour_before_close" }],
        channelIgnoresReminder: true,
      });
      expect((await plan("a")).kind).toBe("send");
    });

    it("reads the reminder's email switch once for the person, not once per lot", async () => {
      const switchReads = { count: 0 };
      const lots = [lot("a"), lot("b"), lot("c")];
      const { plan } = setup({
        lots,
        reminders: lots.map((l) => ({ lotId: l.id, kind: "hour_before_close" })),
        reminderEmail: false,
        switchReads,
      });
      await plan("a", ["a", "b", "c"]);
      expect(switchReads.count).toBe(1);
    });

    it("D2: no reminder sends", async () => {
      const { plan } = setup({ lots: [lot("a")] });
      expect((await plan("a")).kind).toBe("send");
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
    it("does not send again once the lot was recorded as sent", async () => {
      const { plan, planner } = setup({ lots: [lot("a")] });
      const first = await plan("a");
      expect(first.kind).toBe("send");
      if (first.kind === "send") {
        await planner.markSent(USER, first.coveredLotIds, first.idempotencyKey);
      }
      expect(await plan("a")).toEqual({ kind: "skip", reason: "already_sent" });
    });

    it("does not send a lot alone after it was listed in a digest", async () => {
      const { plan, planner } = setup({ lots: [lot("a"), lot("b", { endTime: inMinutes(61) })] });
      const digest = await plan("a", ["a", "b"]);
      expect(digest.kind === "send" && digest.coveredLotIds).toEqual(["a", "b"]);
      if (digest.kind === "send") {
        await planner.markSent(USER, digest.coveredLotIds, digest.idempotencyKey);
      }
      expect(await plan("b")).toEqual({ kind: "skip", reason: "already_sent" });
    });

    it("never lists a lot again once it was recorded, even with every claim gone (a cache flush)", async () => {
      const { plan, claims } = setup({
        lots: [lot("a"), lot("b", { endTime: inMinutes(61) })],
        sent: new Set(["a"]),
      });
      claims.clear();
      const result = await plan("b", ["a", "b"]);
      expect(result.kind === "send" && result.vars.lots.map((l) => l.lotTitle)).toEqual(["Lot b"]);
    });
  });

  describe("D6: standing from the person's bids on the listed lots", () => {
    it("reads the person's bids on the listed lots only, so an old bid is still found", async () => {
      const { plan, queried } = setup({
        lots: [lot("a")],
        highest: { a: bid("a", OTHER, "1300") },
        mine: [bid("a", USER, "1100")],
      });
      const result = await plan("a");
      expect(queried).toEqual([["a"]]);
      expect(result.kind === "send" && result.vars.lots[0]?.standing).toBe("outbid");
      expect(result.kind === "send" && result.vars.lots[0]?.yourBid).toContain("1,100");
    });

    it("says leading when the same member leads through another of their own accounts", async () => {
      const leader = {
        ...bid("a", USER, "1250"),
        buyerLegalEntityId: "org-other",
      } as unknown as Bid;
      const { plan } = setup({
        lots: [lot("a")],
        highest: { a: leader },
        mine: [bid("a", USER, "1250")],
      });
      const result = await plan("a", ["a"], null, { legalEntityId: "org-mine" });
      expect(result.kind === "send" && result.vars.lots[0]?.standing).toBe("leading");
    });
  });

  describe("D4: grouping lots closing in the same run", () => {
    it("sends one email for the first row to reach it, listing every eligible lot soonest first", async () => {
      const { plan } = setup({
        lots: [lot("a", { endTime: inMinutes(60) }), lot("b", { endTime: inMinutes(59) })],
      });
      // The later-closing lot's row arrives first: it speaks for the run and sends both.
      const first = await plan("a", ["b", "a"]);
      expect(first.kind === "send" && first.vars.lots.map((l) => l.lotTitle)).toEqual([
        "Lot b",
        "Lot a",
      ]);
      expect(first.kind === "send" && first.idempotencyKey).toBe(`ending_soon_email:a:${USER}`);
      expect(await plan("b", ["b", "a"])).toEqual({ kind: "skip", reason: "grouped" });
    });

    it("a race between two rows of one run yields exactly one email", async () => {
      const { plan } = setup({
        lots: [lot("a", { endTime: inMinutes(60) }), lot("b", { endTime: inMinutes(59) })],
      });
      const results = await Promise.all([plan("a", ["b", "a"]), plan("b", ["b", "a"])]);
      expect(results.filter((r) => r.kind === "send")).toHaveLength(1);
      expect(results.filter((r) => r.kind === "skip" && r.reason === "grouped")).toHaveLength(1);
    });

    it("lets a later row send once the claim holder gave the run back", async () => {
      const { plan, planner } = setup({
        lots: [lot("a", { endTime: inMinutes(60) }), lot("b", { endTime: inMinutes(59) })],
      });
      const holder = await plan("a", ["b", "a"]);
      expect(holder.kind).toBe("send");
      if (holder.kind === "send") await planner.releaseClaim(holder.claimKey);
      const next = await plan("b", ["b", "a"]);
      expect(next.kind === "send" && next.vars.lots).toHaveLength(2);
    });

    it("lets the holder's own retry send after it crashed before queuing, and still keeps other rows out", async () => {
      const { plan } = setup({
        lots: [lot("a", { endTime: inMinutes(60) }), lot("b", { endTime: inMinutes(59) })],
      });
      const holder = await plan("a", ["b", "a"]);
      expect(holder.kind).toBe("send");
      // The holder crashed before queuing, so nothing was recorded and the claim was not released.
      expect(await plan("b", ["b", "a"])).toEqual({ kind: "skip", reason: "grouped" });
      const retry = await plan("a", ["b", "a"]);
      expect(retry.kind === "send" && retry.vars.lots).toHaveLength(2);
    });

    it("gives the run back itself when building the email fails", async () => {
      const { plan, claims } = setup({ lots: [lot("a")], failLeader: true });
      await expect(plan("a")).rejects.toThrow("db down");
      expect(claims.size).toBe(0);
    });

    it("keeps the original error, and logs, when giving the run back also fails", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const { plan } = setup({ lots: [lot("a")], failLeader: true, failDelete: true });
      await expect(plan("a")).rejects.toThrow("db down");
      expect(error).toHaveBeenCalledWith(
        "[closing-soon-email] could not release the run claim",
        expect.objectContaining({
          lotId: "a",
          error: expect.objectContaining({ message: "redis down" }),
        }),
      );
      error.mockRestore();
    });

    it("lets another lot send when the lead lot is muted, and never lists the muted lot", async () => {
      const { plan } = setup({
        lots: [lot("a", { endTime: inMinutes(59) }), lot("b", { endTime: inMinutes(60) })],
        muted: ["org-muted"],
      });
      const accountByLot = { a: "org-muted", b: null };
      // The muted lead's row is silenced by the dispatcher, so it never claims; if it reached the
      // planner it would be skipped. The other lot's row sends, with the muted lot left out.
      const silenced = await plan("a", ["a", "b"], null, {
        accountByLot,
        legalEntityId: "org-muted",
      });
      expect(silenced).toEqual({ kind: "skip", reason: "muted" });
      const result = await plan("b", ["a", "b"], null, { accountByLot });
      expect(result.kind === "send" && result.vars.lots.map((l) => l.lotTitle)).toEqual(["Lot b"]);
      expect(result.kind === "send" && result.coveredLotIds).toEqual(["b"]);
    });

    it("never lists a muted lot in another lot's email", async () => {
      const { plan } = setup({
        lots: [lot("a", { endTime: inMinutes(60) }), lot("b", { endTime: inMinutes(59) })],
        muted: ["org-muted"],
      });
      const result = await plan("a", ["a", "b"], null, {
        accountByLot: { a: null, b: "org-muted" },
      });
      expect(result.kind === "send" && result.vars.lots.map((l) => l.lotTitle)).toEqual(["Lot a"]);
    });

    it("a skipped row never takes the run's claim", async () => {
      const { plan, claims } = setup({
        lots: [lot("a", { endTime: inMinutes(59) }), lot("b", { endTime: inMinutes(60) })],
        muted: ["org-muted"],
      });
      await plan("a", ["a", "b"], null, {
        accountByLot: { a: "org-muted", b: null },
        legalEntityId: "org-muted",
      });
      expect(claims.size).toBe(0);
    });

    it("does not mute an alert that is not about an account (a watcher)", async () => {
      const { plan } = setup({ lots: [lot("a")], muted: ["org-muted"] });
      expect((await plan("a")).kind).toBe("send");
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

    it("records the lots counted in 'and N more' as covered, so they are never listed again", async () => {
      const lots = Array.from({ length: 7 }, (_, i) =>
        lot(`l${i}`, { endTime: inMinutes(59 + i / 10) }),
      );
      const { plan } = setup({ lots });
      const result = await plan(
        "l0",
        lots.map((l) => l.id),
      );
      expect(result.kind === "send" && [...result.coveredLotIds].sort()).toEqual(
        lots.map((l) => l.id).sort(),
      );
    });

    it("a single lot in the run gets its own email", async () => {
      const { plan } = setup({ lots: [lot("a")] });
      const result = await plan("a", ["a"]);
      expect(result.kind === "send" && result.vars.lots).toHaveLength(1);
      expect(result.kind === "send" && result.vars.moreCount).toBeUndefined();
    });
  });
});
