import { ListPageSkeleton } from "@auction/staff-ui";

export default function OrdersLoading() {
  return (
    <ListPageSkeleton
      title="Orders"
      columns={["Order", "Status", "Buyer", "Sold in", "Total", "Created"]}
    />
  );
}
