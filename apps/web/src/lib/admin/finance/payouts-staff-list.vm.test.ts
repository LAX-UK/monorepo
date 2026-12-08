import { poundsToPenceOrNull } from "@/lib/admin/seller-proceeds/pounds";
import type { AdminPayoutListSummary } from "@/lib/data/http/admin-payouts.shared";
import type { AdminPayoutRow } from "@/lib/data/http/admin.server";
import { pinClock } from "@/test/pin-clock";
import { describe, expect, it } from "vitest";
import {
  activePayoutsView,
  formatPayoutAmount,
  parseSignedPounds,
  payoutCanRetryTransfer,
  payoutNeedsAttention,
  payoutPanelHref,
  payoutPeriod,
  payoutsAttention,
  payoutsFilterChips,
  payoutsListHref,
  payoutsMetrics,
  payoutsRangeSummary,
  payoutsSortHref,
  payoutsSortState,
  payoutsViews,
  sortPayoutsStaffRows,
  toPayoutsStaffRows,
} from "./payouts-staff-list.vm";

const summary: AdminPayoutListSummary = {
  total: 40,
  scheduled: 10,
  inTransit: 5,
  paid: 20,
  failed: 3,
  reversed: 1,
  clawbackPending: 1,
  transferBlocked: 2,
  needsAttention: 2,
  totalNet: "1234.5",
  readiness: {
    inFlightCount: 15,
    missingTransferRefCount: 2,
    withFailureReasonCount: 1,
    withStatementErrorCount: 0,
    clawbackCount: 1,
    failedCount: 3,
    reversedCount: 1,
    blockerPayoutCount: 4,
  },
};

const row: AdminPayoutRow = {
  id: "payout_1",
  legalEntityId: "11111111-2222-3333-4444-555555555555",
  periodStart: "2026-10-01T00:00:00.000Z",
  periodEnd: "2026-10-31T00:00:00.000Z",
  grossAmount: "5000",
  platformFee: "500.5",
  stripeFee: "0",
  netAmount: "4499.5",
  currency: "GBP",
  status: "scheduled",
  stripeTransferId: null,
  xeroBillId: null,
  failureReason: null,
  processedAt: null,
  statementUrl: null,
  statementGenerationError: null,
  createdAt: "2026-11-01T00:00:00.000Z",
};

pinClock();

