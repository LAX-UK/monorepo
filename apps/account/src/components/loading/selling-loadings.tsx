import { Skeleton } from "@auction/ui/lax/skeleton";
import { AccountPageLoading, SectionLoading } from "./account-loading";
import { HeaderSkeleton, ListCardSkeleton, PanelSkeleton, StatsSkeleton } from "./skeleton-parts";

/** The tabs to the seller's other tools, under the title. */
function TabsSkeleton() {
  return (
    <div className="flex gap-6">
      <Skeleton className="h-5 w-20" />
      <Skeleton className="h-5 w-24" />
      <Skeleton className="h-5 w-16" />
    </div>
  );
}

/** A Selling page: the title and tabs, then what the page holds. */
function SellingPageLoading({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <AccountPageLoading label={label} width="wide">
      <div className="flex flex-col gap-6">
        <HeaderSkeleton />
        <TabsSkeleton />
      </div>
      {children}
    </AccountPageLoading>
  );
}

export function SellingApplicationLoading() {
  return (
    <SellingPageLoading label="Loading your application">
      <ListCardSkeleton rows={1} control />
    </SellingPageLoading>
  );
}

export function SellingArtworksLoading() {
  return (
    <SellingPageLoading label="Loading your artworks">
      <ListCardSkeleton rows={4} control />
    </SellingPageLoading>
  );
}

export function SellingEditionsLoading() {
  return (
    <SellingPageLoading label="Loading your editions">
      <StatsSkeleton />
      <ListCardSkeleton rows={4} control />
    </SellingPageLoading>
  );
}

export function SellingPayoutsLoading() {
  return (
    <SellingPageLoading label="Loading your payouts">
      <PanelSkeleton />
      <ListCardSkeleton rows={4} />
    </SellingPageLoading>
  );
}

export function SellingSalesLoading() {
  return (
    <SellingPageLoading label="Loading your sales">
      <StatsSkeleton />
      <ListCardSkeleton rows={4} />
    </SellingPageLoading>
  );
}

/** Statement unavailable: the same title and tabs, and one notice. */
export function SellingStatementLoading() {
  return (
    <SellingPageLoading label="Loading your sales statement">
      <PanelSkeleton lines={1} />
    </SellingPageLoading>
  );
}

/** In-page fallbacks: what a Selling page shows for the part that is still loading. */
export function SellingListLoading({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <SectionLoading label={label}>
      <ListCardSkeleton rows={rows} control />
    </SectionLoading>
  );
}

export function SellingStatsListLoading({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <SectionLoading label={label}>
      <StatsSkeleton />
      <ListCardSkeleton rows={rows} control />
    </SectionLoading>
  );
}

export function PayoutAccountLoading() {
  return (
    <SectionLoading label="Checking your payout setup">
      <PanelSkeleton />
    </SectionLoading>
  );
}
