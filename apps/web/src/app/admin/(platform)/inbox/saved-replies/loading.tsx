import { ListPageSkeleton } from "@auction/staff-ui";

export default function Loading() {
  return (
    <ListPageSkeleton title="Saved replies" columns={["Title", "Reply", "Updated"]} views={false} />
  );
}
