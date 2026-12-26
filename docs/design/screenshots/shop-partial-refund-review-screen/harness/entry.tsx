import { ListLoading } from "@/components/loading/list-loading";
import { OrderDetailView, orderPermissions } from "@/components/orders/order-detail-view";
import { PayoutList } from "@/components/payouts/payout-list.client";
import { RefundReviewDialog } from "@/components/payouts/refund-review-dialog.client";
import { buildAdminNavGroups } from "@/server/domain/admin-nav.vm";
import { buildOverviewTiles } from "@/server/domain/overview.vm";
import { payoutsList } from "@/server/domain/sales-lists.vm";
import { adjustment, notStatedAdjustment, review } from "@/test/refund-review-fixtures";
import type {
  AdminOrderDetail,
  AdminPayoutList,
  AdminPayoutRefundReview,
} from "@auction/shop-contracts";
import { capabilitiesForRoles } from "@auction/shop-domain";
import {
  AttentionList,
  DashboardEyebrow,
  PageHeader,
  StaffToaster,
  StaffTooltipProvider,
} from "@auction/staff-ui";
import { createRoot } from "react-dom/client";

/*
 * LAX Admin › Payouts and its refund review, as the real components draw them, over made-up
 * payouts (invented people and works). Only the server actions are replaced, by answers the API
 * gives for each state (stubs/admin-operations-actions.ts). Everything else is the real list, panel,
 * dialog, order page and overview, in the staff theme.
 */

const MIRA = "9d000000-1111-4222-8333-444455556666";
const THEO = "0f8b2c4e-1111-4222-8333-444455556666";
const ADA = "9e000000-1111-4222-8333-444455556666";
const CAVENDISH = "1a000000-1111-4222-8333-444455556666";
const PAID_MIRA = "9c000000-1111-4222-8333-444455556666";

type Row = AdminPayoutList["items"][number];
const row = (over: Partial<Row>): Row => ({
  payoutId: THEO,
  ownerPartyId: "22222222-2222-4222-8222-222222222222",
  ownerDisplayName: "Theo Marsh",
  source: "order_line",
  grossPence: 10_000,
  deductionsPence: 1_500,
  refundedPence: 0,
  netPence: 8_500,
  status: "due",
  payoutDueAt: "2026-12-18T09:30:00.000Z",
  paidAt: null,
  paidReference: null,
  createdAt: "2026-12-02T09:30:00.000Z",
  refundsToReview: 0,
  holds: [],
  ...over,
});

const mira = row({
  payoutId: MIRA,
  ownerDisplayName: "Mira Hale",
  grossPence: 40_000,
  deductionsPence: 0,
  netPence: 40_000,
  refundsToReview: 1,
  holds: ["Refund review"],
});
const ada = row({
  payoutId: ADA,
  ownerDisplayName: "Ada Lee",
  status: "pending_refund_period",
  grossPence: 12_000,
  deductionsPence: 0,
  netPence: 12_000,
  payoutDueAt: "2026-12-30T09:30:00.000Z",
  holds: ["Waiting for delivery", "Refund failed"],
});
const cavendish = row({
  payoutId: CAVENDISH,
  ownerDisplayName: "Cavendish Gallery",
  status: "paid",
  grossPence: 40_000,
  deductionsPence: 0,
  netPence: 40_000,
  paidAt: "2026-12-11T10:00:00.000Z",
  paidReference: "FPS-1211-04",
  holds: ["Owed back"],
});
// Paid before the refund was made: the net stays as it was paid, the review is still to do.
const paidToReview = row({
  payoutId: PAID_MIRA,
  ownerDisplayName: "Mira Hale",
  status: "paid",
  grossPence: 40_000,
  deductionsPence: 0,
  netPence: 40_000,
  paidAt: "2026-12-11T10:00:00.000Z",
  paidReference: "FPS-1211-02",
  refundsToReview: 1,
  holds: ["Refund review"],
});
const theo = row({});

const counts = {
  due: 2,
  pending_refund_period: 1,
  paid: 1,
  cancelled: 0,
  refund_review: 1,
  owed_back: 1,
};
const empty: AdminPayoutList = {
  items: [],
  nextCursor: null,
  counts: { ...counts, refund_review: 0 },
};

