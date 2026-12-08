import { ListPageSkeleton } from "@auction/staff-ui";

export default function Loading() {
  return (
    <ListPageSkeleton title="Access review" columns={["Name", "Roles", "Ends", "Last sign-in"]} />
  );
}
