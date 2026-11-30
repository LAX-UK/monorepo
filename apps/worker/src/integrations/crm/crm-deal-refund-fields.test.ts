import { describe, expect, it, vi } from "vitest";
import type { WorkerEnv } from "../../env.js";
import type { DomainEventRowForCrm } from "./crm-event-mappers.js";
import { CRM_ENTITY } from "./crm-field-constants.js";
import type { CrmPaymentRefundRecord, CrmShopRefundRecord } from "./crm-readers.js";
import { CrmSyncService } from "./crm-sync-service.js";
import { InMemoryCrmLinkRepo, fakeCrmGateway } from "./crm-test-doubles.js";
import {
  CRM_REFUND_STATE_MODULE,
  CRM_REFUND_STATE_PENDING_GRACE_MS,
  CRM_REFUND_STATE_PENDING_MODULE,
  penceToCrmCurrency,
  refundStatusFor,
} from "./handlers/crm-deal-sync-handler.js";
import { CrmSubjectLifecycleHandler } from "./handlers/crm-subject-lifecycle-handler.js";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const LOT_ID = "22222222-2222-4222-8222-222222222222";
const REFUND_ID = "33333333-3333-4333-8333-333333333333";
const PAYMENT_ID = "44444444-4444-4444-8444-444444444444";
const SHOP_DEAL = `shop-order:${ORDER_ID}`;
const LOT_DEAL = `lot-won:${LOT_ID}`;

function setup(options: { dealRefundFields?: { status: string; refundedSoFar: string } } = {}) {
  const gateway = fakeCrmGateway();
  const linkRepo = new InMemoryCrmLinkRepo();
  // What LAX holds when the event is handled; each test moves it as refunds land.
  const lax: { shop: CrmShopRefundRecord | null; payment: CrmPaymentRefundRecord | null } = {
    shop: null,
    payment: null,
  };
  const service = new CrmSyncService({
    gateway,
    linkRepo,
    env: {
      ZOHO_CRM_SYNC_MODE: "live",
      ZOHO_CRM_ENABLED_EVENT_TYPES: "shop.refund.completed,payment.refunded",
    } as WorkerEnv,
    mapperContext: {
      leadStatusNew: "New (Unassigned)",
      auctionPipeline: "Auction",
      dealStageLotWon: "Won",
      dealStagePaymentCaptured: "Paid",
      dealStagePaymentRefunded: "Refunded",
      dealStageShopPaid: "Shop Paid",
    },
    paymentLotReader: { findLotIdForPayment: vi.fn(async () => LOT_ID) },
    attributionReader: { loadFirstTouchFields: vi.fn() },
    enquiryReader: { findById: vi.fn() },
    dealNamingReader: { forLotWon: vi.fn(), forShopOrder: vi.fn() },
    shopEnquiryReader: { find: vi.fn() },
    shopRefundReader: { findById: vi.fn(async () => lax.shop) },
    paymentRefundReader: { findByPaymentId: vi.fn(async () => lax.payment) },
    dealSourceReader: { isDeliveryInFlight: vi.fn(async () => false) },
    ...(options.dealRefundFields ? { dealRefundFields: options.dealRefundFields } : {}),
  });
  return { gateway, linkRepo, service, lax };
}

async function seedDeal(linkRepo: InMemoryCrmLinkRepo, entityId: string, recordId: string) {
  await linkRepo.upsertLink({
    entityType: CRM_ENTITY.deal,
    entityId,
    zohoModule: "Deals",
    zohoRecordId: recordId,
    subjectId: "sub-1",
  });
}

const shopRefund = (id: number): DomainEventRowForCrm => ({
  id,
  eventType: "shop.refund.completed",
  aggregateId: REFUND_ID,
  schemaVersion: 1,
  payload: { schemaVersion: 1, refundId: REFUND_ID, orderId: ORDER_ID, status: "succeeded" },
});

