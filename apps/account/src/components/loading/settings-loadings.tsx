import { AccountPageLoading } from "./account-loading";
import { HeaderSkeleton, ListCardSkeleton } from "./skeleton-parts";

/** Help: the title and groups of links. */
export function HelpLoading() {
  return (
    <AccountPageLoading label="Loading help">
      <HeaderSkeleton />
      <ListCardSkeleton rows={3} />
      <ListCardSkeleton rows={2} />
    </AccountPageLoading>
  );
}

/** Privacy: the title and groups of links, the data download among them. */
export function PrivacyLoading() {
  return (
    <AccountPageLoading label="Loading privacy">
      <HeaderSkeleton />
      <ListCardSkeleton rows={3} />
      <ListCardSkeleton rows={2} />
    </AccountPageLoading>
  );
}
