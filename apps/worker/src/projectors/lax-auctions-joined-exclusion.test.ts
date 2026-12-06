import { DOMAIN_EVENT_REGISTRY, listDomainEventTypesForConsumer } from "@auction/types";
import { describe, expect, it } from "vitest";
import { mapDomainEventToCrmIntent } from "../integrations/crm/crm-event-mappers.js";
import {
  ZOHO_CRM_DEAL_EVENT_TYPES,
  ZOHO_CRM_PERSON_EVENT_TYPES,
  isZohoEventTypeEnabled,
} from "../integrations/zoho/zoho-crm-allowlist-rules.js";

const JOINED = "user.lax_auctions_joined";

const event = {
  id: 7,
  eventType: JOINED,
  aggregateId: "u1",
  schemaVersion: 1,
  payload: { schemaVersion: 1, subjectId: "u1", joinedAt: "2027-01-12T09:00:00.000Z" },
};

/**
 * Where a person came from is first-party only: it is never sent to Zoho CRM or Campaigns, and
 * never added to marketing attribution.
 */
describe("joined via LAX Auctions stays inside Bid", () => {
  it("has the record's projector as its only consumer", () => {
    expect(DOMAIN_EVENT_REGISTRY[JOINED]?.consumers).toEqual(["lax_auctions_use"]);
  });

  it("is not on the Zoho delivery list, which is built from the registry", () => {
    expect(listDomainEventTypesForConsumer("zoho")).not.toContain(JOINED);
    expect(listDomainEventTypesForConsumer("zoho_campaigns_opt_out_lift")).not.toContain(JOINED);
  });

  it("is on none of the CRM person or deal lists", () => {
    expect(ZOHO_CRM_PERSON_EVENT_TYPES as readonly string[]).not.toContain(JOINED);
    expect(ZOHO_CRM_DEAL_EVENT_TYPES as readonly string[]).not.toContain(JOINED);
  });

  it("is skipped by the CRM mapper, whatever attribution is on file", () => {
    const intent = mapDomainEventToCrmIntent(event, {
      leadStatusNew: "New (Unassigned)",
      auctionPipeline: "LAX Auction Pipeline",
      dealStageLotWon: "Closed Won",
      dealStagePaymentCaptured: "Closed Won",
      dealStagePaymentRefunded: "Closed Lost",
      dealStageShopPaid: "Closed Won",
    });
    expect(intent).toEqual({ kind: "skip", reason: "unmapped_event" });
  });

  it("does not turn on from the allowlist setting alone", () => {
    const setting = { ZOHO_CRM_ENABLED_EVENT_TYPES: ZOHO_CRM_PERSON_EVENT_TYPES.join(",") };
    expect(isZohoEventTypeEnabled(setting, JOINED)).toBe(false);
  });
});