const paymentRefunded = (id: number, cumulativeCents: number): DomainEventRowForCrm => ({
  id,
  eventType: "payment.refunded",
  aggregateId: PAYMENT_ID,
  schemaVersion: 1,
  payload: {
    stripeChargeId: "ch_1",
    amountCents: 100,
    cumulativeRefundedCents: cumulativeCents,
    currency: "gbp",
    sellerLegalEntityId: "55555555-5555-4555-8555-555555555555",
    via: "stripe_webhook",
  },
});

/** The refund-field writes the gateway received, in order. */
function refundFieldWrites(gateway: ReturnType<typeof fakeCrmGateway>) {
  return gateway.updateById.mock.calls
    .map(([call]) => call as { recordId: string; fields: Record<string, unknown> })
    .filter((call) => "Refund_Status" in call.fields)
    .map((call) => ({ recordId: call.recordId, ...call.fields }));
}

function stageWrites(gateway: ReturnType<typeof fakeCrmGateway>) {
  return gateway.updateById.mock.calls
    .map(([call]) => call as { fields: Record<string, unknown> })
    .filter((call) => "Stage" in call.fields);
}

describe("refund fields: values at the Zoho boundary", () => {
  it("maps the cumulative total to the picklist value", () => {
    expect(refundStatusFor(0, 5000)).toBe("None");
    expect(refundStatusFor(1, 5000)).toBe("Partly refunded");
    expect(refundStatusFor(4999, 5000)).toBe("Partly refunded");
    expect(refundStatusFor(5000, 5000)).toBe("Fully refunded");
  });

  it("turns integer pence into pounds for the currency field", () => {
    expect(penceToCrmCurrency(12_345)).toBe(123.45);
    expect(penceToCrmCurrency(5)).toBe(0.05);
    expect(penceToCrmCurrency(0)).toBe(0);
    expect(penceToCrmCurrency(-100)).toBe(0);
  });
});

