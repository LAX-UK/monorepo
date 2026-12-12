import { Skeleton } from "@auction/ui/lax/skeleton";
import { AccountPageLoading, SectionLoading } from "./account-loading";
import { HeaderSkeleton, ListCardSkeleton, SectionSkeleton, StatsSkeleton } from "./skeleton-parts";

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

/** Portfolio before anything is known: the title, then the same body. */
export function PortfolioLoading() {
  return (
    <AccountPageLoading label="Loading your portfolio" width="wide">
      <HeaderSkeleton />
      <PortfolioBodyParts />
    </AccountPageLoading>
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

/** One work: the way back, then the picture beside its details. */
export function WorkLoading() {
  return (
    <AccountPageLoading label="Loading this work">
      <Skeleton className="h-4 w-20" />
      <div className="flex flex-col gap-6 sm:flex-row">
        <Skeleton className="aspect-[4/5] w-full rounded-lax-card sm:w-2/5" />
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
          <ListCardSkeleton rows={3} />
        </div>
      </div>
    </AccountPageLoading>
  );
}
