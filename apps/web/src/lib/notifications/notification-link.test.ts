import { describe, expect, it } from "vitest";
import { notificationHref } from "./notification-link";

describe("notificationHref", () => {
  it("opens a message on its thread: the account's Messages tab, or Bid admin for staff", () => {
    const base = {
      id: "n9",
      userId: "u1",
      type: "consignment_message",
      title: "Reply from Clara Mendes",
      message: "Body",
      lotId: null,
      submissionId: "sub-9",
      read: false,
      createdAt: new Date(),
    };
    expect(notificationHref({ ...base, legalEntityId: "acct" })).toBe(
      "/selling/consignments/sub-9?tab=messages",
    );
    expect(notificationHref({ ...base, legalEntityId: null })).toBe("/admin/submissions/sub-9");
  });

  it("opens the next step for an identity outcome: register for a sale, or try again", () => {
    const base = {
      id: "n10",
      userId: "u1",
      title: "Identity",
      message: "Body",
      lotId: null,
      submissionId: null,
      legalEntityId: null,
      read: false,
      createdAt: new Date(),
    };
    expect(notificationHref({ ...base, type: "kyc_approved" })).toBe("/sales");
    expect(notificationHref({ ...base, type: "kyc_declined" })).toBe("/verify-identity");
    expect(notificationHref({ ...base, type: "sale_cancelled" })).toBeNull();
    expect(notificationHref({ ...base, type: "sale_registration_decided", saleId: "s1" })).toBe(
      "/sales/s1",
    );
    expect(notificationHref({ ...base, type: "bidding_limit_changed", saleId: "s1" })).toBe(
      "/sales/s1",
    );
    // An organisation's limit has no sale to open.
    expect(notificationHref({ ...base, type: "bidding_limit_changed" })).toBeNull();
  });

  it("opens the bidder's offer, not the lot, from a notice about it", () => {
    const base = {
      id: "n11",
      userId: "u1",
      title: "Your offer for Lot 2 ends tomorrow",
      message: "Body",
      lotId: "lot-2",
      submissionId: null,
      legalEntityId: "acct",
      read: false,
      createdAt: new Date(),
    };
    for (const type of ["reoffer_offer", "reoffer_offer_reminder", "reoffer_offer_closed"]) {
      expect(notificationHref({ ...base, type })).toBe("/bids/offers/lot/lot-2");
    }
    expect(notificationHref({ ...base, type: "lot_won" })).toContain("/lot/");
  });

  it("prefers submission detail over lot page", () => {
    expect(
      notificationHref({
        id: "n1",
        userId: "u1",
        type: "submission_approved",
        title: "Accepted",
        message: "Body",
        lotId: "lot-1",
        submissionId: "sub-1",
        read: false,
        createdAt: new Date(),
      }),
    ).toBe("/selling/consignments/sub-1");
  });

  it("routes staff submission notifications to admin detail", () => {
    expect(
      notificationHref({
        id: "n3",
        userId: "staff-1",
        type: "submission_received_for_review",
        title: "New submission",
        message: "Body",
        lotId: null,
        submissionId: "sub-staff",
        read: false,
        createdAt: new Date(),
      }),
    ).toBe("/admin/submissions/sub-staff");
  });

  it("sends an administrator's ended-role notice to staff access", () => {
    const base = {
      id: "n4",
      userId: "admin-1",
      title: "A staff role has ended",
      message: "Body",
      lotId: null,
      submissionId: null,
      read: false,
      createdAt: new Date(),
    };
    expect(notificationHref({ ...base, type: "staff_role_expired_admin" })).toBe(
      "/admin/staff/access",
    );
    expect(notificationHref({ ...base, type: "staff_role_expired" })).toBeNull();
    expect(notificationHref({ ...base, type: "staff_role_changed_admin" })).toBe(
      "/admin/staff/access",
    );
    expect(notificationHref({ ...base, type: "staff_role_changed" })).toBeNull();
  });

  it("falls back to lot path when only lotId is set", () => {
    const href = notificationHref({
      id: "n2",
      userId: "u1",
      type: "lot_won",
      title: "Hammer",
      message: "Body",
      lotId: "00000000-0000-4000-8000-000000000099",
      submissionId: null,
      read: true,
      createdAt: new Date(),
    });
    expect(href).toContain("/lot/");
    expect(href).toContain("00000000-0000-4000-8000-000000000099");
  });
});

describe("notificationHref for delivery notices", () => {
  it.each([
    "lot_ready_for_collection",
    "lot_shipped",
    "lot_delivered",
    "collection_booked",
    "collection_changed",
    "collection_cancelled",
    "collection_reminder",
  ])("opens purchases for %s", (type) => {
    expect(
      notificationHref({
        id: "n9",
        userId: "u1",
        type,
        title: "Your lot",
        message: "Body",
        lotId: "lot-1",
        submissionId: null,
        read: false,
        createdAt: new Date(),
      }),
    ).toBe("/purchases");
  });

  it("opens an artist or search notice on its page, and ignores an address that leaves the site", () => {
    const base = {
      id: "n11",
      userId: "u1",
      title: "3 new lots by Iris Calder",
      message: "Including Chrome Horizon",
      lotId: null,
      submissionId: null,
      read: false,
      createdAt: new Date(),
    };
    expect(
      notificationHref({
        ...base,
        type: "artist_lots_listed",
        linkPath: "/artist/iris-calder/a1",
      }),
    ).toBe("/artist/iris-calder/a1");
    expect(
      notificationHref({ ...base, type: "search_lots_listed", linkPath: "//evil.example/x" }),
    ).toBeNull();
    expect(notificationHref({ ...base, type: "search_lots_listed", linkPath: null })).toBeNull();
  });

  it("opens a sale announcement on the sale", () => {
    expect(
      notificationHref({
        id: "n10",
        userId: "u1",
        type: "sale_announced",
        title: "New sale: Modern British and Irish Art",
        message: "Opens Wed 18 Nov · 214 lots",
        lotId: null,
        submissionId: null,
        saleId: "sale-1",
        read: false,
        createdAt: new Date(),
      }),
    ).toBe("/sales/sale-1");
  });

  it("opens the bidder's lot from a lowered-maximum notice", () => {
    const href = notificationHref({
      id: "n10",
      userId: "u1",
      type: "bid_amount_capped",
      title: "Your maximum on lot 12 was lowered",
      message: "Body",
      lotId: "6f1c2f86-6b52-4d58-a8f4-9d2f6a1f1c11",
      submissionId: null,
      read: false,
      createdAt: new Date(),
    });
    expect(href).toContain("6f1c2f86-6b52-4d58-a8f4-9d2f6a1f1c11");
  });
});
