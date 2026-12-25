import {
  groupByDateBand,
  notificationTypePresenter,
} from "@/components/dashboard/notifications/notification-presenters";
import type { UserNotification } from "@auction/types";
import { describe, expect, it } from "vitest";

describe("notificationTypePresenter", () => {
  it("labels a sale announcement as a new sale", () => {
    const p = notificationTypePresenter("sale_announced");
    expect(p.label).toBe("New sale");
    expect(p.tone).toBe("info");
  });

  it("labels followed-artist and saved-search notices as new lots", () => {
    for (const type of ["artist_lots_listed", "search_lots_listed"]) {
      expect(notificationTypePresenter(type)).toMatchObject({ label: "New lots", tone: "info" });
    }
  });

  it("maps condition_report_ready", () => {
    const p = notificationTypePresenter("condition_report_ready");
    expect(p.label).toBe("Condition report");
    expect(p.tone).toBe("success");
  });

  it("labels both staff role notices as a staff role", () => {
    for (const type of ["staff_role_expired", "staff_role_expired_admin"]) {
      const p = notificationTypePresenter(type);
      expect(p.label).toBe("Staff role");
      expect(p.tone).toBe("neutral");
    }
  });

  it("labels both role change notices as a staff role", () => {
    for (const type of ["staff_role_changed", "staff_role_changed_admin"]) {
      expect(notificationTypePresenter(type)).toMatchObject({ label: "Staff role", tone: "info" });
    }
  });

  it("labels the collection visit notices, with a cancellation as a warning", () => {
    for (const type of ["collection_booked", "collection_changed"]) {
      expect(notificationTypePresenter(type)).toMatchObject({ label: "Collection", tone: "info" });
    }
    expect(notificationTypePresenter("collection_reminder")).toMatchObject({
      label: "Collection tomorrow",
      tone: "info",
    });
    expect(notificationTypePresenter("collection_cancelled")).toMatchObject({
      label: "Collection cancelled",
      tone: "warn",
    });
  });

  it("labels the three delivery notices with their own icon and tone", () => {
    expect(notificationTypePresenter("lot_ready_for_collection")).toMatchObject({
      label: "Ready to collect",
      tone: "info",
    });
    expect(notificationTypePresenter("lot_shipped")).toMatchObject({
      label: "Shipped",
      tone: "info",
    });
    expect(notificationTypePresenter("lot_delivered")).toMatchObject({
      label: "Delivered",
      tone: "success",
    });
    expect(notificationTypePresenter("lot_shipped").Icon).not.toBe(
      notificationTypePresenter("unknown_type").Icon,
    );
  });

  it("labels a lowered maximum so the bidder can tell it from a refused bid", () => {
    expect(notificationTypePresenter("bid_amount_capped")).toMatchObject({
      label: "Maximum lowered",
      tone: "warn",
    });
  });

  it("maps condition_report_declined", () => {
    const p = notificationTypePresenter("condition_report_declined");
    expect(p.label).toBe("Condition report");
    expect(p.tone).toBe("warn");
  });
});

describe("groupByDateBand", () => {
  const now = new Date(2026, 4, 28, 15, 0);
  const item = (id: string, at: Date, read: boolean): UserNotification => ({
    id,
    userId: "u1",
    type: "outbid",
    title: id,
    message: "",
    lotId: null,
    submissionId: null,
    read,
    createdAt: at,
  });

  it("groups by day and puts unread first within each day, newest first otherwise", () => {
    const groups = groupByDateBand(
      [
        item("today-read", new Date(2026, 4, 28, 14), true),
        item("today-unread", new Date(2026, 4, 28, 12), false),
        item("today-unread-older", new Date(2026, 4, 28, 9), false),
        item("earlier", new Date(2026, 3, 1), false),
      ],
      now,
    );
    expect(groups.map((g) => [g.band, g.items.map((i) => i.id)])).toEqual([
      ["Today", ["today-unread", "today-unread-older", "today-read"]],
      ["Earlier", ["earlier"]],
    ]);
  });
});

describe("status wording", () => {
  it("takes the needs-changes label from the status catalog, with the consignment badge", async () => {
    const { submissionStatusLabel } = await import("@/lib/presenters/status/catalog");
    const { CONSIGNMENT_STATUS } = await import("@/lib/seller/consignment-status");
    const label = submissionStatusLabel.changes_requested;
    expect(label).toBe("Needs changes");
    expect(notificationTypePresenter("submission_changes_requested").label).toBe(label);
    expect(CONSIGNMENT_STATUS.needs_changes.label).toBe(label);
  });
});

describe("registration notices", () => {
  it("labels a decision on a request to bid and a limit change", () => {
    expect(notificationTypePresenter("sale_registration_decided").label).toBe("Registration");
    expect(notificationTypePresenter("bidding_limit_changed").label).toBe("Bidding limit");
  });
});
