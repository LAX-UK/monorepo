import {
  COMPLIANCE_RECORD_BLOCKED,
  COMPLIANCE_RELEASE_BLOCKED,
  NOTHING_TO_REFUND,
  OVER_ONLINE_LIMIT_RELEASE_BLOCKED,
} from "@/lib/admin/finance/manual-review-copy";
import type { AdminWorkItem } from "@/lib/data/http/admin-work-items.schema";
import { describe, expect, it } from "vitest";
import {
  heldPaymentActionState,
  heldPaymentRecordTransfer,
  parseWorkArea,
  parseWorkAssignment,
  sharedWorkAction,
  workActionConfirm,
  workAreaViews,
  workAreasFor,
  workInboxHref,
  workInboxSummary,
  workItemEntityId,
  workItemSubject,
  workOwner,
  workPriority,
} from "./work-inbox.vm";

const item = (overrides: Partial<AdminWorkItem> = {}): AdminWorkItem => ({
  id: "submission:sub-1",
  kind: "submission_review",
  domain: "catalogue",
  title: "Blue interior",
  subtitle: null,
  href: "/admin/submissions/sub-1",
  saleId: null,
  createdAt: "2026-10-20T10:00:00.000Z",
  sourceUpdatedAt: "2026-10-20T10:00:00.000Z",
  dueAt: null,
  severity: "medium",
  assignedToUserId: null,
  actions: ["start_review", "reject"],
  ...overrides,
});

describe("work inbox view model", () => {
  it("marks only urgent and high work", () => {
    expect(workPriority("critical")).toEqual({ label: "Urgent", tone: "danger" });
    expect(workPriority("high")).toEqual({ label: "High", tone: "warning" });
    expect(workPriority("medium")).toBeNull();
  });

  it("names the owner for assignable work only", () => {
    expect(workOwner(item({ assignedToUserId: "me" }), "me")).toBe("You");
    expect(workOwner(item({ assignedToUserId: "them" }), "me")).toBe("Someone else");
    expect(workOwner(item(), "me")).toBe("No one yet");
    expect(workOwner(item({ kind: "payment_manual_review" }), "me")).toBeNull();
  });

  it("covers the areas of the profile's queues in a fixed order", () => {
    expect(workAreasFor(["Operations", "Finance"])).toEqual(["finance", "saleroom", "fulfilment"]);
  });

  it("reads only known areas and assignments from the URL", () => {
    expect(parseWorkArea("finance")).toBe("finance");
    expect(parseWorkArea("nope")).toBe("all");
    expect(parseWorkAssignment("mine")).toBe("mine");
    expect(parseWorkAssignment("everyone")).toBe("all");
  });

  it("keeps the period and drops defaults in the Works URL", () => {
    const base = { area: "all" as const, assignment: "all" as const, period: "7" };
    expect(workInboxHref(base)).toBe("/admin/works?period=7");
    expect(workInboxHref(base, { area: "finance", item: "x:1" })).toBe(
      "/admin/works?area=finance&period=7&item=x%3A1",
    );
  });

  it("is the plain Works address when nothing is chosen", () => {
    expect(workInboxHref({ area: "all", assignment: "all" })).toBe("/admin/works");
  });

  it("builds a tab per area with its count after All", () => {
    const views = workAreaViews({
      areas: ["finance", "clients"],
      counts: { finance: 2 },
      total: 5,
      href: (area) => `/admin/works?area=${area}`,
    });
    expect(views.map((view) => [view.label, view.count])).toEqual([
      ["All", 5],
      ["Finance", 2],
      ["Clients", 0],
    ]);
  });

  it("offers a bulk action only when every item has it, and never a refund", () => {
    expect(sharedWorkAction([item(), item({ actions: ["reject"] })])).toBe("reject");
    expect(sharedWorkAction([item({ actions: ["refund"] }), item({ actions: ["refund"] })])).toBe(
      null,
    );
    expect(sharedWorkAction([])).toBeNull();
  });

  it("asks first before actions that cannot be taken back", () => {
    expect(workActionConfirm(item(), "reinstate_payment")?.title).toBe(
      "Reinstate the payment for Blue interior?",
    );
    // Decisions that tell a customer ask for a written reason in their own dialog instead.
    expect(workActionConfirm(item(), "reject")).toBeNull();
    expect(workActionConfirm(item(), "reject_registration")).toBeNull();

    expect(workItemSubject(item({ title: "Condition report — Lot 12: Blue interior" }))).toBe(
      "Lot 12: Blue interior",
    );
    expect(workItemSubject(item())).toBe("Blue interior");
  });

  it("finds the record behind an item and sums the list", () => {
    expect(workItemEntityId(item())).toBe("sub-1");
    expect(workInboxSummary([item(), item({ severity: "critical" })])).toBe("2 items · 1 urgent");
    expect(workInboxSummary([item()])).toBe("1 item");
    expect(workInboxSummary([])).toBe("Nothing waiting");
  });
});