describe("refund fields on a Shop order deal", () => {
  it("a partial refund sets Partly refunded with the cumulative amount and leaves the stage", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, SHOP_DEAL, "deal-9");
    lax.shop = { amountPence: 1250, refundedTotalPence: 1250, orderTotalPence: 5000 };

    const result = await service.syncEvent(shopRefund(10));

    expect(result.outcome).toBe("success");
    expect(refundFieldWrites(gateway)).toEqual([
      { recordId: "deal-9", Refund_Status: "Partly refunded", Refunded_So_Far: 12.5 },
    ]);
    expect(stageWrites(gateway)).toEqual([]);
    expect(gateway.createRecord).toHaveBeenCalledTimes(1);
    const state = await linkRepo.findByEntity(CRM_ENTITY.dealRefundState, SHOP_DEAL);
    expect(state).toMatchObject({
      zohoModule: CRM_REFUND_STATE_MODULE,
      subjectId: "sub-1",
      heldPayload: { applied: { eventId: 10, refundedPence: 1250 } },
    });
  });

  it("partials that add up to the total end Fully refunded, and the last moves the stage", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, SHOP_DEAL, "deal-9");

    lax.shop = { amountPence: 2000, refundedTotalPence: 2000, orderTotalPence: 5000 };
    await service.syncEvent(shopRefund(10));
    lax.shop = { amountPence: 2000, refundedTotalPence: 4000, orderTotalPence: 5000 };
    await service.syncEvent(shopRefund(11));
    lax.shop = { amountPence: 1000, refundedTotalPence: 5000, orderTotalPence: 5000 };
    const last = await service.syncEvent(shopRefund(12));

    expect(last.outcome).toBe("success");
    expect(refundFieldWrites(gateway)).toEqual([
      { recordId: "deal-9", Refund_Status: "Partly refunded", Refunded_So_Far: 20 },
      { recordId: "deal-9", Refund_Status: "Partly refunded", Refunded_So_Far: 40 },
      { recordId: "deal-9", Refund_Status: "Fully refunded", Refunded_So_Far: 50 },
    ]);
    expect(stageWrites(gateway)).toHaveLength(1);
    expect(stageWrites(gateway)[0]?.fields).toEqual({ Stage: "Refunded" });
  });

  it("a full refund moves the stage and sets Fully refunded", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, SHOP_DEAL, "deal-9");
    lax.shop = { amountPence: 5000, refundedTotalPence: 5000, orderTotalPence: 5000 };

    const result = await service.syncEvent(shopRefund(10));

    expect(result.outcome).toBe("success");
    expect(gateway.updateById).toHaveBeenNthCalledWith(1, {
      module: "Deals",
      recordId: "deal-9",
      fields: { Stage: "Refunded" },
    });
    expect(gateway.updateById).toHaveBeenNthCalledWith(2, {
      module: "Deals",
      recordId: "deal-9",
      fields: { Refund_Status: "Fully refunded", Refunded_So_Far: 50 },
    });
  });

  it("a replay of the same event writes the same values again", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, SHOP_DEAL, "deal-9");
    lax.shop = { amountPence: 1250, refundedTotalPence: 1250, orderTotalPence: 5000 };

    await service.syncEvent(shopRefund(10));
    const replay = await service.syncEvent(shopRefund(10));

    expect(replay.outcome).toBe("success");
    expect(refundFieldWrites(gateway)).toEqual([
      { recordId: "deal-9", Refund_Status: "Partly refunded", Refunded_So_Far: 12.5 },
      { recordId: "deal-9", Refund_Status: "Partly refunded", Refunded_So_Far: 12.5 },
    ]);
    // The partial refund's note is still added once.
    expect(gateway.createRecord).toHaveBeenCalledTimes(1);
  });

  it("an older event handled after a newer one never lowers Refunded so far", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, SHOP_DEAL, "deal-9");

    // The newer event lands first with the full total.
    lax.shop = { amountPence: 3000, refundedTotalPence: 5000, orderTotalPence: 5000 };
    await service.syncEvent(shopRefund(12));
    // The older event is retried later; even reading a stale total it writes nothing.
    lax.shop = { amountPence: 2000, refundedTotalPence: 2000, orderTotalPence: 5000 };
    const older = await service.syncEvent(shopRefund(11));

    expect(older.outcome).toBe("success");
    expect(refundFieldWrites(gateway)).toEqual([
      { recordId: "deal-9", Refund_Status: "Fully refunded", Refunded_So_Far: 50 },
    ]);
    const state = await linkRepo.findByEntity(CRM_ENTITY.dealRefundState, SHOP_DEAL);
    expect(state?.heldPayload).toEqual({ applied: { eventId: 12, refundedPence: 5000 } });
  });

  it("uses the configured field API names", async () => {
    const { gateway, linkRepo, service, lax } = setup({
      dealRefundFields: { status: "LAX_Refund_State", refundedSoFar: "LAX_Refunded" },
    });
    await seedDeal(linkRepo, SHOP_DEAL, "deal-9");
    lax.shop = { amountPence: 100, refundedTotalPence: 100, orderTotalPence: 5000 };

    await service.syncEvent(shopRefund(10));

    expect(gateway.updateById).toHaveBeenCalledWith({
      module: "Deals",
      recordId: "deal-9",
      fields: { LAX_Refund_State: "Partly refunded", LAX_Refunded: 1 },
    });
  });

  it("waits while another delivery is writing the deal's refund fields", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, SHOP_DEAL, "deal-9");
    await linkRepo.upsertLink({
      entityType: CRM_ENTITY.dealRefundState,
      entityId: SHOP_DEAL,
      zohoModule: CRM_REFUND_STATE_PENDING_MODULE,
      zohoRecordId: "__none__",
      heldPayload: { applied: null, claimEventId: 9 },
    });
    lax.shop = { amountPence: 100, refundedTotalPence: 100, orderTotalPence: 5000 };

    const result = await service.syncEvent(shopRefund(10));

    expect(result).toMatchObject({
      outcome: "retry",
      error: { code: "deal_refund_state_in_flight", waiting: true },
    });
    expect(refundFieldWrites(gateway)).toEqual([]);
  });

  it("takes over a claim left pending past its grace period", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, SHOP_DEAL, "deal-9");
    await linkRepo.upsertLink({
      entityType: CRM_ENTITY.dealRefundState,
      entityId: SHOP_DEAL,
      zohoModule: CRM_REFUND_STATE_PENDING_MODULE,
      zohoRecordId: "__none__",
      heldPayload: { applied: null, claimEventId: 9 },
      now: new Date(Date.now() - CRM_REFUND_STATE_PENDING_GRACE_MS - 1000),
    });
    lax.shop = { amountPence: 100, refundedTotalPence: 100, orderTotalPence: 5000 };

    const result = await service.syncEvent(shopRefund(10));

    expect(result.outcome).toBe("success");
    expect(refundFieldWrites(gateway)).toHaveLength(1);
  });

  it("lets the claim go when Zoho refuses the write, so a retry writes again", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, SHOP_DEAL, "deal-9");
    lax.shop = { amountPence: 100, refundedTotalPence: 100, orderTotalPence: 5000 };
    gateway.updateById.mockImplementationOnce(async () => ({
      module: "Deals",
      recordId: "deal-9",
      action: "update",
      status: "error",
      code: "INVALID_DATA",
    }));

    await expect(service.syncEvent(shopRefund(10))).resolves.toMatchObject({ outcome: "fatal" });
    const released = await linkRepo.findByEntity(CRM_ENTITY.dealRefundState, SHOP_DEAL);
    expect(released?.zohoModule).toBe(CRM_REFUND_STATE_MODULE);
    expect(released?.heldPayload).toEqual({ applied: null });

    const retried = await service.syncEvent(shopRefund(10));
    expect(retried.outcome).toBe("success");
  });
});

