import { afterEach, describe, expect, it, vi } from "vitest";
import { loadWorkerEnv } from "../../../env.js";
import { mapDomainEventToCrmIntent } from "../../crm/crm-event-mappers.js";
import { computeZohoListing } from "../artwork/listing/compute-zoho-listing.js";
import { factsFor, links, lotIn } from "../artwork/listing/listing-facts.fixture.js";
import { planListingUpdate } from "../artwork/listing/plan-listing-update.js";

/** The LAX-owned fields a Bid item adds in Zoho (PR 5): LAX_Consignor and LAX_Estimate. */

const NOW = new Date("2026-11-05T09:00:00Z");
const object = (over: Parameters<typeof factsFor>[2] = {}) => {
  const facts = factsFor("held", null, over);
  return {
    ...facts,
    entry: { ...facts.entry, kind: "object" as const, stockCode: "LAX-OBJ-WAT-GEN-26-0001" },
  };
};
const estimate = { low: "2000.00", high: "3000.00", currency: "GBP" };

describe("LAX_Consignor and LAX_Estimate", () => {
  it("are written only for Bid items, and only while Bid items are live", () => {
    const facts = object({ consignor: { kind: "client", partyId: "p-1", name: "A. Client" } });
    expect(computeZohoListing(facts, NOW, links).bidItem).toBeUndefined();
    expect(
      computeZohoListing(factsFor("held"), NOW, links, { bidItems: true }).bidItem,
    ).toBeUndefined();
    expect(computeZohoListing(facts, NOW, links, { bidItems: true }).bidItem).toEqual({
      consignor: "A. Client (LAX client p-1)",
      estimate: null,
    });
  });

  it("shows the published lot's estimate in its sale, and nothing once the lot has ended", () => {
    const published = object({ lot: lotIn("scheduled", "scheduled", { estimate }) });
    expect(computeZohoListing(published, NOW, links, { bidItems: true }).bidItem?.estimate).toBe(
      "£2,000 – £3,000 (sale 12 Nov)",
    );
    // Review finding 17: a draft lot in a sale is not published yet, so no estimate is sent.
    const draft = object({ lot: lotIn("draft", "scheduled", { estimate }) });
    expect(computeZohoListing(draft, NOW, links, { bidItems: true }).bidItem?.estimate).toBeNull();
    const ended = object({ lot: lotIn("ended", "ended", { estimate }) });
    expect(computeZohoListing(ended, NOW, links, { bidItems: true }).bidItem?.estimate).toBeNull();
    const noSale = object({ lot: lotIn("draft", null, { estimate }) });
    expect(computeZohoListing(noSale, NOW, links, { bidItems: true }).bidItem?.estimate).toBeNull();
  });

  it("are sent with the listing only when one differs", () => {
    const wanted = {
      value: "Not offered",
      detail: null,
      link: null,
      bidItem: { consignor: "X", estimate: null },
    };
    const shown = { value: "Not offered", detail: null, link: null, updatedAt: null };
    expect(
      planListingUpdate({
        wanted,
        current: { ...shown, consignor: "X", estimate: null },
        observedAt: NOW,
      }),
    ).toEqual({
      kind: "unchanged",
    });
    const plan = planListingUpdate({
      wanted,
      current: { ...shown, consignor: null },
      observedAt: NOW,
    });
    expect(plan.kind === "update" && plan.fields).toMatchObject({
      LAX_Consignor: "X",
      LAX_Estimate: null,
    });
    // An original never sends them.
    const original = planListingUpdate({
      wanted: { value: "Sold in LAX Bid", detail: null, link: null },
      current: shown,
      observedAt: NOW,
    });
    expect(original.kind === "update" && Object.keys(original.fields)).not.toContain(
      "LAX_Consignor",
    );
  });
});

