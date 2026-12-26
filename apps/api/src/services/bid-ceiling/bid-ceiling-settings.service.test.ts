import type {
  BidCeilingChange,
  BidCeilingChangeInput,
  BidCeilingChangeOutcome,
  BidCeilingView,
  IBidCeilingSettingsStore,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import type { IDomainEventSink } from "../domain-event-sink.js";
import { BidCeilingSettingsService } from "./bid-ceiling-settings.service.js";

const VIEW: BidCeilingView = {
  override: "200000000.00",
  effective: "200000000.00",
  inherited: "100000000.00",
  platformDefault: "100000000.00",
  maximum: "1000000000.00",
};
const ACTOR = { userId: "staff-1" };
const TX = { tx: true };

function setup(outcome: BidCeilingChangeOutcome, change?: BidCeilingChange) {
  const published: unknown[] = [];
  const bound: unknown[] = [];
  const sink: IDomainEventSink = {
    publish: vi.fn(),
    withTx: (tx) => {
      bound.push(tx);
      return {
        publish: async (event) => void published.push(event),
        withTx: () => sink,
      };
    },
  };
  const run = async (_id: string | undefined, input: BidCeilingChangeInput) => {
    if (outcome.outcome === "changed" && change) await input.record(TX, change);
    return outcome;
  };
  const store = {
    viewLot: vi.fn().mockResolvedValue(VIEW),
    viewSale: vi.fn().mockResolvedValue(null),
    viewPlatform: vi.fn().mockResolvedValue(VIEW),
    changeLot: vi.fn(run),
    changeSale: vi.fn(run),
    changePlatformDefault: vi.fn((input: BidCeilingChangeInput) => run(undefined, input)),
  } satisfies IBidCeilingSettingsStore;
  return {
    service: new BidCeilingSettingsService({ store, events: sink }),
    store,
    published,
    bound,
  };
}

const BODY = { ceiling: "200000000.00", reason: "Rare collection, estimate raised" };

describe("BidCeilingSettingsService", () => {
  it("writes lot.bid_ceiling_changed with the old and new values, the reason and the staff member", async () => {
    const change: BidCeilingChange = {
      level: "lot",
      subjectId: "lot-1",
      saleId: "sale-1",
      previous: "100000000.00",
      value: "200000000.00",
    };
    const { service, published, bound, store } = setup(
      { outcome: "changed", change, view: VIEW },
      change,
    );
    const result = await service.changeLot(ACTOR, "lot-1", BODY);
    expect(result.isOk()).toBe(true);
    expect(store.changeLot).toHaveBeenCalledWith(
      "lot-1",
      expect.objectContaining({ proposed: "200000000.00", userId: "staff-1" }),
    );
    // Written on the change's own transaction, so the audit log never misses one.
    expect(bound).toEqual([TX]);
    expect(published).toEqual([
      {
        aggregateType: "lot",
        aggregateId: "lot-1",
        eventType: "lot.bid_ceiling_changed",
        actorUserId: "staff-1",
        payload: {
          saleId: "sale-1",
          previous: "100000000.00",
          ceiling: "200000000.00",
          reason: "Rare collection, estimate raised",
          staffUserId: "staff-1",
        },
      },
    ]);
  });

  it("writes sale.bid_ceiling_changed for a sale, including a cleared override", async () => {
    const change: BidCeilingChange = {
      level: "sale",
      subjectId: "sale-1",
      saleId: "sale-1",
      previous: "200000000.00",
      value: null,
    };
    const { service, published } = setup({ outcome: "changed", change, view: VIEW }, change);
    await service.changeSale(ACTOR, "sale-1", { ceiling: null, reason: "Back to the default" });
    expect(published).toEqual([
      {
        aggregateType: "sale",
        aggregateId: "sale-1",
        eventType: "sale.bid_ceiling_changed",
        actorUserId: "staff-1",
        payload: {
          previous: "200000000.00",
          ceiling: null,
          reason: "Back to the default",
          staffUserId: "staff-1",
        },
      },
    ]);
  });

  it("writes bidding_setting.changed for the platform default", async () => {
    const change: BidCeilingChange = {
      level: "platform",
      subjectId: "bid_ceiling_default",
      saleId: null,
      previous: "100000000.00",
      value: "50000000.00",
    };
    const { service, published } = setup({ outcome: "changed", change, view: VIEW }, change);
    await service.changePlatformDefault(ACTOR, {
      ceiling: "50000000",
      reason: "Smaller house limit",
    });
    expect(published).toEqual([
      {
        aggregateType: "bidding_setting",
        aggregateId: "bid_ceiling_default",
        eventType: "bidding_setting.changed",
        actorUserId: "staff-1",
        payload: {
          key: "bid_ceiling_default",
          previous: "100000000.00",
          value: "50000000.00",
          reason: "Smaller house limit",
          staffUserId: "staff-1",
        },
      },
    ]);
  });

  it("writes no event when nothing changed", async () => {
    const { service, published } = setup({ outcome: "unchanged", view: VIEW });
    const result = await service.changeLot(ACTOR, "lot-1", BODY);
    expect(result.isOk()).toBe(true);
    expect(published).toEqual([]);
  });

  it.each([
    [
      "ceiling_below_current",
      { current: "100000000.00" },
      "The ceiling can only go up. It is £100,000,000 now.",
    ],
    [
      "ceiling_above_maximum",
      { maximum: "1000000000.00" },
      "The ceiling can be at most £1,000,000,000.",
    ],
    [
      "ceiling_below_lot_prices",
      { required: "120000000.00", requiredFor: "high_estimate" },
      "The ceiling must be at least the lot's high estimate (£120,000,000).",
    ],
  ] as const)("refuses with %s, its details and no event", async (code, details, message) => {
    const { service, published } = setup({
      outcome: "refused",
      refusal: { code, details },
    });
    const result = await service.changeLot(ACTOR, "lot-1", BODY);
    expect(result.isErr()).toBe(true);
    expect(result._unsafeUnwrapErr()).toMatchObject({
      kind: "refused",
      status: 400,
      message,
      refusal: { code, details },
    });
    expect(published).toEqual([]);
  });

  it("answers 404 for a lot or sale that is not there", async () => {
    const { service } = setup({ outcome: "not_found" });
    expect((await service.changeLot(ACTOR, "x", BODY))._unsafeUnwrapErr()).toMatchObject({
      status: 404,
      message: "We couldn't find that lot.",
    });
    expect((await service.changeSale(ACTOR, "x", BODY))._unsafeUnwrapErr()).toMatchObject({
      status: 404,
      message: "We couldn't find that sale.",
    });
    expect((await service.sale("x"))._unsafeUnwrapErr()).toMatchObject({ status: 404 });
  });
});
