import { Skeleton } from "@auction/ui/lax/skeleton";
import { AccountPageLoading, SectionLoading } from "./account-loading";
import {
  HeaderSkeleton,
  ListCardSkeleton,
  RecordCardSkeleton,
  SectionSkeleton,
  StatsSkeleton,
} from "./skeleton-parts";

/** The portfolio under its title: the collection, what needs you and the holdings. */
function PortfolioBodyParts() {
  return (
    <>
      <StatsSkeleton />
      <SectionSkeleton description={false}>
        <ListCardSkeleton rows={2} control />
      </SectionSkeleton>
      <SectionSkeleton description={false}>
        <ListCardSkeleton rows={5} />
      </SectionSkeleton>
    </>
  );
}

/** Shown in the page while the products answer; the title and the menu are already there. */
export function PortfolioBodyLoading() {
  return (
    <SectionLoading label="Loading your portfolio">
      <PortfolioBodyParts />
    </SectionLoading>
  );
}

/** Money: the title, the figures and the entries. */
export function MoneyLoading() {
  return (
    <AccountPageLoading label="Loading your money" width="wide">
      <HeaderSkeleton />
      <StatsSkeleton />
      <ListCardSkeleton rows={5} />
    </AccountPageLoading>
  );
}

/**
 * One work, as `PortfolioWorkDetail` lays it out: the way back, a header with the thumbnail beside
 * the title, artist and status, then the acquisition record, documents and value as cards.
 */
export function WorkLoading() {
  return (
    <AccountPageLoading label="Loading this work">
      <Skeleton className="h-11 w-24" />
      <div className="flex items-start gap-4 sm:gap-6">
        <Skeleton className="size-20 shrink-0 rounded-lax-card sm:size-28" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="h-8 w-3/4 sm:h-10" />
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-6 w-24" />
        </div>
      </div>
      <RecordCardSkeleton lines={3} />
      <RecordCardSkeleton lines={2} />
      <RecordCardSkeleton lines={1} />
    </AccountPageLoading>
  );
}
