import { AccountPageLoading } from "./account-loading";
import { HeaderSkeleton, ListCardSkeleton, SectionSkeleton } from "./skeleton-parts";

/** Email alerts: the title, then the products' alert settings as cards of rows. */
export function AlertsLoading() {
  return (
    <AccountPageLoading label="Loading your email alerts">
      <HeaderSkeleton />
      <SectionSkeleton>
        <ListCardSkeleton rows={3} control />
      </SectionSkeleton>
      <SectionSkeleton>
        <ListCardSkeleton rows={2} control />
      </SectionSkeleton>
    </AccountPageLoading>
  );
}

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
