import { AccountPageLoading } from "./account-loading";
import { HeaderSkeleton, ListCardSkeleton, PanelSkeleton, StatsSkeleton } from "./skeleton-parts";

/** Home before the session answers: the greeting, the collection, the checkup and the products. */
export function HomeLoading() {
  return (
    <AccountPageLoading label="Loading your account" width="wide">
      <HeaderSkeleton />
      <StatsSkeleton />
      <PanelSkeleton />
      <ListCardSkeleton rows={3} />
    </AccountPageLoading>
  );
}