describe("payouts staff list view model", () => {
  it("gives each payout the reference people quote", () => {
    const [scheduled] = toPayoutsStaffRows([
      { ...row, id: "3fa9c1d2-7b44-4e0a-9d51-aa11bb22cc33" },
    ]);
    expect(scheduled?.reference).toBe("PO-2026-3FA9C1D2");
  });

  it("shows a paid date only for a payout that was paid", () => {
    const at = "2026-10-05T09:00:00.000Z";
    const paidAt = (status: AdminPayoutRow["status"]) =>
      toPayoutsStaffRows([{ ...row, status, processedAt: at }])[0]?.paidAt;
    expect(paidAt("paid")).toBe(at);
    expect(paidAt("clawback_pending")).toBe(at);
    for (const status of ["scheduled", "in_transit", "failed", "reversed"] as const) {
      expect(paidAt(status)).toBeNull();
    }
  });

  it("takes the seller's name from the list read", () => {
    const [named] = toPayoutsStaffRows([{ ...row, legalEntityName: "Halcyon Gallery Ltd" }]);
    expect(named?.seller).toBe("Halcyon Gallery Ltd");
  });

  it("formats amounts in full pounds, with a true minus", () => {
    expect(formatPayoutAmount("4499.5")).toBe("£4,499.50");
    expect(formatPayoutAmount("-25")).toBe("−£25.00");
    expect(formatPayoutAmount("not money")).toBe("not money");
  });

  it.each(["1,2,0,0", "12.345", "--5", "", "-"])("reads %j as no amount", (text) => {
    expect(poundsToPenceOrNull(text)).toBeNull();
  });

  it("reads signed pounds, with thousands commas, as pence", () => {
    expect(poundsToPenceOrNull("1,200.50")).toBe(120050);
    expect(poundsToPenceOrNull("-25")).toBe(-2500);
    expect(poundsToPenceOrNull("£5")).toBe(500);
  });

  it("turns rows into plain data with the seller's name and the steps open to the payout", () => {
    const names = new Map([[row.legalEntityId, "Gallery One"]]);
    const [scheduled, paid, failed, blocked, inTransit] = toPayoutsStaffRows(
      [
        row,
        { ...row, id: "p2", status: "paid" },
        { ...row, id: "p3", status: "failed" },
        { ...row, id: "p4", status: "transfer_blocked" },
        { ...row, id: "p5", status: "in_transit" },
      ],
      names,
    );
    expect(scheduled).toMatchObject({
      seller: "Gallery One",
      period: "Thu 1 Oct – Sat 31 Oct",
      net: "£4,499.50",
      netPence: 449_950,
      canMarkPaid: true,
      canAdjust: true,
      canReverse: false,
      canRetryTransfer: false,
      canResolveBlocked: false,
    });
    expect(paid).toMatchObject({ canMarkPaid: false, canAdjust: false, canReverse: true });
    // Its transfer has started: a line now would not change the money sent.
    expect(inTransit).toMatchObject({ canMarkPaid: true, canAdjust: false, canReverse: true });
    expect(failed).toMatchObject({
      canMarkPaid: false,
      canAdjust: false,
      canReverse: false,
      canRetryTransfer: true,
      canResolveBlocked: false,
    });
    expect(blocked).toMatchObject({
      canMarkPaid: false,
      canAdjust: false,
      canReverse: false,
      canRetryTransfer: false,
      canResolveBlocked: true,
    });
    expect(toPayoutsStaffRows([row], new Map())[0]?.seller).toBe("Seller 11111111");
    // A scheduled payout whose last transfer attempt may have reached Stripe takes no adjustment.
    const [unknown] = toPayoutsStaffRows([
      { ...row, failureReason: "stripe_transfer_outcome_unknown: unknown - socket hang up" },
    ]);
    expect(unknown).toMatchObject({ canAdjust: false, canMarkPaid: true });
  });

  it("builds list links that drop one-off params and restart paging", () => {
    const search = { status: "paid", offset: "50", success: "Done", payout: "p1" };
    expect(payoutsListHref(search, { status: "failed" })).toBe("/admin/payouts?status=failed");
    expect(payoutsListHref(search, { offset: 100 })).toBe("/admin/payouts?status=paid&offset=100");
    expect(payoutPanelHref(search, "p2")).toBe("/admin/payouts?status=paid&offset=50&payout=p2");
    expect(payoutPanelHref(search, null)).toBe("/admin/payouts?status=paid&offset=50");
  });

  it("offers the desk's views and knows which one is active", () => {
    expect(payoutsViews({}).map((view) => view.label)).toEqual([
      "All",
      "Scheduled",
      "Paid",
      "Needs attention",
      "Held sales",
      "Paid under the old rule",
    ]);
    expect(payoutsViews({ status: "paid" })[0]?.href).toBe("/admin/payouts");
    expect(payoutsViews({})[4]?.href).toBe("/admin/payouts?view=held");
    expect(payoutsViews({ view: "held" })[2]?.href).toBe("/admin/payouts?status=paid");
    // A status the attention strip links to still filters the list.
    expect(activePayoutsView({ status: "failed" })).toBe("failed");
    expect(activePayoutsView({ view: "old_rule" })).toBe("old_rule");
    expect(activePayoutsView({ status: "nonsense" })).toBe("all");
  });

  it("shows the hammer of a payout paid on the agreement, and none for an old-rule payout", () => {
    const raw = {
      id: "p1",
      legalEntityId: "e1",
      periodStart: "2026-11-01T00:00:00.000Z",
      periodEnd: "2026-11-13T00:00:00.000Z",
      grossAmount: "82759.66",
      platformFee: "10531.16",
      stripeFee: "0.00",
      netAmount: "72228.50",
      currency: "GBP",
      status: "paid",
      stripeTransferId: null,
      xeroBillId: null,
      failureReason: null,
      processedAt: "2026-11-13T09:00:00.000Z",
      statementUrl: null,
      statementGenerationError: null,
      createdAt: "2026-11-12T04:49:00.000Z",
      hammerAmount: "82759.66",
    } as const;
    const base = toPayoutsStaffRows([raw]);
    expect(base[0]).toMatchObject({ hammer: "£82,759.66", net: "£72,228.50", oldRule: false });
    const old = toPayoutsStaffRows([{ ...raw, hammerAmount: null }]);
    expect(old[0]).toMatchObject({ hammer: "", oldRule: true });
  });

  it("lists the waiting work, each linking to where it is handled", () => {
    const items = payoutsAttention({}, summary, 2);
    expect(items.map((item) => [item.count, item.label, item.href])).toEqual([
      [3, "payouts failed", "/admin/payouts?status=failed"],
      [2, "payouts need attention", "/admin/payouts?view=needs_attention"],
      [2, "payouts blocked, need review", "/admin/payouts?status=transfer_blocked"],
      [1, "payout needs funds recovered", "/admin/payouts?status=clawback_pending"],
      [4, "payouts have settlement blockers", "/admin/payouts/settlement"],
      [2, "disputes are open", "/admin/disputes"],
    ]);
  });

  it("words a single blocked payout in the singular, as a danger row", () => {
    const items = payoutsAttention({}, { ...summary, transferBlocked: 1 }, 0);
    expect(items.find((item) => item.id === "transfer-blocked")).toMatchObject({
      count: 1,
      label: "payout blocked, needs review",
      tone: "danger",
    });
  });

  it("summarises the matching payouts in four numbers", () => {
    expect(payoutsMetrics(summary).map((metric) => [metric.label, metric.value])).toEqual([
      ["Scheduled", "10"],
      ["In transit", "5"],
      ["Net payable", "£1,234.50"],
      ["Failed or clawback", "4"],
    ]);
  });

  it("shows the seller filter as a chip that removes only itself", () => {
    const search = { status: "paid", legalEntityId: "seller_1" };
    expect(payoutsFilterChips(search, "Gallery One")).toEqual([
      {
        id: "legalEntityId",
        label: "Seller: Gallery One",
        clearHref: "/admin/payouts?status=paid",
      },
    ]);
    expect(payoutsFilterChips({ status: "paid" }, null)).toEqual([]);
  });

  it("reads a signed amount in pounds", () => {
    expect(parseSignedPounds("-25")).toEqual({ ok: true, pence: -2500, amount: "-25.00" });
    expect(parseSignedPounds("−25.5")).toEqual({ ok: true, pence: -2550, amount: "-25.50" });
    expect(parseSignedPounds("£1,040.05")).toEqual({ ok: true, pence: 104_005, amount: "1040.05" });
    expect(parseSignedPounds("0")).toEqual({ ok: false });
    expect(parseSignedPounds("1.234")).toEqual({ ok: false });
    expect(parseSignedPounds("abc")).toEqual({ ok: false });
  });

  it("states the range with the total", () => {
    expect(payoutsRangeSummary(0, 50, 312)).toBe("1–50 of 312 payouts");
    expect(payoutsRangeSummary(0, 1, 1)).toBe("1–1 of 1 payout");
  });
});

