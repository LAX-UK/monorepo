import { ListPageSkeleton } from "@auction/staff-ui";

export default function Loading() {
  return (
    <ListPageSkeleton
      title="Page pictures"
      columns={["Page", "Cover picture", "Status", "Updated"]}
      views={false}
    />
  );
}
