import { SectionsPageSkeleton } from "@auction/staff-ui";

export default function Loading() {
  return (
    <SectionsPageSkeleton
      title="Bidding"
      description="Limits on bid amounts. A sale or a lot can raise the ceiling; every change needs a reason and is kept in the audit log."
      sections={[{ title: "Default bid ceiling", action: true, body: "facts", rows: 1 }]}
    />
  );
}