describe("payoutPeriod", () => {
  it("shows both ends of a bounded period", () => {
    expect(payoutPeriod("2026-10-01T00:00:00.000Z", "2026-10-31T00:00:00.000Z")).toBe(
      "Thu 1 Oct – Sat 31 Oct",
    );
  });

  it("reads an epoch start as everything up to the end date", () => {
    expect(payoutPeriod("1970-01-01T00:00:00.000Z", "2026-06-22T00:00:00.000Z")).toBe(
      "Up to Mon 22 Jun",
    );
  });

  it("keeps the sort in the URL and sorts the page by it, unpaid last", () => {
    expect(payoutsSortState(undefined)).toEqual({ columnId: "period", direction: "desc" });
    expect(payoutsSortState("-paid")).toEqual({ columnId: "paid", direction: "desc" });
    expect(payoutsSortState("seller")).toEqual({ columnId: "period", direction: "desc" });
    expect(
      payoutsSortHref(
        { status: "paid", offset: "50", payout: "p1" },
        { columnId: "net", direction: "asc" },
      ),
    ).toBe("/admin/payouts?status=paid&sort=net");
    expect(payoutsSortHref({ sort: "net" }, { columnId: "period", direction: "desc" })).toBe(
      "/admin/payouts",
    );
    const [a, b, c] = toPayoutsStaffRows([
      { ...row, id: "a", processedAt: "2026-11-02T00:00:00.000Z", status: "paid" },
      { ...row, id: "b" },
      { ...row, id: "c", processedAt: "2026-11-05T00:00:00.000Z", status: "paid" },
    ]);
    const rows = [a, b, c].filter((item) => item !== undefined);
    const ids = (direction: "asc" | "desc") =>
      sortPayoutsStaffRows(rows, { columnId: "paid", direction }).map((item) => item.id);
    expect(ids("desc")).toEqual(["c", "a", "b"]);
    expect(ids("asc")).toEqual(["a", "c", "b"]);
  });
});

