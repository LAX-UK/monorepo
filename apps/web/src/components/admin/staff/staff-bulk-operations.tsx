"use client";

import { notifyOrphanDraftSales } from "@/lib/admin/bulk-ops/orphan-draft-sale-notify";
import type { BulkOperation, BulkOperationRunOptions, BulkReach } from "@/lib/admin/bulk-ops/types";
import { handleBulkActionResult } from "@/lib/admin/catalog-bulk-result-handler";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import { reportRouteError } from "@/lib/observability/use-report-route-error";
import { notify } from "@/lib/ui/notify";
import { ConfirmActionDialog, StaffButton, StaffTooltip } from "@auction/staff-ui";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

/** How many skipped rows the confirm names before it says "and N more". */
const SKIPPED_NAMES_SHOWN = 5;

/** An operation that is about to run: what it is, and which of the selected rows it covers. */
type BulkRequest = { operation: BulkOperation; reach: BulkReach };

/** The rows an operation leaves out, each with why, so nobody learns of a skip after the run. */
function SkippedRows({ skipped }: { skipped: BulkReach["skipped"] }) {
  const shown = skipped.slice(0, SKIPPED_NAMES_SHOWN);
  const more = skipped.length - shown.length;
  return (
    <div className="text-staff-sm text-staff-muted">
      <p className="font-medium text-staff-fg">Skipped ({skipped.length})</p>
      <ul className="mt-1 list-disc pl-5">
        {shown.map((row) => (
          <li key={`${row.name}-${row.reason}`}>
            {row.name} {row.reason}
          </li>
        ))}
        {more > 0 ? <li>and {more} more</li> : null}
      </ul>
    </div>
  );
}

/** Why an operation that reaches nothing is disabled: the first skipped row, and how many more. */
function nothingToDo(skipped: BulkReach["skipped"]): string {
  const [first, ...rest] = skipped;
  if (!first) return "Nothing selected can be included";
  return `Skipped: ${first.name} ${first.reason}${rest.length > 0 ? ` and ${rest.length} more` : ""}`;
}

/**
 * A list's bulk operations as buttons in the staff bulk-action bar. Each operation keeps its own
 * safeguard through the kit confirm: a plain confirmation, a reason kept in the audit log, or the
 * typed phrase for destructive ones. An operation that covers only some of the selected rows says
 * so on its button ("Publish 2 of 3") and names the rows it skips in the confirm, and it runs on
 * the rows it covers. Results report through the usual toasts, and partial failures keep the
 * failed rows selected.
 */