describe("ZOHO_BID_ITEMS_MODE", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });
  const base = () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/test");
    vi.stubEnv("APP_ENV", "development");
    vi.stubEnv("ZOHO_CRM_EXPECTED_ORG_TYPE", "sandbox");
  };

  it("is off unless set", () => {
    base();
    expect(loadWorkerEnv().ZOHO_BID_ITEMS_MODE).toBe("off");
  });

  /** The reasons the environment was refused, as the loader reports them. */
  function refusals(): string {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => loadWorkerEnv()).toThrow("Invalid worker environment variables");
    return JSON.stringify(error.mock.calls);
  }

  it("refuses live unless the catalogue sync and the listing are live", () => {
    base();
    vi.stubEnv("ZOHO_BID_ITEMS_MODE", "live");
    const reasons = refusals();
    expect(reasons).toContain("ZOHO_PRINT_CATALOGUE_MODE must be live");
    expect(reasons).toContain("ZOHO_ARTWORK_LISTING_MODE must be live");
  });

  it("refuses a dry run while the catalogue sync is off", () => {
    base();
    vi.stubEnv("ZOHO_BID_ITEMS_MODE", "dry_run");
    expect(refusals()).toContain("ZOHO_PRINT_CATALOGUE_MODE must not be off");
  });
});

describe("the Auction Consignment deal", () => {
  const ctx = {
    leadStatusNew: "New (Unassigned)",
    auctionPipeline: "LAX Auction Pipeline",
    dealStageLotWon: "Closed Won",
    dealStagePaymentCaptured: "Closed Won",
    dealStagePaymentRefunded: "Closed Lost",
    dealStageShopPaid: "Closed Won",
  };
  const event = {
    id: 9,
    eventType: "artwork_register.consignor_changed",
    aggregateId: "00000000-0000-4000-8000-000000000009",
    schemaVersion: 1,
    payload: { schemaVersion: 1, registerId: "00000000-0000-4000-8000-000000000009" },
  };
  const facts = {
    clientName: "Jane Smith",
    stockCode: "LAX-OBJ-WAT-GEN-26-0001",
    artworkKind: "object" as const,
    additionalWorks: 0,
    reference: null,
    subjectId: "subject-1",
    at: new Date("2026-11-24T10:00:00Z"),
    consignor: "client" as const,
  };

  it("is named after the convention, on the consignor's contact, once its stage is set", () => {
    expect(
      mapDomainEventToCrmIntent(
        event,
        { ...ctx, dealStageAuctionConsignment: "Consigned" },
        { dealNaming: facts },
      ),
    ).toEqual({
      kind: "deal_upsert",
      dealEntityId: "consignment:00000000-0000-4000-8000-000000000009",
      dealKey: "consignment:00000000-0000-4000-8000-000000000009",
      subjectId: "subject-1",
      eligibility: "bid",
      stageOnUpdate: true,
      fields: {
        Deal_Name: "Smith — WAT — LAX-OBJ-WAT-GEN-26-0001 — Auction Consignment — 2026-11",
        Stage: "Consigned",
        Pipeline: "LAX Auction Pipeline",
        LAX_Deal_Key: "consignment:00000000-0000-4000-8000-000000000009",
      },
    });
  });

  it("sends nothing by default, or for an original", () => {
    expect(mapDomainEventToCrmIntent(event, ctx, { dealNaming: facts })).toEqual({
      kind: "skip",
      reason: "deal_pipeline_or_stage_not_configured",
    });
    const set = { ...ctx, dealStageAuctionConsignment: "Consigned" };
    expect(
      mapDomainEventToCrmIntent(event, set, { dealNaming: { ...facts, artworkKind: "original" } }),
    ).toMatchObject({ kind: "skip", reason: "not_a_bid_item_consignment" });
  });

  it("ends the deal when the item becomes LAX's stock or its client has no account (review 12)", () => {
    const set = {
      ...ctx,
      dealStageAuctionConsignment: "Consigned",
      dealStageAuctionConsignmentEnded: "Closed Lost",
    };
    const ended = {
      kind: "deal_stage",
      dealEntityId: "consignment:00000000-0000-4000-8000-000000000009",
      stage: "Closed Lost",
    };
    const lax = { ...facts, clientName: null, subjectId: null, consignor: "lax" as const };
    expect(mapDomainEventToCrmIntent(event, set, { dealNaming: lax })).toEqual(ended);
    expect(
      mapDomainEventToCrmIntent(event, set, { dealNaming: { ...facts, subjectId: null } }),
    ).toEqual(ended);
    // Without its ended stage nothing is sent (start-up refuses that allowlist anyway).
    expect(
      mapDomainEventToCrmIntent(
        event,
        { ...ctx, dealStageAuctionConsignment: "Consigned" },
        { dealNaming: lax },
      ),
    ).toMatchObject({ kind: "skip", reason: "deal_pipeline_or_stage_not_configured" });
  });
});
