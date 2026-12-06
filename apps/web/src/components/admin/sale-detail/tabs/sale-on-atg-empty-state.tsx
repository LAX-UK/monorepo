import { EmptyState } from "@auction/staff-ui";

/** For a tab about LAX bidding on a sale ATG runs: say why it is empty rather than draw an empty table. */
export function SaleOnAtgEmptyState() {
  return (
    <EmptyState
      title="Registrations are on LAX Auctions"
      description="Bidders register and bid on LAX Auctions, so this sale has nothing here."
    />
  );
}
