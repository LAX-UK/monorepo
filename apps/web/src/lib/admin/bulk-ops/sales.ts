import { adminBulkSalesResultAction } from "@/lib/actions/admin-sales";
import type { BulkOperation, BulkReach } from "@/lib/admin/bulk-ops/types";
import { toSequentialBulkResult } from "@/lib/admin/catalog-bulk-result-handler";
import {
  adminCancelSaleResultAction,
  adminPublishSaleResultAction,
} from "@/lib/admin/catalog-lifecycle/admin-catalog-lifecycle-mutations";
import {
  type SaleLifecycleOp,
  type SaleLifecycleTarget,
  saleLifecycleSkipReason,
} from "@/lib/admin/sales/sale-lifecycle-eligibility";
import { stepUpRequiredFailure } from "@/lib/auth/step-up/step-up-failure";
import { actionFailure, actionSuccess } from "@/lib/forms/form-result";
import { STAFF_STEP_UP_REQUIRED } from "@auction/identity-contracts/staff-step-up";
import type { SaleStatus } from "@auction/types";
import { bulkSaleDeleteConfirmationPhrase } from "@auction/validators";

type SaleRowForPreflight = {
  saleId: string;
  status: SaleStatus;
};

/** Client-side hint before bulk cancel when selection includes live or scheduled sales. */
export function bulkCancelPreflightWarning(
  selectedIds: readonly string[],
  rows: readonly SaleRowForPreflight[],
): string | null {
  if (selectedIds.length === 0) return null;
  const selected = new Set(selectedIds);
  let liveish = 0;
  for (const row of rows) {
    if (!selected.has(row.saleId)) continue;
    if (row.status === "active" || row.status === "scheduled") liveish++;
  }
  if (liveish === 0) return null;
  return liveish === 1
    ? "1 selected sale is live or scheduled — approved registrations may need review after cancel."
    : `${liveish} selected sales are live or scheduled — approved registrations may need review after cancel.`;
}

async function runSequential(
  ids: string[],
  op: (id: string) => Promise<{ ok: boolean }>,
  label: string,
) {
  const failures: string[] = [];
  for (const id of ids) {
    const result = await op(id);
    if (!result.ok) {
      // A stale sign-in stops the run: every later item would be refused the same way.
      const errorCode = (result as { errorCode?: string }).errorCode;
      if (errorCode === STAFF_STEP_UP_REQUIRED) {
        return stepUpRequiredFailure();
      }
      failures.push(id);
    }
  }
  const bulk = toSequentialBulkResult(ids, failures);
  if (failures.length > 0) {
    return actionFailure(
      `${label} failed for ${failures.length} of ${ids.length} sale(s). Refresh and retry.`,
      undefined,
      undefined,
      undefined,
      { sequential: bulk },
    );
  }
  return actionSuccess(bulk);
}

/** A sale on the page, as the bulk bar judges it before anything runs. */
export type SaleBulkTarget = SaleLifecycleTarget & { title: string };

/**
 * Which selected sales an action covers. A selected sale the page does not know (it sits on
 * another page) is left to the server, which refuses what it must.
 */
function saleReach(
  op: SaleLifecycleOp,
  targets: ReadonlyMap<string, SaleBulkTarget>,
): (selectedIds: readonly string[]) => BulkReach {
  return (selectedIds) => {
    const reach: BulkReach = { run: [], skipped: [] };
    for (const id of selectedIds) {
      const target = targets.get(id);
      const reason = target ? saleLifecycleSkipReason(op, target) : null;
      if (target && reason) reach.skipped.push({ name: target.title, reason });
      else reach.run.push(id);
    }
    return reach;
  };
}

export function getSaleBulkOperations(
  canManageSales: boolean,
  targets: ReadonlyMap<string, SaleBulkTarget> = new Map(),
): BulkOperation[] {
  const ops: BulkOperation[] = [
    {
      id: "copy-ids",
      label: "Copy IDs",
      run: async (ids) => {
        if (ids.length === 0) return actionSuccess();
        await navigator.clipboard.writeText(ids.join("\n"));
        return actionSuccess();
      },
    },
  ];
  if (canManageSales) {
    ops.push(
      {
        id: "publish",
        label: "Publish",
        reach: saleReach("publish", targets),
        confirm: "Publish the selected draft sales?",
        reachConfirm: (run, skipped) =>
          `Publish the ${run} draft ${run === 1 ? "sale" : "sales"}? ${skipped} ${skipped === 1 ? "is" : "are"} skipped:`,
        run: (ids) => runSequential(ids, (id) => adminPublishSaleResultAction(id), "Publish"),
      },
      {
        id: "cancel",
        label: "Cancel",
        destructive: true,
        reach: saleReach("cancel", targets),
        reasonPrompt: {
          title: "Cancel the selected sales?",
          description:
            "Bidding stops on live and scheduled sales and their lots. Approved registrations may need a follow-up. This cannot be undone.",
          fieldLabel: "Reason for cancelling",
          placeholder: "Kept with each sale and in the audit log",
          actionLabel: "Cancel sales",
          minLength: 3,
        },
        run: (ids, opts) =>
          runSequential(ids, (id) => adminCancelSaleResultAction(id, opts?.reason), "Cancel"),
      },
      {
        id: "delete-drafts",
        label: "Delete drafts",
        reachLabel: "Delete",
        destructive: true,
        reach: saleReach("delete", targets),
        typedConfirm: {
          title: "Delete selected draft sales?",
          description:
            "Sales and their lots are removed from the catalogue. Data is retained for audit. Ineligible sales in the selection will be skipped.",
          actionLabel: "Delete sales",
          confirmationPhrase: bulkSaleDeleteConfirmationPhrase,
        },
        run: (ids, opts) =>
          adminBulkSalesResultAction({
            ids,
            op: "soft_delete",
            confirmationPhrase: opts?.confirmationPhrase ?? "",
          }),
      },
    );
  }
  return ops;
}
