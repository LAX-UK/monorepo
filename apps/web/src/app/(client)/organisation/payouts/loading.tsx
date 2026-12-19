import { ConnectPageSkeleton } from "@/components/connect/connect-page-skeleton";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";

export default function OrganisationConnectLoading() {
  return (
    <PageSkeleton label="Loading payouts">
      <ConnectPageSkeleton />
    </PageSkeleton>
  );
}
