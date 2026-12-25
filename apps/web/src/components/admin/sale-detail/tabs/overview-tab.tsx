"use client";

import { AuditTimeline } from "@/components/admin/audit/audit-timeline";
import { SaleBiddingPanel } from "@/components/admin/bid-ceiling/sale-bidding-panel";
import { SaleAtgCard } from "@/components/admin/sale-detail/sale-atg-card";
import { useSaleDetailReadiness } from "@/components/admin/sale-detail/sale-detail-readiness-context";
import { SalePremiumSection } from "@/components/admin/sale-detail/sale-premium-section";
import type { AdminKpiPeriodDays } from "@/lib/admin/admin-kpi-period";
import type { CatalogReadinessResult } from "@/lib/admin/catalog-readiness";
import type { ConnectRequiredByLotId } from "@/lib/admin/connect-readiness";
import { toIssueItems } from "@/lib/admin/detail-board/to-issue-items";
import type { DetailStatRow } from "@/lib/admin/detail-board/types";
import { useSaleAttentionDismiss } from "@/lib/admin/detail-board/use-sale-attention-dismiss";
import type { SaleAtgCardModel } from "@/lib/admin/sales/sale-atg-card.vm";
import { buildSalePremiumOverview } from "@/lib/admin/sales/sale-premium-overview";
import type { AdminSaleAttention } from "@/lib/data/http/admin-sale-attention.server";
import type { AdminSaleDetailMetrics } from "@/lib/data/http/admin-sale-detail-metrics.server";
import type { AdminSaleOverviewKpiTrends } from "@/lib/data/http/admin-sale-overview-kpi-trends.server";
import type { AdminDomainEventRow } from "@/lib/data/http/admin.server";
import {
  buildSaleOverviewViewModel,
  saleNumberTrends,
} from "@/lib/data/view-models/sale-overview.vm";
import {
  DetailColumns,
  IssueList,
  KeyValueList,
  Section,
  StaffButton,
  StaffDate,
  type StaffLinkComponent,
  StatGrid,
} from "@auction/staff-ui";
import { Banknote, Gavel, Layers, Scale, UserCheck, Users } from "@auction/staff-ui/icons";
import type { Lot, Sale } from "@auction/types";
import type { BidCeilingView } from "@auction/validators";
import Link from "next/link";
import { type ReactNode, useMemo } from "react";

const NextLink: StaffLinkComponent = Link;

const SALE_NUMBER_ICONS: Record<string, ReactNode> = {
  lots: <Layers />,
  estimate: <Scale />,
  hammer: <Gavel />,
  revenue: <Banknote />,
  registrations: <UserCheck />,
  bidders: <Users />,
};

/** A fact for a key-value list; a date reads in London time with its zone. */
function statItem(row: DetailStatRow) {
  return {
    label: row.label,
    value: row.dateIso ? <StaffDate value={row.dateIso} withTime /> : row.value,
  };
}

/** Four numbers per stage: before the sale, what is lined up; once it runs, what it makes. */
export function tilesFor(status: Sale["status"], runsOnAtg: boolean): readonly string[] {
  // Bidders register and bid on ATG's site, so LAX has no registrations, bids or revenue to show.
  if (runsOnAtg) return ["lots", "estimate"];
  return status === "draft" || status === "scheduled"
    ? ["lots", "estimate", "registrations", "revenue"]
    : ["lots", "hammer", "revenue", "bidders"];
}

type Props = {
  saleId: string;
  sale: Sale;
  lots: Lot[];
  registrationCount: number | null;
  pendingRegistrationCount?: number | null;
  connectRequiredByLotId?: ConnectRequiredByLotId;
  activityEvents?: readonly AdminDomainEventRow[];
  metrics?: AdminSaleDetailMetrics | null;
  attention?: AdminSaleAttention | null;
  kpiTrends?: AdminSaleOverviewKpiTrends | null;
  kpiPeriodDays?: AdminKpiPeriodDays;
  /** How the sale stands on ATG, when it has anything to do with ATG. */
  atgCard?: SaleAtgCardModel | null;
  /** The viewer may act on ATG (auction.manage); others read the card without its buttons. */
  canManageAtg?: boolean;
  /** The sale's bid ceiling for the Bidding panel; null leaves the panel out. */
  bidCeiling?: BidCeilingView | null;
};

