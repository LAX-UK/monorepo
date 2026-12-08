import { NeutralPageSkeleton } from "@auction/staff-ui";

/** The fallback for any admin page without its own loading file: no title, so none is ever wrong. */
export default function AdminLoading() {
  return <NeutralPageSkeleton />;
}