const pages: Record<string, AdminPayoutList> = {
  all: { items: [mira, theo, ada, cavendish], nextCursor: null, counts },
  review: { items: [mira], nextCursor: null, counts },
  owed: { items: [cavendish], nextCursor: null, counts },
  paidReview: { items: [paidToReview], nextCursor: null, counts },
};

const toReview = review({ payoutId: MIRA });
const paidToReviewData = review({
  payoutId: PAID_MIRA,
  status: "paid",
  paidAt: "2026-12-11T10:00:00.000Z",
});
const failedRefund = review({
  payoutId: ADA,
  payeeName: "Ada Lee",
  status: "pending_refund_period",
  grossPence: 12_000,
  netPence: 12_000,
  artistRoomPence: 12_000,
  possessionRecorded: false,
  holds: ["Waiting for delivery", "Refund failed"],
  adjustments: [
    adjustment({
      adjustmentId: "a5000000-1111-4222-8333-444455556666",
      status: "refund_failed",
      sharePence: 3_000,
      refundPence: 3_000,
      reason: "not_as_described",
    }),
  ],
});
const owedBack = review({
  payoutId: CAVENDISH,
  payeeName: "Cavendish Gallery",
  status: "paid",
  paidAt: "2026-12-11T10:00:00.000Z",
  holds: ["Owed back"],
  adjustments: [
    adjustment({
      status: "reviewed",
      split: { artistPence: 6_000, deliveryPence: 0, goodwillPence: 0 },
      reviewedByName: "R. Patel",
      reviewedAt: "2026-12-15T09:00:00.000Z",
    }),
  ],
});
const pendingToo = review({
  payoutId: MIRA,
  adjustments: [
    adjustment(),
    adjustment({
      adjustmentId: "a3000000-1111-4222-8333-444455556666",
      status: "waiting_for_refund",
      refundPence: 2_000,
      sharePence: 2_000,
      purpose: "goodwill",
      reason: "goodwill",
      defaultSplit: { artistPence: 0, deliveryPence: 0, goodwillPence: 2_000 },
    }),
  ],
});
const notStated = review({ payoutId: MIRA, adjustments: [notStatedAdjustment] });
const dispute = review({ payoutId: MIRA, disputeOpen: true, holds: ["Refund review", "Dispute"] });
const reviewedAlready = review({
  payoutId: MIRA,
  refundedPence: 4_000,
  netPence: 36_000,
  holds: [],
  adjustments: [
    adjustment({
      status: "reviewed",
      split: { artistPence: 4_000, deliveryPence: 0, goodwillPence: 2_000 },
      reviewedByName: "R. Patel",
      reviewedAt: "2026-12-15T09:00:00.000Z",
      note: "Artist agreed to share the cost of the damaged frame",
    }),
  ],
});
const paidOwes = review({
  payoutId: CAVENDISH,
  payeeName: "Cavendish Gallery",
  status: "paid",
  paidAt: "2026-12-11T10:00:00.000Z",
  holds: [],
});
const afterConflict = review({
  payoutId: MIRA,
  payoutVersion: 4,
  adjustments: [
    adjustment({ version: 3 }),
    adjustment({
      adjustmentId: "a4000000-1111-4222-8333-444455556666",
      version: 1,
      refundId: "b4000000-1111-4222-8333-444455556666",
      refundPence: 1_200,
      sharePence: 1_200,
      purpose: "delivery",
      reason: null,
      defaultSplit: { artistPence: 0, deliveryPence: 1_200, goodwillPence: 0 },
    }),
  ],
});

type Review = AdminPayoutRefundReview | "pending" | "failed";
type Setup = {
  scenario: {
    load: Record<string, Review>;
    review: "ok" | "pending" | "conflict" | "forbidden" | "network" | "step_up";
    reloaded?: AdminPayoutRefundReview;
  };
};

const ORDER: AdminOrderDetail = {
  orderId: "7d6c5b4a-1111-4222-8333-444455556666",
  reference: "LAX-S-10432",
  status: "paid",
  fulfilment: "unfulfilled",
  totalPence: 40_000,
  buyerSubjectId: "buyer-1",
  buyerName: "Jo Sample",
  buyerEmail: "jo.sample@example.test",
  stripeCheckoutSessionId: null,
  stripePaymentIntentId: null,
  paidAt: "2026-12-11T15:00:00.000Z",
  createdAt: "2026-12-11T14:55:00.000Z",
  lines: [],
  fulfilmentRecord: null,
  refunds: [],
  activity: [],
  payoutsToReview: [{ payoutId: MIRA, payeeName: "Mira Hale" }],
} as unknown as AdminOrderDetail;

