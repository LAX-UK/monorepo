import { describe, expect, it } from "vitest";
import {
  NOTIFICATION_ALWAYS_DELIVERED_TYPES,
  NOTIFICATION_IGNORES_QUIET_HOURS_TYPES,
  notificationIgnoresQuietHours,
  notificationIsMutable,
  notificationSilencedByMute,
} from "./notification-mutes.js";

describe("notifications a mute never silences", () => {
  /** The full table, written out so a change to it is a visible test change. */
  it("lists the required notices", () => {
    expect([...NOTIFICATION_ALWAYS_DELIVERED_TYPES]).toEqual([
      "payment_due",
      "payment_reminder",
      "buyer_default_notice",
      "lot_won",
      "payout_problem",
      "delivery_quote_ready",
      "delivery_quote_declined",
      "consignment_agreement_reminder",
      "submission_changes_requested",
      "kyc_resubmission_required",
      "source_of_funds_documents_requested",
      "source_of_funds_approved",
      "source_of_funds_rejected",
      "organisation_member_left",
      "payout_bank_changed",
      "staff_role_expired",
      "staff_role_expired_admin",
      "staff_role_changed",
      "staff_role_changed_admin",
      "sale_registration_decided",
      "bidding_limit_changed",
      "access_requested",
      "access_request_decided",
    ]);
  });

  it.each([...NOTIFICATION_ALWAYS_DELIVERED_TYPES])("always delivers %s", (type) => {
    expect(notificationIsMutable(type)).toBe(false);
    expect(notificationSilencedByMute({ type, legalEntityId: "org-1" }, ["org-1"])).toBe(false);
  });

  it.each([
    "outbid",
    "lot_ending_soon",
    "watchlist_starting",
    "watchlist_ending_soon",
    "lot_lost",
    "consignment_update",
    "lot_ended_seller",
    // Collection visits, like the lot's own "ready for collection": the visit is the buyer's own
    // plan, and each notice has its email.
    "lot_ready_for_collection",
    "collection_booked",
    "collection_changed",
    "collection_cancelled",
    "collection_reminder",
  ])("lets a mute silence the informational %s", (type) => {
    expect(notificationIsMutable(type)).toBe(true);
    expect(notificationSilencedByMute({ type, legalEntityId: "org-1" }, new Set(["org-1"]))).toBe(
      true,
    );
  });
});

describe("notificationSilencedByMute", () => {
  it("only silences notices about a muted account", () => {
    expect(notificationSilencedByMute({ type: "outbid", legalEntityId: "org-2" }, ["org-1"])).toBe(
      false,
    );
  });

  it("never silences a personal notice", () => {
    expect(notificationSilencedByMute({ type: "outbid", legalEntityId: null }, ["org-1"])).toBe(
      false,
    );
  });
});

describe("notices whose push goes out during quiet hours", () => {
  it("are the alerts that protect a bid or a payment, and the payout bank change", () => {
    expect([...NOTIFICATION_IGNORES_QUIET_HOURS_TYPES].sort()).toEqual(
      [
        "buyer_default_notice",
        "lot_won",
        "outbid",
        "payment_due",
        "payment_reminder",
        "payout_bank_changed",
      ].sort(),
    );
    for (const type of NOTIFICATION_IGNORES_QUIET_HOURS_TYPES) {
      expect(notificationIgnoresQuietHours(type)).toBe(true);
    }
  });

  it("do not include informational notices", () => {
    expect(notificationIgnoresQuietHours("lot_ending_soon")).toBe(false);
    expect(notificationIgnoresQuietHours("watchlist_reminder")).toBe(false);
    expect(notificationIgnoresQuietHours("consignment_message")).toBe(false);
  });
});
