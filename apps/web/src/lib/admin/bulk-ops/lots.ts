import { adminBulkLotsResultAction } from "@/lib/actions/admin";
import type { BulkOperation } from "@/lib/admin/bulk-ops/types";
import { bulkLotDeleteConfirmationPhrase } from "@auction/validators";

export function getLotBulkOperations(canManageAuction: boolean): BulkOperation[] {
  const ops: BulkOperation[] = [
    {
      id: "publish",
      label: "Publish",
      run: (ids) => adminBulkLotsResultAction({ ids, op: "publish" }),
    },
  ];
  if (canManageAuction) {
    ops.push(
      {
        id: "cancel",
        label: "Withdraw",
        destructive: true,
        reasonPrompt: {
          title: "Withdraw the selected lots?",
          description:
            "Live bidding stops and the lots come off the site. Bidders and watchers are told. They stay in the lists as withdrawn. This cannot be undone.",
          fieldLabel: "Reason for withdrawing",
          placeholder: "Kept with each lot and in the audit log",
          actionLabel: "Withdraw lots",
        },
        run: (ids, opts) =>
          adminBulkLotsResultAction({ ids, op: "cancel", reason: opts?.reason ?? "" }),
      },
      {
        id: "delete-drafts",
        label: "Delete drafts",
        destructive: true,
        typedConfirm: {
          title: "Delete selected draft lots?",
          description:
            "Lots are removed from the catalogue. Data is retained for audit. Ineligible lots in the selection will be skipped.",
          actionLabel: "Delete lots",
          confirmationPhrase: bulkLotDeleteConfirmationPhrase,
        },
        run: (ids, opts) =>
          adminBulkLotsResultAction({
            ids,
            op: "soft_delete",
            confirmationPhrase: opts?.confirmationPhrase ?? "",
          }),
      },
    );
  }
  return ops;
}