describe("refund fields on a Bid lot deal", () => {
  it("a partial Bid refund adds a note and sets the fields without moving the stage", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, LOT_DEAL, "deal-lot");
    lax.payment = { refundedTotalPence: 2500, paymentTotalPence: 10_000 };

    const result = await service.syncEvent(paymentRefunded(20, 2500));

    expect(result.outcome).toBe("success");
    expect(stageWrites(gateway)).toEqual([]);
    expect(refundFieldWrites(gateway)).toEqual([
      { recordId: "deal-lot", Refund_Status: "Partly refunded", Refunded_So_Far: 25 },
    ]);
    expect(gateway.createRecord).toHaveBeenCalledWith({
      module: "Notes",
      fields: {
        Note_Title: "Lot partly refunded (refund event 20)",
        Note_Content: "£25.00 of £100.00 refunded in total.",
        Parent_Id: { id: "deal-lot", module: { api_name: "Deals" } },
      },
    });
  });

  it("partials that add up to the payment end Fully refunded on the lot deal", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, LOT_DEAL, "deal-lot");

    lax.payment = { refundedTotalPence: 4000, paymentTotalPence: 10_000 };
    await service.syncEvent(paymentRefunded(20, 4000));
    lax.payment = { refundedTotalPence: 10_000, paymentTotalPence: 10_000 };
    await service.syncEvent(paymentRefunded(21, 10_000));

    expect(refundFieldWrites(gateway)).toEqual([
      { recordId: "deal-lot", Refund_Status: "Partly refunded", Refunded_So_Far: 40 },
      { recordId: "deal-lot", Refund_Status: "Fully refunded", Refunded_So_Far: 100 },
    ]);
    expect(stageWrites(gateway)).toHaveLength(1);
  });

  it("an older Bid refund event handled late writes nothing", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, LOT_DEAL, "deal-lot");

    lax.payment = { refundedTotalPence: 6000, paymentTotalPence: 10_000 };
    await service.syncEvent(paymentRefunded(21, 6000));
    lax.payment = { refundedTotalPence: 3000, paymentTotalPence: 10_000 };
    await service.syncEvent(paymentRefunded(20, 3000));

    expect(refundFieldWrites(gateway)).toEqual([
      { recordId: "deal-lot", Refund_Status: "Partly refunded", Refunded_So_Far: 60 },
    ]);
  });

  it("after a refund is taken back in LAX, the next refund event writes the lower total", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, LOT_DEAL, "deal-lot");

    lax.payment = { refundedTotalPence: 10_000, paymentTotalPence: 10_000 };
    await service.syncEvent(paymentRefunded(20, 10_000));
    // Stripe reported a 6000p refund failed: a negative refund_reversal row takes it back, and a
    // later 1000p refund is the next event the CRM sees.
    lax.payment = { refundedTotalPence: 5000, paymentTotalPence: 10_000 };
    await service.syncEvent(paymentRefunded(30, 5000));

    expect(refundFieldWrites(gateway)).toEqual([
      { recordId: "deal-lot", Refund_Status: "Fully refunded", Refunded_So_Far: 100 },
      { recordId: "deal-lot", Refund_Status: "Partly refunded", Refunded_So_Far: 50 },
    ]);
    // As before: the worker never moves a deal back out of the refunded stage.
    expect(stageWrites(gateway)).toHaveLength(1);
  });

  it("a reversal that takes the whole refund back sets None", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, LOT_DEAL, "deal-lot");

    lax.payment = { refundedTotalPence: 2000, paymentTotalPence: 10_000 };
    await service.syncEvent(paymentRefunded(20, 2000));
    lax.payment = { refundedTotalPence: 0, paymentTotalPence: 10_000 };
    await service.syncEvent(paymentRefunded(30, 0));

    expect(refundFieldWrites(gateway).at(-1)).toEqual({
      recordId: "deal-lot",
      Refund_Status: "None",
      Refunded_So_Far: 0,
    });
  });
});

