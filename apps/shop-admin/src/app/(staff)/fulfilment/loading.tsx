import { ListPageSkeleton } from "@auction/staff-ui";

export default function FulfilmentLoading() {
  return (
    <ListPageSkeleton
      title="Fulfilment"
      columns={["Order", "Status", "Buyer", "Delivery", "Tracking"]}
    />
  );
}
