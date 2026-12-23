import { ConnectPageSkeleton } from "@/components/connect/connect-page-skeleton";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";

export default function OrgOnboardingConnectLoading() {
  return (
    <PageSkeleton label="Loading payouts">
      <ConnectPageSkeleton />
    </PageSkeleton>
  );
}
