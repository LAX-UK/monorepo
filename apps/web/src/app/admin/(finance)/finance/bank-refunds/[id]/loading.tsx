import { BANK_REFUNDS_DESCRIPTION } from "@/lib/admin/finance/bank-refunds.vm";
import { ListPageSkeleton } from "@auction/staff-ui";

export default function BankRefundsLoading() {
  return (
    <ListPageSkeleton
      title="Bank refunds"
      description={BANK_REFUNDS_DESCRIPTION}
      columns={["Credit note", "Amount", "Refund to", "Asked by", "Status", "Next step"]}
    />
  );
}