describe("refund fields and existing deal handling", () => {
  it("leaves a held deal alone until its buyer has a Contact", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await linkRepo.upsertLink({
      entityType: CRM_ENTITY.deal,
      entityId: SHOP_DEAL,
      zohoModule: "__held__",
      zohoRecordId: "__none__",
      subjectId: "sub-1",
      heldPayload: {
        fields: { Deal_Name: "Order", Stage: "Shop Paid" },
        purchase: { product: "LAX Shop", paid: true },
      },
    });
    lax.shop = { amountPence: 5000, refundedTotalPence: 5000, orderTotalPence: 5000 };

    const result = await service.syncEvent(shopRefund(10));

    expect(result).toEqual({ outcome: "skipped", reason: "deal_held_until_contact" });
    expect(gateway.updateById).not.toHaveBeenCalled();
  });

  it("writes nothing to a deal whose buyer was erased, and erasure marks the refund state erased", async () => {
    const { gateway, linkRepo, service, lax } = setup();
    await seedDeal(linkRepo, SHOP_DEAL, "deal-9");
    lax.shop = { amountPence: 100, refundedTotalPence: 100, orderTotalPence: 5000 };
    await service.syncEvent(shopRefund(10));

    const lifecycle = new CrmSubjectLifecycleHandler({ gateway, linkRepo });
    await lifecycle.eraseSubject("sub-1");

    const state = await linkRepo.findByEntity(CRM_ENTITY.dealRefundState, SHOP_DEAL);
    expect(state?.erasedAt).toBeInstanceOf(Date);
    expect(state?.heldPayload).toBeNull();

    gateway.updateById.mockClear();
    lax.shop = { amountPence: 200, refundedTotalPence: 300, orderTotalPence: 5000 };
    const after = await service.syncEvent(shopRefund(11));
    expect(after.outcome).toBe("skipped");
    expect(gateway.updateById).not.toHaveBeenCalled();
  });
});