describe("payout retry and needs-attention rules", () => {
  const sending = {
    status: "sending" as const,
    sendNeedsAttentionAt: null as string | null,
    sendStalled: false,
    sendWaitingOnStripe: false,
  };

  it("retries a failed payout", () => {
    expect(payoutCanRetryTransfer({ status: "failed" })).toBe(true);
  });

  it("retries a sending payout only when it has stalled with nothing waiting on Stripe", () => {
    expect(payoutCanRetryTransfer(sending)).toBe(false);
    expect(payoutCanRetryTransfer({ ...sending, sendStalled: true })).toBe(true);
    expect(
      payoutCanRetryTransfer({ ...sending, sendStalled: true, sendWaitingOnStripe: true }),
    ).toBe(false);
    expect(payoutCanRetryTransfer({ ...sending, sendWaitingOnStripe: true })).toBe(false);
  });

  it("never retries a payout in any other state, whatever the send facts say", () => {
    for (const status of [
      "scheduled",
      "in_transit",
      "paid",
      "reversed",
      "clawback_pending",
      "transfer_blocked",
    ] as const) {
      expect(
        payoutCanRetryTransfer({ status, sendStalled: true, sendWaitingOnStripe: false }),
      ).toBe(false);
      expect(payoutNeedsAttention({ status, sendNeedsAttentionAt: "2026-12-08T10:00:00Z" })).toBe(
        false,
      );
    }
  });

  it("flags only a sending payout the reconcile marked", () => {
    expect(payoutNeedsAttention({ status: "sending", sendNeedsAttentionAt: null })).toBe(false);
    expect(
      payoutNeedsAttention({ status: "sending", sendNeedsAttentionAt: "2026-12-08T10:00:00Z" }),
    ).toBe(true);
  });

  it("maps a flagged payout with an unknown transfer to Needs attention, dated, with no Retry", () => {
    const [flagged] = toPayoutsStaffRows([
      {
        ...row,
        status: "sending",
        sendNeedsAttentionAt: "2026-12-08T10:00:00.000Z",
        sendWaitingOnStripe: true,
        sendStalled: true,
        sendUnsentMinor: 0,
      },
    ]);
    expect(flagged).toMatchObject({
      needsAttention: true,
      needsAttentionSince: "Tue 8 Dec, 10:00 GMT",
      waitingOnStripe: true,
      stalled: true,
      canRetryTransfer: false,
      canMarkPaid: false,
    });
  });

  it("maps a stalled send to a Retry for the amount no transfer covers", () => {
    const [stalled] = toPayoutsStaffRows([
      { ...row, status: "sending", sendStalled: true, sendUnsentMinor: 94_300 },
    ]);
    expect(stalled).toMatchObject({
      needsAttention: false,
      needsAttentionSince: null,
      canRetryTransfer: true,
      retryAmount: "£943.00",
    });
  });

  it("offers the Needs attention view, and links the attention strip to it", () => {
    expect(payoutsViews({}).find((view) => view.id === "needs_attention")).toMatchObject({
      label: "Needs attention",
      href: "/admin/payouts?view=needs_attention",
    });
    expect(activePayoutsView({ view: "needs_attention" })).toBe("needs_attention");
  });
});
