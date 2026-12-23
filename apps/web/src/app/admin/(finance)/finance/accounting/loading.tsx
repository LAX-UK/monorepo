import { ListPageSkeleton } from "@auction/staff-ui";
import { ACCOUNTING_DESCRIPTION } from "@auction/staff-ui/finance";

export default function AccountingLoading() {
  return (
    <ListPageSkeleton
      title="Accounting"
      description={ACCOUNTING_DESCRIPTION}
      columns={["Document", "Status", "Last problem", "Amount", "Attempts", "Updated"]}
    />
  );
}
