import { ConnectPageSkeleton } from "@/components/connect/connect-page-skeleton";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";

export default function SellerConnectLoading() {
  return (
    <PageSkeleton label="Loading payout setup">
      <ConnectPageSkeleton />
    </PageSkeleton>
  );
}
