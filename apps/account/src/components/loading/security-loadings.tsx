import { AccountPageLoading } from "./account-loading";
import { HeaderSkeleton, ListCardSkeleton, PanelSkeleton, SectionSkeleton } from "./skeleton-parts";

/** Security: sign-in methods (with password and two-step), backup codes and signed-in devices. */
export function SecurityLoading() {
  return (
    <AccountPageLoading label="Loading your security settings">
      <HeaderSkeleton />
      <SectionSkeleton>
        <ListCardSkeleton rows={4} control />
      </SectionSkeleton>
      <SectionSkeleton>
        <PanelSkeleton lines={2} />
      </SectionSkeleton>
      <SectionSkeleton>
        <ListCardSkeleton rows={3} control />
      </SectionSkeleton>
    </AccountPageLoading>
  );
}

/** Delete your account: the way back, the title, the download prompt and what is in flight. */
export function DeleteAccountLoading() {
  return (
    <AccountPageLoading label="Checking what is in progress on your account">
      <HeaderSkeleton back />
      <PanelSkeleton lines={2} />
      <SectionSkeleton>
        <ListCardSkeleton rows={3} />
      </SectionSkeleton>
    </AccountPageLoading>
  );
}