function overviewTiles() {
  const capabilities = [...capabilitiesForRoles(["finance"])];
  return buildOverviewTiles({
    navGroups: buildAdminNavGroups({
      capabilities,
      features: { payouts: true, thirdPartySales: true, originalSales: true, merchandise: true },
    }),
    kpis: { payoutsDueCount: 2, refundsToReviewCount: 3, failedRefundsCount: 1 },
    newEnquiryCount: null,
  });
}

type Scenario = Setup & {
  /** The address the screen is opened at (drives the view and the open panel). */
  url: string;
  render: () => React.ReactNode;
};

const list = (
  page: AdminPayoutList,
  query: Record<string, string>,
  extra: { loadFailed?: boolean; canMarkPaid?: boolean } = {},
) => (
  <PayoutList
    state={payoutsList.parse(query)}
    page={page}
    canMarkPaid={extra.canMarkPaid ?? true}
    loadFailed={extra.loadFailed ?? false}
  />
);

const loads = (extra: Record<string, Review> = {}): Setup["scenario"]["load"] => ({
  [MIRA]: toReview,
  [ADA]: failedRefund,
  [CAVENDISH]: owedBack,
  [PAID_MIRA]: paidToReviewData,
  ...extra,
});

/** The dialog, over the payouts list it is opened from. */
const dialog = (
  data: Review,
  canReview = true,
  behind: { page: AdminPayoutList; query: Record<string, string> } = {
    page: pages.review ?? empty,
    query: { view: "refund_review" },
  },
) => ({
  scenario: { load: loads({ [MIRA]: data, [CAVENDISH]: data }), review: "ok" as const },
  render: () => (
    <>
      {list(behind.page, behind.query)}
      <RefundReviewDialog
        payoutId={typeof data === "object" ? data.payoutId : MIRA}
        open
        onOpenChange={() => undefined}
        canReview={canReview}
      />
    </>
  ),
});

