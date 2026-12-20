import { NeutralPageSkeleton } from "@auction/staff-ui";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";

/** The fallback for any admin page without its own loading file: no title, so none is ever wrong. */
export default function AdminLoading() {
  return (
    <PageSkeleton label="Loading">
      <NeutralPageSkeleton />
    </PageSkeleton>
  );
}