describe("workItemGuidance", () => {
  it("says what to do about an overdue payment and each re-offer step", async () => {
    const { workItemGuidance } = await import("./work-inbox.vm");
    expect(workItemGuidance({ kind: "payment_overdue", actions: [] })).toBe(
      "Remind the buyer, or record a buyer default from the lot.",
    );
    expect(workItemGuidance({ kind: "reoffer_ready", actions: [] })).toBe(
      "Send the offer to the next bidder from the lot.",
    );
    expect(workItemGuidance({ kind: "reoffer_decision", actions: [] })).toContain("next bidder");
    expect(workItemGuidance({ kind: "seller_payout_held", actions: [] })).toContain("next payout");
    expect(workItemGuidance({ kind: "reoffer_no_reply", actions: [] })).toContain("seller");
    expect(workItemGuidance({ kind: "reoffer_accepted", actions: [] })).toContain("invoiced");
  });

  it("prefers the item's own actions, and points to the record when nothing else applies", async () => {
    const { workItemGuidance } = await import("./work-inbox.vm");
    expect(
      workItemGuidance({ kind: "payment_manual_review", actions: ["capture", "refund"] }),
    ).toBe("Release for checkout, Refund payment");
    expect(workItemGuidance({ kind: "deletion_hold", actions: [] })).toBe(
      "Open the record to deal with it",
    );
  });
});

const held = (over: Partial<NonNullable<AdminWorkItem["heldPayment"]>> = {}) =>
  item({
    kind: "payment_manual_review",
    href: "/admin/payments/manual-review",
    heldPayment: {
      lotTitle: "Blue interior",
      winner: "buyer@example.com",
      amount: "12000.00",
      refundableAmount: "12000.00",
      moneyHeld: true,
      manualReviewReason: "high_value",
      overOnlineLimit: false,
      ...over,
    },
  });

describe("held payments in the inbox", () => {
  it("offers release and refund as the payments page words them", () => {
    expect(heldPaymentActionState(held(), "capture")).toEqual({ label: "Release for checkout" });
    expect(heldPaymentActionState(held(), "refund")).toEqual({ label: "Refund £12,000.00" });
    expect(heldPaymentActionState(item(), "capture")).toBeNull();
  });

  it("disables release with the page's reason above the online limit and for a compliance hold", () => {
    expect(heldPaymentActionState(held({ overOnlineLimit: true }), "capture")).toEqual({
      label: "Release for checkout",
      disabledReason: OVER_ONLINE_LIMIT_RELEASE_BLOCKED,
    });
    expect(
      heldPaymentActionState(held({ manualReviewReason: "aml_hold" }), "capture")?.disabledReason,
    ).toBe(COMPLIANCE_RELEASE_BLOCKED);
  });

  it("disables refund with the page's reason when nothing can be refunded", () => {
    expect(
      heldPaymentActionState(held({ moneyHeld: false, refundableAmount: "0.00" }), "refund")
        ?.disabledReason,
    ).toBe(NOTHING_TO_REFUND);
  });

  it("points a transfer above the online limit at the payments page, blocked for compliance", () => {
    expect(heldPaymentRecordTransfer(held())).toBeNull();
    expect(heldPaymentRecordTransfer(held({ overOnlineLimit: true }))).toEqual({
      href: "/admin/payments/manual-review",
    });
    expect(
      heldPaymentRecordTransfer(held({ overOnlineLimit: true, manualReviewReason: "aml_hold" }))
        ?.disabledReason,
    ).toBe(COMPLIANCE_RECORD_BLOCKED);
  });

  it("never offers release or refund in bulk", () => {
    expect(
      sharedWorkAction([
        { ...held(), actions: ["capture", "refund"] },
        { ...held(), actions: ["capture", "refund"] },
      ]),
    ).toBeNull();
  });
});