export const SCENARIOS: Record<string, Scenario> = {
  // The payouts list and its panels.
  "list-all": {
    url: "/payouts",
    scenario: { load: loads(), review: "ok" },
    render: () => list(pages.all ?? empty, {}),
  },
  "list-to-review": {
    url: "/payouts?view=refund_review",
    scenario: { load: loads(), review: "ok" },
    render: () => list(pages.review ?? empty, { view: "refund_review" }),
  },
  "list-empty": {
    url: "/payouts?view=refund_review",
    scenario: { load: loads(), review: "ok" },
    render: () => list(empty, { view: "refund_review" }),
  },
  "list-loading": {
    url: "/payouts",
    scenario: { load: loads(), review: "ok" },
    render: () => <ListLoading screen="payouts" />,
  },
  "list-error": {
    url: "/payouts?view=refund_review",
    scenario: { load: loads(), review: "ok" },
    render: () => list(empty, { view: "refund_review" }, { loadFailed: true }),
  },
  "list-owed-back": {
    url: "/payouts?view=owed_back",
    scenario: { load: loads(), review: "ok" },
    render: () => list(pages.owed ?? empty, { view: "owed_back" }),
  },
  "panel-to-review": {
    url: `/payouts?view=refund_review&payout=${MIRA}`,
    scenario: { load: loads(), review: "ok" },
    render: () => list(pages.review ?? empty, { view: "refund_review", payout: MIRA }),
  },
  "panel-failed-refund": {
    url: `/payouts?payout=${ADA}`,
    scenario: { load: loads(), review: "ok" },
    render: () => list(pages.all ?? empty, { payout: ADA }),
  },
  "panel-paid-to-review": {
    url: `/payouts?view=refund_review&payout=${PAID_MIRA}`,
    scenario: { load: loads(), review: "ok" },
    render: () => list(pages.paidReview ?? empty, { view: "refund_review", payout: PAID_MIRA }),
  },
  "panel-owed-back": {
    url: `/payouts?view=owed_back&payout=${CAVENDISH}`,
    scenario: { load: loads(), review: "ok" },
    render: () => list(pages.owed ?? empty, { view: "owed_back", payout: CAVENDISH }),
  },

  // The review dialog, one per state in the design.
  "dialog-loading": { url: "/payouts?view=refund_review", ...dialog("pending") },
  "dialog-load-failed": { url: "/payouts?view=refund_review", ...dialog("failed") },
  "dialog-ready": { url: "/payouts?view=refund_review", ...dialog(toReview) },
  "dialog-edited": { url: "/payouts?view=refund_review", ...dialog(toReview) },
  "dialog-invalid": { url: "/payouts?view=refund_review", ...dialog(toReview) },
  "dialog-not-stated": { url: "/payouts?view=refund_review", ...dialog(notStated) },
  "dialog-another-refund": { url: "/payouts?view=refund_review", ...dialog(pendingToo) },
  "dialog-dispute": { url: "/payouts?view=refund_review", ...dialog(dispute) },
  "dialog-sending": {
    url: "/payouts?view=refund_review",
    ...dialog(toReview),
    scenario: { load: loads(), review: "pending" },
  },
  "dialog-conflict": {
    url: "/payouts?view=refund_review",
    ...dialog(toReview),
    scenario: { load: loads(), review: "conflict", reloaded: afterConflict },
  },
  "dialog-permission": {
    url: "/payouts?view=refund_review",
    ...dialog(toReview),
    scenario: { load: loads(), review: "forbidden" },
  },
  "dialog-network-error": {
    url: "/payouts?view=refund_review",
    ...dialog(toReview),
    scenario: { load: loads(), review: "network" },
  },
  "dialog-step-up": {
    url: "/payouts?view=refund_review",
    ...dialog(toReview),
    scenario: { load: loads(), review: "step_up" },
  },
  "dialog-view-only": { url: "/payouts?view=refund_review", ...dialog(toReview, false) },
  "dialog-already-reviewed": { url: "/payouts?view=refund_review", ...dialog(reviewedAlready) },
  "dialog-paid-owed-back": {
    url: "/payouts?view=owed_back",
    // Behind it, the Owed back list the payout (Cavendish Gallery) is on.
    ...dialog(paidOwes, true, { page: pages.owed ?? empty, query: { view: "owed_back" } }),
  },

  // Where staff are led to it from.
  overview: {
    url: "/overview",
    scenario: { load: loads(), review: "ok" },
    render: () => (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow={<DashboardEyebrow date={new Date("2026-12-26T10:00:00Z")} />}
          title="Good morning"
          description="What needs attention across lax art and lax shop."
        />
        <AttentionList
          Link={(props) => <a {...props} />}
          items={overviewTiles().map((tile) => ({
            id: tile.key,
            label: tile.label,
            count: tile.value,
            href: tile.href,
            ...(tile.tone ? { tone: tile.tone } : {}),
          }))}
        />
      </div>
    ),
  },
  "order-notice": {
    url: "/orders/7d6c5b4a",
    scenario: { load: loads(), review: "ok" },
    render: () => (
      <OrderDetailView detail={ORDER} permissions={orderPermissions(["payout.mark_paid"])} />
    ),
  },
  "order-notice-no-review": {
    url: "/orders/7d6c5b4a",
    scenario: { load: loads(), review: "ok" },
    render: () => <OrderDetailView detail={ORDER} permissions={orderPermissions(["order.read"])} />,
  },
};

declare global {
  interface Window {
    mountScenario: (name: string) => void;
    scenarioNames: string[];
  }
}

window.scenarioNames = Object.keys(SCENARIOS);

window.mountScenario = (name) => {
  const scenario = SCENARIOS[name];
  if (!scenario) throw new Error(`No scenario ${name}`);
  window.__scenario = scenario.scenario;
  window.__loads = 0;
  window.history.replaceState(null, "", scenario.url);
  const root = document.getElementById("root");
  if (!root) throw new Error("no root");
  createRoot(root).render(
    <StaffTooltipProvider>
      <div className="mx-auto w-full max-w-[1440px] p-4 md:p-6">{scenario.render()}</div>
      <StaffToaster />
    </StaffTooltipProvider>,
  );
};
