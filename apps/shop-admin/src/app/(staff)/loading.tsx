import { NeutralPageSkeleton } from "@auction/staff-ui";

/** Any LAX Admin page without its own loading file: a frame with no title, so nothing false shows. */
export default function StaffLoading() {
  return <NeutralPageSkeleton />;
}
