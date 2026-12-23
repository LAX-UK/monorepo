import { ListPageSkeleton } from "@auction/staff-ui";

export default function Loading() {
  return (
    <ListPageSkeleton
      title="Access review"
      columns={["Staff member", "Roles", "Next role ends", "Last sign-in", "Account"]}
    />
  );
}
