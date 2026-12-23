"use client";

import { ACCOUNTING_NO_REASON_TEXT, ACCOUNTING_QUEUED_TITLE } from "@auction/types";
import { Notice, StatusBadge } from "@auction/ui/lax";
import { StaffDate } from "../data/cells.js";
import { KeyValueList } from "../display/key-value-list.js";
import { DetailPanel } from "../panels/detail-panel.js";
import { StaffButton } from "../primitives/button.js";
import type { AccountingStaffRow } from "./accounting-queue.vm.js";

/** Everything about one document, opened from a row: the full problem, dates and the action. */
export function AccountingDetailsSheet({
  row,
  canAct,
  onClose,
  onTryAgain,
  onRelease,
}: {
  row: AccountingStaffRow | null;
  canAct: boolean;
  onClose: () => void;
  onTryAgain: (row: AccountingStaffRow) => void;
  onRelease: (row: AccountingStaffRow) => void;
}) {
  // Nothing was asked of Books yet for a document queued and never tried: no "Last problem".
  const problem =
    !row || row.untried || (row.books.kind !== "none" && row.state.label === "In Books")
      ? null
      : (row.problem ?? ACCOUNTING_NO_REASON_TEXT);
  const queuedNote = row?.untried && !row.problem ? row.note : null;
  return (
    <DetailPanel
      open={row !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={row?.reference ?? ""}
      description={row?.kind}
      status={row ? <StatusBadge tone={row.state.tone}>{row.state.label}</StatusBadge> : null}
      {...(row && canAct && row.canRelease
        ? {
            footer: (
              <StaffButton variant="primary" onClick={() => onRelease(row)}>
                Release
              </StaffButton>
            ),
          }
        : row && canAct && row.canTryAgain
          ? {
              footer: (
                <StaffButton variant="primary" onClick={() => onTryAgain(row)}>
                  Try again
                </StaffButton>
              ),
            }
          : row?.books.kind === "link"
            ? {
                footer: (
                  <StaffButton asChild variant="primary">
                    <a href={row.books.href} target="_blank" rel="noreferrer">
                      Open in Books
                    </a>
                  </StaffButton>
                ),
              }
            : {})}
    >
      {row ? (
        <div className="flex flex-col gap-4">
          {queuedNote ? (
            <Notice tone="info" title={ACCOUNTING_QUEUED_TITLE}>
              {queuedNote}
            </Notice>
          ) : null}
          {problem ? (
            <Notice
              tone={row.state.tone === "danger" ? "danger" : row.parked ? "warning" : "info"}
              title={row.parked ? row.state.label : "Last problem"}
            >
              {problem}
            </Notice>
          ) : null}
          <KeyValueList
            items={[
              { label: "Amount", value: row.amount, numeric: true },
              { label: "Attempts", value: row.attempts, numeric: true },
              {
                label: "LAX reference",
                value: row.reference,
                copyValue: row.reference,
              },
              ...(row.books.kind === "link" || row.books.kind === "text"
                ? [{ label: "Books number", value: row.books.label }]
                : []),
              { label: "Created", value: <StaffDate value={row.createdAt} withTime /> },
              { label: "Updated", value: <StaffDate value={row.updatedAt} withTime /> },
            ]}
          />
          {row.waitingFor.length > 0 ? (
            <section aria-label="Waiting for" className="flex flex-col gap-2">
              <h3 className="text-staff-sm font-medium text-staff-fg">Waiting for</h3>
              <KeyValueList
                items={row.waitingFor.map((awaited) => ({
                  label: awaited.reference,
                  value: awaited.state,
                }))}
              />
            </section>
          ) : null}
          {row.appliedTo.length > 0 ? (
            <section aria-label="Applied to" className="flex flex-col gap-2">
              <h3 className="text-staff-sm font-medium text-staff-fg">Applied to</h3>
              <KeyValueList
                items={row.appliedTo.map((applied) => ({
                  label: applied.reference,
                  value: applied.amount,
                  numeric: true,
                }))}
              />
              {row.note && !queuedNote ? (
                <p className="text-staff-sm text-staff-muted">{row.note}</p>
              ) : null}
            </section>
          ) : null}
        </div>
      ) : null}
    </DetailPanel>
  );
}