export function StaffBulkOperations({
  operations,
  selectedIds,
  onClear,
  noun,
}: {
  operations: readonly BulkOperation[];
  selectedIds: string[];
  onClear: () => void;
  noun: { one: string; other: string };
}) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const stepUp = useAdminStepUp();
  const [pending, setPending] = useState<BulkRequest | null>(null);
  // Each operation's button, so focus can return to it when its confirm closes on a failure.
  const buttons = useRef(new Map<string, HTMLElement>());
  const returnFocusTo = (operationId: string) => {
    requestAnimationFrame(() => buttons.current.get(operationId)?.focus({ preventScroll: true }));
  };
  const selected = selectedIds.length;
  const nounOf = (count: number) => `${count} ${count === 1 ? noun.one : noun.other}`;
  const reachOf = (operation: BulkOperation): BulkReach =>
    operation.reach?.(selectedIds) ?? { run: selectedIds, skipped: [] };

  const execute = ({ operation, reach }: BulkRequest, options?: BulkOperationRunOptions) => {
    const label = nounOf(reach.run.length);
    startTransition(async () => {
      let result: Awaited<ReturnType<BulkOperation["run"]>>;
      try {
        result = await operation.run(reach.run, options);
      } catch (error) {
        // A thrown request (network drop, server error) must not end in silence. It may have
        // applied some rows before it dropped, so refresh to show what is true, keep the
        // selection, and do not claim that nothing changed.
        reportRouteError(error instanceof Error ? error : new Error(String(error)));
        notify.error("We could not confirm the result. Refresh and check before trying again.");
        router.refresh();
        setPending(null);
        returnFocusTo(operation.id);
        return;
      }
      // The confirm stays open under "Confirm it's you", so Cancel returns to it.
      if (!result.ok && stepUp.handle(result, `${operation.label.toLowerCase()} ${label}`)) return;
      const handled = handleBulkActionResult({
        operationLabel: operation.label,
        result,
        onPartialClear: onClear,
        refresh: () => router.refresh(),
      });
      if (handled.variant === "error") notify.error(handled.message);
      else if (handled.variant === "warning") notify.warning(handled.message);
      else notify.success(handled.message);
      if (result.ok) notifyOrphanDraftSales(router, result.data);
      if (handled.shouldClear) onClear();
      if (handled.shouldRefresh) router.refresh();
      setPending(null);
      if (handled.variant !== "success") returnFocusTo(operation.id);
    });
  };

  const start = (operation: BulkOperation) => {
    const request = { operation, reach: reachOf(operation) };
    // The button is disabled for this, but a disabled kit button still takes a click.
    if (request.reach.run.length === 0) return;
    if (operation.typedConfirm || operation.reasonPrompt || operation.confirm) {
      setPending(request);
    } else {
      execute(request);
    }
  };

  const ordered = [...operations].sort((a, b) => Number(a.destructive) - Number(b.destructive));
  const op = pending?.operation ?? null;
  const reach = pending?.reach ?? null;
  const count = reach?.run.length ?? selected;
  const label = nounOf(count);
  const phrase = op?.typedConfirm?.confirmationPhrase(count);

  return (
    <>
      {ordered.map((operation) => {
        const covered = reachOf(operation);
        const partial = covered.skipped.length > 0;
        const nothing = covered.run.length === 0;
        const button = (
          <StaffButton
            key={operation.id}
            ref={(node: HTMLButtonElement | null) => {
              if (node) buttons.current.set(operation.id, node);
              else buttons.current.delete(operation.id);
            }}
            size="sm"
            variant="ghost"
            loading={busy && op?.id === operation.id}
            className={operation.destructive ? "text-staff-danger" : undefined}
            {...(nothing && partial ? { disabledReason: nothingToDo(covered.skipped) } : {})}
            onClick={() => start(operation)}
          >
            {partial && !nothing
              ? `${operation.reachLabel ?? operation.label} ${covered.run.length} of ${selected}`
              : operation.label}
          </StaffButton>
        );
        return partial && !nothing ? (
          <StaffTooltip key={operation.id} label={nothingToDo(covered.skipped)} multiline>
            {button}
          </StaffTooltip>
        ) : (
          button
        );
      })}
      {op && pending ? (
        <ConfirmActionDialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setPending(null);
          }}
          title={op.typedConfirm?.title ?? op.reasonPrompt?.title ?? `${op.label} ${label}?`}
          description={
            op.typedConfirm?.description ??
            op.reasonPrompt?.description ??
            (reach && reach.skipped.length > 0 && op.reachConfirm
              ? op.reachConfirm(reach.run.length, reach.skipped.length)
              : op.confirm) ??
            ""
          }
          confirmLabel={op.typedConfirm?.actionLabel ?? op.reasonPrompt?.actionLabel ?? op.label}
          tone={op.destructive ? "danger" : "default"}
          loading={busy}
          {...(op.reasonPrompt
            ? {
                reason: {
                  label: op.reasonPrompt.fieldLabel,
                  placeholder: op.reasonPrompt.placeholder,
                  ...(op.reasonPrompt.fieldDescription
                    ? { description: op.reasonPrompt.fieldDescription }
                    : {}),
                  ...(op.reasonPrompt.minLength ? { minLength: op.reasonPrompt.minLength } : {}),
                  ...(op.reasonPrompt.maxLength ? { maxLength: op.reasonPrompt.maxLength } : {}),
                },
              }
            : {})}
          {...(phrase !== undefined ? { typedConfirmation: phrase } : {})}
          onConfirm={({ reason }) => {
            if (phrase !== undefined) execute(pending, { confirmationPhrase: phrase });
            else if (op.reasonPrompt) execute(pending, { reason });
            else execute(pending);
          }}
        >
          {reach && reach.skipped.length > 0 ? <SkippedRows skipped={reach.skipped} /> : null}
        </ConfirmActionDialog>
      ) : null}
      {stepUp.dialog}
    </>
  );
}
