import type { StaffAttentionItem } from "@/lib/admin/staff-attention.types";
import type { AdminNavCounts } from "@/lib/data/http/admin-nav-counts.types";
import {
  AML_REVIEW_ACCESS,
  type CapabilityRequirement,
  FINANCE_ACCESS,
  PRIVATE_SALE_DEALS_MANAGE_ACCESS,
  type StaffRoles,
  type UserRole,
  adminRoutes,
  userHasAccessTo,
} from "@auction/types";
import type { AdminNavBadgeKey } from "@auction/validators";

type StaffHeaderAttentionSpec = {
  id: string;
  countKey: AdminNavBadgeKey;
  requirement: CapabilityRequirement;
  buildItem: (
    count: number,
    counts: AdminNavCounts,
  ) => Pick<StaffAttentionItem, "label" | "href" | "hint">;
};

/**
 * Compact header-bell items derived from the same nav-count keys as dashboard
 * ATTENTION_ROW_SPECS. Excludes submissions (header shortcut removed by design).
 */
export const STAFF_HEADER_ATTENTION_SPECS: readonly StaffHeaderAttentionSpec[] = [
  {
    id: "nav-manual-review",
    countKey: "manualReviewCount",
    requirement: FINANCE_ACCESS,
    buildItem: () => ({
      label: "Payments — manual review",
      href: adminRoutes.payments.manualReview(),
      hint: "AML, Source of Funds, or policy holds blocking settlement",
    }),
  },
  {
    id: "nav-disputes",
    countKey: "disputesOpen",
    requirement: FINANCE_ACCESS,
    buildItem: (count) => ({
      label: `${count} open dispute${count === 1 ? "" : "s"}`,
      href: "/admin/disputes?status=open",
      hint: "Stripe chargebacks requiring response or evidence",
    }),
  },
  {
    id: "nav-payouts-failed",
    countKey: "payoutsFailed",
    requirement: FINANCE_ACCESS,
    buildItem: (count) => ({
      label: `${count} failed payout${count === 1 ? "" : "s"}`,
      href: "/admin/payouts?status=failed",
      hint: "Seller transfers that need investigation or retry",
    }),
  },
  {
    id: "nav-aml-screenings",
    countKey: "amlScreeningsPending",
    requirement: AML_REVIEW_ACCESS,
    buildItem: (count) => ({
      label: `${count} AML screening${count === 1 ? "" : "s"} pending`,
      href: adminRoutes.aml.list(),
      hint: "Watchlist match — triage and MLRO decide",
    }),
  },
  {
    id: "nav-sof-cases",
    countKey: "sourceOfFundsPending",
    requirement: AML_REVIEW_ACCESS,
    buildItem: (count) => ({
      label: `${count} Source of Funds case${count === 1 ? "" : "s"}`,
      href: adminRoutes.sourceOfFunds.list(),
      hint: "Settlement gated until MLRO approval",
    }),
  },
  {
    // For the people who can act on it: the deal's owner, and those who run every deal.
    id: "nav-private-sales-attention",
    countKey: "privateSalesAttention",
    requirement: PRIVATE_SALE_DEALS_MANAGE_ACCESS,
    buildItem: (count, counts) => ({
      label: `${count} settled private sale${count === 1 ? "" : "s"} not marked sold`,
      href: adminRoutes.privateSales.needsAttention(),
      hint:
        counts.privateSalesUrgent > 0
          ? "The register shows an artwork somewhere else: it may have been sold twice"
          : "The artwork's record needs marking sold",
    }),
  },
];

export function buildStaffHeaderAttentionItems(
  navCounts: AdminNavCounts,
  role: UserRole = "staff",
  staffRoles: StaffRoles | undefined = undefined,
): StaffAttentionItem[] {
  const items: StaffAttentionItem[] = [];

  for (const spec of STAFF_HEADER_ATTENTION_SPECS) {
    const count = navCounts[spec.countKey];
    if (count <= 0) continue;
    if (!userHasAccessTo(role, staffRoles, spec.requirement)) continue;

    const { label, href, hint } = spec.buildItem(count, navCounts);
    items.push({
      id: spec.id,
      label,
      href,
      count,
      ...(hint ? { hint } : {}),
    });
  }

  return items;
}
