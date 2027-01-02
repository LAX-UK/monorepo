import { describe, expect, it } from "vitest";
import {
  ALL_LIVE_DOMAIN_EVENT_TYPES,
  DOMAIN_EVENT_REGISTRY,
  bidFirstForUserPayloadSchemaV1,
  bidOutbidPayloadSchemaV1,
  listDomainEventTypesForConsumer,
  parseDomainEventPayload,
} from "./index.js";

describe("DOMAIN_EVENT_REGISTRY", () => {
  it("has a unique key per live event type", () => {
    const keys = Object.keys(DOMAIN_EVENT_REGISTRY);
    expect(keys.length).toBe(new Set(keys).size);
    expect(keys.sort()).toEqual([...ALL_LIVE_DOMAIN_EVENT_TYPES].sort());
  });

  it("routes an unallocated dispute to the notification fan-out, as its sibling is", () => {
    expect(DOMAIN_EVENT_REGISTRY["dispute_case.needs_allocation"]?.consumers).toEqual([
      "notification_fanout",
    ]);
    expect(DOMAIN_EVENT_REGISTRY["payment.dispute_opened"]?.consumers).toEqual([
      "notification_fanout",
    ]);
  });

  it("keeps the joined-via-LAX-Auctions event away from the CRM sync and every other consumer", () => {
    expect(DOMAIN_EVENT_REGISTRY["user.lax_auctions_joined"]?.consumers).toEqual([
      "lax_auctions_use",
    ]);
    expect(listDomainEventTypesForConsumer("zoho")).not.toContain("user.lax_auctions_joined");
  });

  it("holds the joined event to ids and a time, with one event per account", () => {
    const entry = DOMAIN_EVENT_REGISTRY["user.lax_auctions_joined"];
    expect(entry?.idempotencyPolicy).toBe("aggregate_event_unique");
    expect(entry?.piiClassification).toBe("none");
    const payload = { schemaVersion: 1, subjectId: "u1", joinedAt: "2027-01-11T10:00:00.000Z" };
    expect(parseDomainEventPayload("user.lax_auctions_joined", 1, payload).ok).toBe(true);
    expect(parseDomainEventPayload("user.lax_auctions_joined", 1, { subjectId: "u1" }).ok).toBe(
      false,
    );
  });

  it("parses v1 fixtures for newly frozen bid events", () => {
    const firstBid = {
      bidId: "11111111-1111-4111-8111-111111111111",
      lotId: "22222222-2222-4222-8222-222222222222",
      userId: "user_1",
      amountCents: 50_000,
      placedAt: "2026-07-21T12:00:00.000Z",
    };
    expect(parseDomainEventPayload("bid.first_for_user", 1, firstBid)).toEqual({
      ok: true,
      data: bidFirstForUserPayloadSchemaV1.parse(firstBid),
    });

    const outbid = {
      previousBidId: "33333333-3333-4333-8333-333333333333",
      lotId: "22222222-2222-4222-8222-222222222222",
      userId: "user_1",
      newHighAmountCents: 55_000,
    };
    expect(parseDomainEventPayload("bid.outbid", 1, outbid)).toEqual({
      ok: true,
      data: bidOutbidPayloadSchemaV1.parse(outbid),
    });
  });

  it("audits a staff-placed bid refused at a limit by ids and money only", () => {
    const payload = {
      channel: "saleroom",
      limit_kind: "paddle",
      limit: "5000.00",
      amount: "6000.00",
      sale_id: "11111111-1111-4111-8111-111111111111",
      lot_id: "22222222-2222-4222-8222-222222222222",
      bidder_user_id: "user_1",
      request_key: "paddle:sale:142:lot:6000",
      paddle_number: 142,
    };
    expect(parseDomainEventPayload("bid.staff_bid_refused_at_limit", 1, payload).ok).toBe(true);
    const { request_key: _key, ...withoutKey } = payload;
    expect(parseDomainEventPayload("bid.staff_bid_refused_at_limit", 1, withoutKey).ok).toBe(false);
    const { limit: _limit, ...withoutLimit } = payload;
    expect(parseDomainEventPayload("bid.staff_bid_refused_at_limit", 1, withoutLimit).ok).toBe(
      false,
    );
    expect(
      parseDomainEventPayload("bid.staff_bid_refused_at_limit", 1, {
        ...payload,
        limit_kind: "registration",
      }).ok,
    ).toBe(true);
    expect(
      parseDomainEventPayload("bid.staff_bid_refused_at_limit", 1, {
        ...payload,
        bidder_name: "A bidder",
      }).ok,
    ).toBe(false);
    expect(DOMAIN_EVENT_REGISTRY["bid.staff_bid_refused_at_limit"]?.piiClassification).toBe("none");
  });

  it("records a staff bid refused at the bid ceiling as a limit with its ceiling", () => {
    const payload = {
      channel: "telephone",
      limit_kind: "ceiling",
      limit: "100000000.00",
      available: "99999900.00",
      amount: "150000000.00",
      sale_id: "sale-1",
      lot_id: "lot-1",
      bidder_user_id: "user-1",
      request_key: "telephone-clerk:lot:clerk:user:150000000",
    };
    expect(parseDomainEventPayload("bid.staff_bid_refused_at_limit", 1, payload).ok).toBe(true);
    const { limit: _limit, ...withoutLimit } = payload;
    expect(parseDomainEventPayload("bid.staff_bid_refused_at_limit", 1, withoutLimit).ok).toBe(
      false,
    );
  });

  it("records a confirmed large bid with what it was measured against and no personal data", () => {
    const payload = {
      channel: "saleroom",
      amount: "56000.00",
      reference: "5000.00",
      reference_kind: "estimate_high",
      lot_id: "lot-1",
      clerk_user_id: "clerk-1",
      bidder_user_id: "user-9",
    };
    expect(parseDomainEventPayload("bid.large_bid_confirmed", 1, payload).ok).toBe(true);
    expect(
      parseDomainEventPayload("bid.large_bid_confirmed", 1, { ...payload, bidder_name: "A" }).ok,
    ).toBe(false);
    expect(
      parseDomainEventPayload("bid.large_bid_confirmed", 1, { ...payload, channel: "post" }).ok,
    ).toBe(false);
    expect(DOMAIN_EVENT_REGISTRY["bid.large_bid_confirmed"]?.piiClassification).toBe("none");
  });

  it("records an absentee maximum bid at the ceiling, from the API or the worker", () => {
    const payload = {
      channel: "absentee",
      amount: "250000000.00",
      ceiling: "100000000.00",
      lot_id: "lot-1",
      bidder_user_id: "user-1",
    };
    expect(parseDomainEventPayload("bid.amount_capped_at_ceiling", 1, payload).ok).toBe(true);
    const { ceiling: _ceiling, ...withoutCeiling } = payload;
    expect(parseDomainEventPayload("bid.amount_capped_at_ceiling", 1, withoutCeiling).ok).toBe(
      false,
    );
    expect(DOMAIN_EVENT_REGISTRY["bid.amount_capped_at_ceiling"]?.producers).toEqual([
      "apps/api",
      "apps/worker",
    ]);
  });

  it("records an invoice held back above the ceiling, from the API or the worker", () => {
    const payload = { lot_id: "lot-1", hammer: "100000000.01", ceiling: "100000000.00" };
    expect(parseDomainEventPayload("bid.invoice_refused_above_ceiling", 1, payload).ok).toBe(true);
    const { hammer: _hammer, ...withoutHammer } = payload;
    expect(parseDomainEventPayload("bid.invoice_refused_above_ceiling", 1, withoutHammer).ok).toBe(
      false,
    );
    expect(
      parseDomainEventPayload("bid.invoice_refused_above_ceiling", 1, {
        ...payload,
        buyer_email: "x@example.com",
      }).ok,
    ).toBe(false);
    expect(DOMAIN_EVENT_REGISTRY["bid.invoice_refused_above_ceiling"]?.producers).toEqual([
      "apps/api",
      "apps/worker",
    ]);
  });

  it.each(["organisation", "authorisation_total"] as const)(
    "records only the room left on the lot for a shared %s limit, never its total",
    (kind) => {
      const payload = {
        channel: "telephone",
        limit_kind: kind,
        available: "2000.00",
        amount: "6000.00",
        sale_id: "11111111-1111-4111-8111-111111111111",
        lot_id: "22222222-2222-4222-8222-222222222222",
        bidder_user_id: "user_1",
        request_key: "telephone-booking:lot:booking:6000",
      };
      expect(parseDomainEventPayload("bid.staff_bid_refused_at_limit", 1, payload).ok).toBe(true);
      expect(
        parseDomainEventPayload("bid.staff_bid_refused_at_limit", 1, {
          ...payload,
          limit: "50000.00",
        }).ok,
      ).toBe(false);
      const { available: _available, ...withoutRoom } = payload;
      expect(parseDomainEventPayload("bid.staff_bid_refused_at_limit", 1, withoutRoom).ok).toBe(
        false,
      );
    },
  );

  it("records Zoho catalogue changes for the audit trail, with the before and after of each field", () => {
    const payload = {
      schemaVersion: 1,
      registerId: "11111111-1111-4111-8111-111111111111",
      zohoProductId: "5000000000001000001",
      stockCode: "LAX-ORI-PH-GAC-26-0001",
      fields: ["title", "year"],
      changes: { title: { from: "Old", to: "New" }, year: { from: null, to: 2021 } },
    };
    const entry = DOMAIN_EVENT_REGISTRY["artwork_register.catalogue_changed"];
    expect(entry.consumers).toEqual(["audit"]);
    expect(entry.piiClassification).toBe("operational");
    expect(parseDomainEventPayload("artwork_register.catalogue_changed", 1, payload).ok).toBe(true);
    expect(
      parseDomainEventPayload("artwork_register.catalogue_changed", 1, {
        ...payload,
        fields: ["stockCode"],
      }).ok,
    ).toBe(false);
    expect(
      parseDomainEventPayload("artwork_register.catalogue_changed", 1, { ...payload, fields: [] })
        .ok,
    ).toBe(false);
  });

  it("routes artwork register events to the Zoho artwork writeback, and moves to the listing", () => {
    const base = {
      schemaVersion: 1,
      registerId: "11111111-1111-4111-8111-111111111111",
      zohoProductId: "5000000000001000001",
      stockCode: "LAX-ORI-PH-GAC-26-0001",
    };
    for (const [type, payload] of [
      ["artwork_register.offer_changed", { ...base, fromState: "held", toState: "bid_sale" }],
      ["artwork_register.stock_code_assigned", base],
    ] as const) {
      expect(DOMAIN_EVENT_REGISTRY[type].consumers[0]).toBe("zoho_artwork_writeback");
      expect(DOMAIN_EVENT_REGISTRY[type].piiClassification).toBe("operational");
      expect(parseDomainEventPayload(type, 1, payload).ok).toBe(true);
    }
    expect(DOMAIN_EVENT_REGISTRY["artwork_register.offer_changed"].consumers).toEqual([
      "zoho_artwork_writeback",
      "zoho_artwork_listing",
    ]);
    expect(DOMAIN_EVENT_REGISTRY["artwork_register.stock_code_assigned"].consumers).toEqual([
      "zoho_artwork_writeback",
    ]);
    expect(
      parseDomainEventPayload("artwork_register.offer_changed", 1, {
        ...base,
        fromState: "held",
        toState: "nowhere",
      }).ok,
    ).toBe(false);
  });

  it("describes a location move by ids only, with no location recorded before allowed", () => {
    const payload = {
      schemaVersion: 1,
      registerId: "11111111-1111-4111-8111-111111111111",
      zohoProductId: "5000000000001000001",
      stockCode: "LAX-ORI-PH-GAC-26-0001",
      reason: "moved",
      fromLocationId: null,
      toLocationId: "22222222-2222-4222-8222-222222222222",
    };
    const entry = DOMAIN_EVENT_REGISTRY["artwork_register.location_changed"];
    expect(entry.piiClassification).toBe("operational");
    expect(entry.producers).toEqual(["packages/db"]);
    // The Zoho LAX_Location mirror is its only consumer, with its own cursor and ledger.
    expect(entry.consumers).toEqual(["zoho_artwork_location"]);
    expect(parseDomainEventPayload("artwork_register.location_changed", 1, payload).ok).toBe(true);
    expect(
      parseDomainEventPayload("artwork_register.location_changed", 1, {
        ...payload,
        fromLocationId: "33333333-3333-4333-8333-333333333333",
      }).ok,
    ).toBe(true);
    expect(
      parseDomainEventPayload("artwork_register.location_changed", 1, {
        ...payload,
        toLocationId: "Store room",
      }).ok,
    ).toBe(false);
    expect(
      parseDomainEventPayload("artwork_register.location_changed", 1, {
        ...payload,
        toLocationId: undefined,
      }).ok,
    ).toBe(false);
  });

  it("describes a change to the location an artwork is at, naming that location twice", () => {
    const at = "22222222-2222-4222-8222-222222222222";
    const payload = {
      schemaVersion: 1,
      registerId: "11111111-1111-4111-8111-111111111111",
      zohoProductId: "5000000000001000001",
      stockCode: "LAX-ORI-PH-GAC-26-0001",
      fromLocationId: at,
      toLocationId: at,
    };
    for (const reason of ["location_updated", "location_retired", "location_restored"]) {
      expect(
        parseDomainEventPayload("artwork_register.location_changed", 1, { ...payload, reason }).ok,
      ).toBe(true);
    }
    // A move must change location, and a list change must not.
    expect(
      parseDomainEventPayload("artwork_register.location_changed", 1, {
        ...payload,
        reason: "moved",
      }).ok,
    ).toBe(false);
    expect(
      parseDomainEventPayload("artwork_register.location_changed", 1, {
        ...payload,
        reason: "location_updated",
        fromLocationId: null,
      }).ok,
    ).toBe(false);
    expect(
      parseDomainEventPayload("artwork_register.location_changed", 1, {
        ...payload,
        reason: undefined,
      }).ok,
    ).toBe(false);
  });

  it("routes the print fulfilment events to the Zoho fulfilment consumer", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const other = "22222222-2222-4222-8222-222222222222";
    const fresh = [
      [
        "shop.print.pack_confirmed",
        { schemaVersion: 1, orderLineId: id, orderId: id, editionId: id },
      ],
      [
        "shop.print.swapped",
        { schemaVersion: 1, orderLineId: id, orderId: id, fromEditionId: id, toEditionId: other },
      ],
      [
        "shop.fulfilment.status_changed",
        { schemaVersion: 1, fulfilmentId: id, orderId: id, status: "in_transit" },
      ],
      [
        "shop.framing.status_changed",
        { schemaVersion: 1, taskId: id, orderLineId: id, orderId: id, status: "framed" },
      ],
    ] as const;
    for (const [type, payload] of fresh) {
      const entry = DOMAIN_EVENT_REGISTRY[type];
      expect(entry.consumers).toEqual(
        type === "shop.fulfilment.status_changed"
          ? ["zoho_fulfilment", "zoho"]
          : ["zoho_fulfilment"],
      );
      expect(entry.producers).toEqual(["shop-api"]);
      expect(entry.idempotencyPolicy).toBe("aggregate_event_unique");
      expect(entry.piiClassification).toBe("none");
      expect(parseDomainEventPayload(type, 1, payload).ok).toBe(true);
      expect(parseDomainEventPayload(type, 1, { ...payload, orderId: "not-a-uuid" }).ok).toBe(
        false,
      );
    }
    for (const type of [
      "shop.order.paid",
      "shop.editions.allocated",
      "shop.artwork.updated",
      "shop.edition.sold",
      "shop.edition.released",
      "shop.fulfilment.dispatched",
    ] as const) {
      expect(DOMAIN_EVENT_REGISTRY[type].consumers).toContain("zoho_fulfilment");
    }
  });

  it("accepts a shop.order.paid payload with or without a framing line count", () => {
    const base = {
      schemaVersion: 1,
      orderId: "33333333-3333-4333-8333-333333333333",
      identitySubjectId: "user_1",
      totalPence: 40500,
      paidAt: "2026-11-09T09:05:00.000Z",
      lineCount: 1,
    };
    expect(parseDomainEventPayload("shop.order.paid", 1, base).ok).toBe(true);
    const framed = parseDomainEventPayload("shop.order.paid", 1, { ...base, framingLineCount: 1 });
    expect(framed.ok).toBe(true);
    expect(
      parseDomainEventPayload("shop.order.paid", 1, { ...base, framingLineCount: -1 }).ok,
    ).toBe(false);
  });

  it("fails safely for unknown schema versions", () => {
    const result = parseDomainEventPayload("bid.outbid", 99, {
      previousBidId: "33333333-3333-4333-8333-333333333333",
      lotId: "22222222-2222-4222-8222-222222222222",
      userId: "user_1",
      newHighAmountCents: 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("Unsupported schema version 99");
    }
  });

  it("freezes sale.rescheduled as ids and instants, routed to the listing", () => {
    const payload = {
      saleId: "11111111-1111-4111-8111-111111111111",
      previousStartAt: "2026-11-10T10:00:00.000Z",
      newStartAt: "2026-11-12T10:00:00.000Z",
    };
    expect(parseDomainEventPayload("sale.rescheduled", 1, payload)).toEqual({
      ok: true,
      data: payload,
    });
    expect(
      parseDomainEventPayload("sale.rescheduled", 1, { ...payload, newStartAt: "tomorrow" }).ok,
    ).toBe(false);
    expect(DOMAIN_EVENT_REGISTRY["sale.rescheduled"].consumers).toContain("zoho_artwork_listing");
    expect(DOMAIN_EVENT_REGISTRY["sale.rescheduled"].piiClassification).toBe("none");
  });

  it("refreshes the Zoho listing when a lot is soft-deleted", () => {
    expect(DOMAIN_EVENT_REGISTRY["lot.soft_deleted"].consumers).toContain("zoho_artwork_listing");
  });
  it("routes Bid invoices, payments and refunds to the accounting consumer; invoice.raised is ids only", () => {
    const entry = DOMAIN_EVENT_REGISTRY["invoice.raised"];
    expect(entry.consumers).toEqual(["accounting"]);
    expect(entry.producers).toEqual(["packages/db"]);
    expect(entry.piiClassification).toBe("none");
    expect(DOMAIN_EVENT_REGISTRY["payment.captured"].consumers).toContain("accounting");
    expect(DOMAIN_EVENT_REGISTRY["payment.refunded"].consumers).toContain("accounting");
    // A refund taken back after its credit note was made is followed by the books too.
    expect(DOMAIN_EVENT_REGISTRY["payment.refund_reversed"].consumers).toEqual(["accounting"]);
    expect(DOMAIN_EVENT_REGISTRY["payment_group.refund_reversed"].consumers).toEqual([
      "accounting",
    ]);
    const payload = {
      invoiceId: "11111111-1111-4111-8111-111111111111",
      lotId: "22222222-2222-4222-8222-222222222222",
      buyerLegalEntityId: "33333333-3333-4333-8333-333333333333",
      totalPence: 154_320,
      raisedAt: "2026-11-12T10:00:00.000Z",
    };
    expect(parseDomainEventPayload("invoice.raised", 1, payload)).toEqual({
      ok: true,
      data: payload,
    });
    // Matches the invoice table's own check (total > 0): a 0p Bid invoice cannot be raised.
    expect(parseDomainEventPayload("invoice.raised", 1, { ...payload, totalPence: 0 }).ok).toBe(
      false,
    );
    expect(parseDomainEventPayload("invoice.raised", 1, { ...payload, totalPence: 1 }).ok).toBe(
      true,
    );
  });

  it("routes a settled Pay several payment to the accounting consumer; references only", () => {
    const entry = DOMAIN_EVENT_REGISTRY["payment_group.settled"];
    expect(entry.consumers).toEqual(["accounting"]);
    expect(entry.producers).toEqual(["apps/api"]);
    expect(entry.piiClassification).toBe("none");
    const payload = {
      paymentGroupId: "11111111-1111-4111-8111-111111111111",
      buyerLegalEntityId: "22222222-2222-4222-8222-222222222222",
      paymentIds: ["33333333-3333-4333-8333-333333333333"],
      deliveryQuoteIds: [],
      settledAt: "2026-11-14T10:00:00.000Z",
    };
    expect(parseDomainEventPayload("payment_group.settled", 1, payload)).toEqual({
      ok: true,
      data: payload,
    });
    // No amounts and no names: the books read them from the stored rows.
    expect(
      parseDomainEventPayload("payment_group.settled", 1, { ...payload, paymentIds: [] }).ok,
    ).toBe(false);
    expect(
      Object.keys(
        (
          parseDomainEventPayload("payment_group.settled", 1, { ...payload, total: "10.00" }) as {
            data: object;
          }
        ).data,
      ),
    ).not.toContain("total");
  });

  it("routes a Shop refund that went through to the accounting and CRM consumers; ids only", () => {
    const entry = DOMAIN_EVENT_REGISTRY["shop.refund.completed"];
    expect(entry.consumers).toEqual(["accounting", "zoho"]);
    expect(entry.producers).toEqual(["shop-api"]);
    const parsed = parseDomainEventPayload("shop.refund.completed", 1, {
      schemaVersion: 1,
      refundId: "11111111-1111-4111-8111-111111111111",
      orderId: "22222222-2222-4222-8222-222222222222",
      status: "succeeded",
      amountPence: 100,
    }) as { data: object };
    expect(Object.keys(parsed.data).sort()).toEqual([
      "orderId",
      "refundId",
      "schemaVersion",
      "status",
    ]);
  });

  it("routes a Shop refund reversed after it succeeded to the accounting consumer; ids only", () => {
    const entry = DOMAIN_EVENT_REGISTRY["shop.refund.reversed"];
    expect(entry.consumers).toEqual(["accounting"]);
    expect(entry.producers).toEqual(["shop-api"]);
    const parsed = parseDomainEventPayload("shop.refund.reversed", 1, {
      schemaVersion: 1,
      refundId: "11111111-1111-4111-8111-111111111111",
      orderId: "22222222-2222-4222-8222-222222222222",
      amountPence: 100,
    }) as { data: object };
    expect(Object.keys(parsed.data).sort()).toEqual(["orderId", "refundId", "schemaVersion"]);
  });

  it("routes Bid seller payouts and paid Shop artist payouts to the accounting consumer", () => {
    expect(DOMAIN_EVENT_REGISTRY["payout.settlement_created"].consumers).toEqual(["xero"]);
    expect(DOMAIN_EVENT_REGISTRY["payout.bill_due"].consumers).toEqual(["accounting"]);
    expect(DOMAIN_EVENT_REGISTRY["payout.paid"].consumers).toEqual(["xero", "accounting"]);
    expect(DOMAIN_EVENT_REGISTRY["shop.payout.paid"].consumers).toEqual(["accounting"]);
  });

  it("routes returned payout money to the accounting consumer; the retired event to none", () => {
    for (const type of [
      "payout.reversed",
      "payout.disbursement_reversed",
      "payout.recovery_recorded",
    ] as const) {
      expect(DOMAIN_EVENT_REGISTRY[type].consumers).toEqual(["accounting"]);
    }
    expect(DOMAIN_EVENT_REGISTRY["payout.transfer_reversed"].consumers).toEqual([]);
  });

  it("routes a paid Shop original sale to the accounting consumer; references only", () => {
    const entry = DOMAIN_EVENT_REGISTRY["shop.accounting.original_sale_paid"];
    expect(entry.consumers).toEqual(["accounting"]);
    expect(entry.producers).toEqual(["shop-api"]);
    expect(entry.piiClassification).toBe("none");
    const payload = {
      schemaVersion: 1,
      originalSaleId: "11111111-1111-4111-8111-111111111111",
      paidAt: "2026-11-14T10:00:00.000Z",
    };
    expect(parseDomainEventPayload("shop.accounting.original_sale_paid", 1, payload)).toEqual({
      ok: true,
      data: payload,
    });
    const parsed = parseDomainEventPayload("shop.accounting.original_sale_paid", 1, {
      ...payload,
      salePricePence: 100,
      email: "ada@example.test",
    }) as { data: object };
    expect(Object.keys(parsed.data).sort()).toEqual(["originalSaleId", "paidAt", "schemaVersion"]);
  });

  it("routes a paid Shop order to the accounting consumer; references only", () => {
    const entry = DOMAIN_EVENT_REGISTRY["shop.accounting.order_paid"];
    expect(entry.consumers).toEqual(["accounting"]);
    expect(entry.producers).toEqual(["shop-api"]);
    expect(entry.piiClassification).toBe("none");
    const payload = {
      schemaVersion: 1,
      orderId: "11111111-1111-4111-8111-111111111111",
      lineIds: ["22222222-2222-4222-8222-222222222222"],
      paidAt: "2026-11-14T10:00:00.000Z",
    };
    expect(parseDomainEventPayload("shop.accounting.order_paid", 1, payload)).toEqual({
      ok: true,
      data: payload,
    });
    expect(
      parseDomainEventPayload("shop.accounting.order_paid", 1, { ...payload, lineIds: [] }).ok,
    ).toBe(false);
    // No amounts, names or emails survive the contract: the books read them from the stored rows.
    const parsed = parseDomainEventPayload("shop.accounting.order_paid", 1, {
      ...payload,
      totalPence: 100,
      email: "ada@example.test",
    }) as { data: object };
    expect(Object.keys(parsed.data).sort()).toEqual([
      "lineIds",
      "orderId",
      "paidAt",
      "schemaVersion",
    ]);
  });
});
