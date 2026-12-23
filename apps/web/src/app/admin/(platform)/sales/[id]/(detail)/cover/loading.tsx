import { SaleCoverSkeleton } from "@/components/admin/sale-cover/sale-cover-skeleton";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";

export default function Loading() {
  return (
    <PageSkeleton label="Loading the cover and home settings">
      <SaleCoverSkeleton />
    </PageSkeleton>
  );
}