/**
 * The sale at a glance: its numbers, what needs doing (open setup checks, bidders waiting,
 * what stops a delete), and bids by channel; recent activity and the record's dates in the rail.
 */
export function SaleOverviewTab({
  saleId,
  sale,
  lots,
  registrationCount,
  pendingRegistrationCount = null,
  activityEvents = [],
  metrics = null,
  attention = null,
  kpiTrends = null,
  kpiPeriodDays = 30,
  atgCard = null,
  canManageAtg = false,
  bidCeiling = null,
}: Props) {
  const { dismissAll, filterRows } = useSaleAttentionDismiss(saleId);
  const readinessContext = useSaleDetailReadiness();
  const readiness: CatalogReadinessResult | null =
    sale.status === "draft" ? (readinessContext?.draftSetupReadiness ?? null) : null;
  const deleteBlockers = readinessContext?.canManageSales
    ? (readinessContext.deleteBlockers ?? [])
    : [];

  const vm = buildSaleOverviewViewModel({
    saleId,
    sale,
    lots,
    registrationCount,
    pendingRegistrationCount,
    readiness,
    deleteBlockers,
    metrics,
    attention,
    trends: kpiTrends,
    periodDays: kpiPeriodDays,
  });
  const rows = useMemo(() => filterRows(vm.attentionRows), [filterRows, vm.attentionRows]);
  const trends = saleNumberTrends(kpiTrends);
  const runsOnAtg = atgCard?.atg != null;
  const numbers = vm.kpiTiles
    .filter((tile) => tilesFor(sale.status, runsOnAtg).includes(tile.id))
    .map((tile) => {
      const trend = trends[tile.id];
      return {
        id: tile.id,
        label: tile.label,
        value: tile.value === "—" ? null : tile.value,
        icon: SALE_NUMBER_ICONS[tile.id],
        ...(trend ? { trend } : {}),
      };
    });
  const issues = toIssueItems(rows);
  const premium = useMemo(() => buildSalePremiumOverview(sale, lots), [sale, lots]);

  const rail = (
    <>
      <Section
        title="Activity"
        action={
          <StaffButton asChild size="sm" variant="ghost">
            <Link href={`/admin/audit?entity=sale&q=${encodeURIComponent(saleId)}`}>
              Open audit log
            </Link>
          </StaffButton>
        }
      >
        <AuditTimeline
          label="Sale activity"
          events={activityEvents}
          limit={5}
          empty="No activity yet. Publishing, cancelling and ending the sale appear here."
        />
      </Section>
      <Section title="Record">
        <KeyValueList items={vm.auditRows.map(statItem)} />
      </Section>
    </>
  );

  return (
    <DetailColumns rail={rail} railLabel="Sale activity">
      {atgCard ? (
        <SaleAtgCard
          saleId={saleId}
          saleTitle={sale.title}
          model={atgCard}
          canManageAtg={canManageAtg}
        />
      ) : null}
      <StatGrid
        label="Sale numbers"
        {...(numbers.some((item) => item.trend)
          ? { period: `Daily activity over the last ${kpiPeriodDays} days` }
          : {})}
        items={numbers}
      />
      <IssueList
        Link={NextLink}
        items={issues}
        onDismissAll={() => dismissAll(rows.map((row) => row.id))}
      />
      {runsOnAtg ? null : (
        <Section title="Bids by channel">
          {vm.bidActivityRows.length > 0 ? (
            <KeyValueList
              items={vm.bidActivityRows.map((row) => ({
                label: row.label,
                value: row.value,
                numeric: true,
              }))}
            />
          ) : (
            <KeyValueList items={[{ label: "Bids", value: "None yet" }]} />
          )}
        </Section>
      )}
      {/* Bids on a sale ATG runs are placed on ATG's site, so LAX's ceiling would mislead. */}
      {runsOnAtg ? null : <SaleBiddingPanel saleId={saleId} view={bidCeiling} />}
      {/* The premium of a sale on ATG is set on ATG, so LAX's own figure would mislead. */}
      {runsOnAtg ? null : <SalePremiumSection saleId={saleId} overview={premium} />}
    </DetailColumns>
  );
}
