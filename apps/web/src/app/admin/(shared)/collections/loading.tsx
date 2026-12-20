import { CollectionsLoadingSkeleton } from "@/components/admin/collections/collections-loading-skeleton";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";

export default function CollectionsLoading() {
  return (
    <PageSkeleton label="Loading collections">
      <CollectionsLoadingSkeleton />
    </PageSkeleton>
  );
}
