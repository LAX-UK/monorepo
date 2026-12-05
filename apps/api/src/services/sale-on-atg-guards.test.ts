/**
 * Every server-side refusal for a sale ATG owns, in one place, so a refactor cannot remove a guard
 * unnoticed. The Sales list hides or disables these actions, but the server refuses them whatever
 * the page shows: each state a sale can be in answers with the one sentence staff read in the
 * menus, and the guards are the ones the lifecycle services call (publish and bulk publish, cancel
 * and bulk cancel, delete and bulk delete, time zone, lots). The services' own tests cover that
 * each calls its guard (sale.service.test, sale-soft-delete.service.test, sale-time-zone.test).
 */
import type { ISaleChannelReader } from "@auction/persistence/interfaces";
import {
  type AtgLotChannelState,
  type AtgSaleOwnershipSnapshot,
  SALE_ON_ATG_REFUSAL_KINDS,
  type SaleOnAtgRefusalKind,
  resolveSaleSellingPlatform,
  saleOnAtgRefusal,
} from "@auction/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertLotPublishable } from "../lib/lot-publish-policy.js";
import {
  assertCanCancelSaleOnAtg,
  assertCanPublishOnLax,
  assertCanSoftDeleteSaleOnAtg,
  assertLotMovableOnAtg,
  assertTimeZoneChangeableOnAtg,
} from "./sale-channel-guards.js";

const NOW = new Date("2026-12-12T10:00:00.000Z");

const base = (
  remote: "published" | "closed",
  patch: Partial<AtgSaleOwnershipSnapshot> = {},
): AtgSaleOwnershipSnapshot => ({
  saleStatus: "draft",
  atgRemoteStatus: remote,
  atgLinked: true,
  atgSoldLotCount: remote === "closed" ? 3 : 0,
  sellingPlatform: resolveSaleSellingPlatform({
    saleStatus: "draft",
    atgRemoteStatus: remote,
    atgLinked: true,
    atgSoldLotCount: remote === "closed" ? 3 : 0,
  }),
  atgDistribution: "public_marketplace",
  atgLotCount: 10,
  atgEndedLotCount: 0,
  atgLastPolledAt: "2026-12-12T09:58:00.000Z",
  saleStartTime: "2026-12-01T10:00:00.000Z",
  saleEndTime: "2026-12-13T19:00:00.000Z",
  ...patch,
});

/** One ATG-owned sale for each sentence staff can be given. */
const STATES: Record<SaleOnAtgRefusalKind, AtgSaleOwnershipSnapshot> = {
  upcoming: base("published", {
    saleStartTime: "2026-12-14T10:00:00.000Z",
    saleEndTime: "2026-12-15T10:00:00.000Z",
  }),
  live: base("published"),
  bidding_closed: base("published", {
    saleEndTime: "2026-12-12T09:00:00.000Z",
    atgEndedLotCount: 10,
  }),
  changed: base("published", { atgRemotePublished: false }),
  not_found: base("published", { atgRemoteMissingAt: "2026-12-12T09:58:00.000Z" }),
  ended: base("closed", { atgClosedAt: "2026-12-12T09:30:00.000Z" }),
};

function reader(
  snapshot: AtgSaleOwnershipSnapshot | null,
  lot: AtgLotChannelState = { linked: false, numberOfBids: 0, sold: false },
): ISaleChannelReader {
  return {
    getSaleOwnership: async () => snapshot,
    getSaleOwnerships: async () => new Map(snapshot ? [["s1", snapshot]] : []),
    getLotAtgState: async () => lot,
    getLotResults: async () => new Map(),
  };
}

const lifecycleGuards = [
  ["publish (single and bulk)", assertCanPublishOnLax],
  ["cancel (single and bulk)", assertCanCancelSaleOnAtg],
  ["delete (single and bulk)", assertCanSoftDeleteSaleOnAtg],
] as const;

describe("a sale ATG owns refuses the lifecycle actions in every state", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("covers every refusal sentence", () => {
    expect(Object.keys(STATES).sort()).toEqual([...SALE_ON_ATG_REFUSAL_KINDS].sort());
  });

  describe.each(lifecycleGuards)("%s", (_action, guard) => {
    it.each(SALE_ON_ATG_REFUSAL_KINDS)("is refused with the %s sentence", async (kind) => {
      expect(await guard(reader(STATES[kind]), "s1")).toMatchObject({
        status: 409,
        code: "sale_on_atg",
        message: saleOnAtgRefusal(kind),
      });
    });

    it("lets a sale ATG does not own through", async () => {
      const freeAgain = base("closed", { atgSoldLotCount: 0, sellingPlatform: "free" });
      expect(await guard(reader(freeAgain), "s1")).toBeNull();
    });
  });

  it("refuses to change the time zone while ATG holds the auction, and once it sold", async () => {
    for (const kind of SALE_ON_ATG_REFUSAL_KINDS) {
      expect(await assertTimeZoneChangeableOnAtg(reader(STATES[kind]), "s1")).toMatchObject({
        status: 409,
        code: "sale_on_atg",
      });
    }
  });

  it("refuses to publish a single lot of the sale, which is still a LAX draft", () => {
    const draftSale = { id: "s1", status: "draft" } as Parameters<
      typeof assertLotPublishable
    >[1]["sale"];
    const lot = {
      id: "lot-1",
      status: "draft",
      images: ["a.jpg"],
      description: "A catalogue note",
    } as unknown as Parameters<typeof assertLotPublishable>[0];
    const result = assertLotPublishable(lot, { sale: draftSale });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("use_sale_publish");
  });

  describe("a lot of the sale", () => {
    const withBids: AtgLotChannelState = { linked: true, numberOfBids: 2, sold: false };
    const sold: AtgLotChannelState = { linked: true, numberOfBids: 1, sold: true };

    it("cannot be moved or deleted once it has bids on ATG", async () => {
      expect(await assertLotMovableOnAtg(reader(STATES.live, withBids), "l1", "s1")).toMatchObject({
        status: 409,
        code: "lot_on_atg",
      });
    });

    it("cannot be moved or deleted once it sold on ATG", async () => {
      expect(await assertLotMovableOnAtg(reader(STATES.ended, sold), "l1", "s1")).toMatchObject({
        status: 409,
        code: "lot_on_atg",
      });
    });

    it("can be moved while it has no bids", async () => {
      expect(await assertLotMovableOnAtg(reader(STATES.live), "l1", "s1")).toBeNull();
    });
  });
});
