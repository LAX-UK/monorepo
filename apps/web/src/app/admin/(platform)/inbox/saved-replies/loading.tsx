import { ListPageSkeleton } from "@auction/staff-ui";

export default function Loading() {
  return <ListPageSkeleton title="Saved replies" columns={["Name", "Updated"]} views={false} />;
}
