import { AccountPageLoading } from "./account-loading";
import { HeaderSkeleton, ListCardSkeleton, PanelSkeleton, SectionSkeleton } from "./skeleton-parts";

/** Personal details: About me, the contact sections, time zone and addresses, each a card of rows. */
export function ProfileLoading() {
  return (
    <AccountPageLoading label="Loading your personal details">
      <HeaderSkeleton />
      <SectionSkeleton description={false}>
        <ListCardSkeleton rows={2} />
      </SectionSkeleton>
      <SectionSkeleton description={false}>
        <ListCardSkeleton rows={3} />
      </SectionSkeleton>
      <SectionSkeleton description={false}>
        <PanelSkeleton lines={1} />
      </SectionSkeleton>
      <SectionSkeleton>
        <ListCardSkeleton rows={1} control />
      </SectionSkeleton>
    </AccountPageLoading>
  );
}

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

/** Confirming an email change: the title and one panel. */
export function EmailChangeLoading() {
  return (
    <AccountPageLoading label="Loading your email change">
      <HeaderSkeleton />
      <PanelSkeleton />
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

/** Download your data: the title, the state of the export and what it holds. */
export function DownloadLoading() {
  return (
    <AccountPageLoading label="Loading your data download">
      <HeaderSkeleton back />
      <PanelSkeleton lines={3} />
    </AccountPageLoading>
  );
}
