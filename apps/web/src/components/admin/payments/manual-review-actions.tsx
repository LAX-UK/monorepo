"use client";

import {
  recordBankTransferResultAction,
  refundManualReviewPaymentResultAction,
  releaseManualReviewPaymentResultAction,
} from "@/lib/actions/admin/admin-manual-review";
import type { ManualReviewStaffRow } from "@/lib/admin/finance/payments-staff-list.vm";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import { notify } from "@/lib/ui/notify";
import { LONDON_TIME_ZONE, dayKey } from "@auction/datetime";
import {
  ConfirmActionDialog,
  DateInput,
  Field,
  KeyValueList,
  Notice,
  type OverflowAction,
} from "@auction/staff-ui";
import { ADMIN_REFUND_BUYER_REASON_MIN } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";

type Pending = {
  kind: "release" | "refund" | "record";
  row: ManualReviewStaffRow;
  key: string;
} | null;

/** Why refund is not offered for a hold no money was taken for. */
export const NOTHING_TO_REFUND =
  "There is nothing to refund: no payment was taken, or it is already refunded";

/** Why release is not offered for a total no online payment takes. */
export const OVER_ONLINE_LIMIT_RELEASE_BLOCKED =
  "Above the online limit: record the bank transfer when it arrives";

/** Why a transfer cannot be recorded for a compliance hold. */
export const COMPLIANCE_RECORD_BLOCKED = "Recorded once the MLRO clears the compliance case";

/** Why release is not offered for a compliance hold. */
export const COMPLIANCE_RELEASE_BLOCKED = "Released once the MLRO clears the compliance case";

function HeldPaymentFacts({ row }: { row: ManualReviewStaffRow }) {
  return (
    <div className="rounded-staff-lg border border-staff-line px-3 py-1">
      <KeyValueList
        items={[
          { label: "Lot", value: row.lotTitle },
          { label: "Winner", value: row.winner },
          { label: "Amount", value: row.amount, numeric: true },
          ...(row.refundable && row.refundAmount !== row.amount
            ? [{ label: "Left to refund", value: row.refundAmount, numeric: true }]
            : []),
          { label: "Hold", value: row.reason },
        ]}
      />
    </div>
  );
}

/**
 * Release and refund for a payment held in manual review, from the row's `…` menu or the record
 * panel. Each opens a confirm dialog naming the amount and the winner; a refund asks for a reason
 * kept on the audit event. Compliance holds cannot be released here. When the API asks for a
 * fresh sign-in, the step-up dialog takes over.
 */
export function useManualReviewActions({ canResolve }: { canResolve: boolean }) {
  const router = useRouter();
  const [pending, setPendingState] = useState<Pending>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const stepUp = useAdminStepUp();

  const [receivedOn, setReceivedOn] = useState<string | null>(null);
  // The London day, which is the day the bank statement shows.
  const today = dayKey(new Date(), LONDON_TIME_ZONE);

  const open = useCallback((kind: "release" | "refund" | "record", row: ManualReviewStaffRow) => {
    setFailure(null);
    setReceivedOn(null);
    setPendingState({ kind, row, key: crypto.randomUUID() });
  }, []);
  const close = () => {
    if (!busy) setPendingState(null);
  };

  const actionsFor = useCallback(
    (row: ManualReviewStaffRow): OverflowAction[] => {
      if (!canResolve) return [];
      return [
        ...(row.overOnlineLimit
          ? [
              {
                id: "record-transfer",
                label: "Record bank transfer",
                onSelect: () => open("record", row),
                ...(row.compliance ? { disabledReason: COMPLIANCE_RECORD_BLOCKED } : {}),
              },
            ]
          : []),
        {
          id: "release",
          label: "Release for checkout",
          onSelect: () => open("release", row),
          ...(row.overOnlineLimit
            ? { disabledReason: OVER_ONLINE_LIMIT_RELEASE_BLOCKED }
            : row.compliance
              ? { disabledReason: COMPLIANCE_RELEASE_BLOCKED }
              : {}),
        },
        {
          id: "refund",
          label: `Refund ${row.refundAmount}`,
          tone: "danger",
          onSelect: () => open("refund", row),
          ...(row.refundable ? {} : { disabledReason: NOTHING_TO_REFUND }),
        },
      ];
    },
    [canResolve, open],
  );

  const run = (
    call: () => ReturnType<typeof releaseManualReviewPaymentResultAction>,
    label: string,
    done: string,
  ) => {
    setFailure(null);
    startTransition(async () => {
      const result = await call();
      if (result.ok) {
        setPendingState(null);
        notify.success(done);
        router.refresh();
        return;
      }
      if (stepUp.handle(result, label)) {
        setPendingState(null);
        return;
      }
      setFailure(result.error);
    });
  };

  const failureNotice = (verb: string) =>
    failure ? (
      <Notice tone="danger" alert title={`The ${verb} did not go through`}>
        {failure}
      </Notice>
    ) : null;

  const dialogs = (
    <>
      <ConfirmActionDialog
        open={pending?.kind === "release"}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title={pending ? `Release ${pending.row.amount} for checkout?` : "Release for checkout"}
        description="The winner can check out again, usually by UK bank transfer for high-value lots. No money is taken until Stripe confirms the payment."
        confirmLabel="Release for checkout"
        loading={busy}
        onConfirm={() => {
          if (!pending) return;
          const { row, key } = pending;
          run(
            () => releaseManualReviewPaymentResultAction(row.id, { idempotencyKey: key }),
            "Release for checkout",
            `Released ${row.amount} for checkout`,
          );
        }}
      >
        {pending?.kind === "release" ? (
          <>
            {failureNotice("release")}
            <HeldPaymentFacts row={pending.row} />
          </>
        ) : null}
      </ConfirmActionDialog>
      <ConfirmActionDialog
        open={pending?.kind === "record"}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title={pending ? `Record the bank transfer for ${pending.row.amount}?` : "Record transfer"}
        description="Marks the invoice paid, raises it in the accounts and tells the buyer. Record it only once the full total has cleared in the bank account; a short payment stays held."
        confirmLabel="Record bank transfer"
        loading={busy}
        confirmDisabled={receivedOn === null}
        reason={{
          label: "Bank reference",
          description: "As it shows on the bank statement. Kept in the audit log with your name.",
          minLength: 1,
        }}
        onConfirm={({ reason }) => {
          if (!pending || receivedOn === null) return;
          const { row, key } = pending;
          run(
            () =>
              recordBankTransferResultAction(row.id, {
                reference: reason,
                receivedOn,
                idempotencyKey: key,
              }),
            "Record bank transfer",
            `Recorded the ${row.amount} bank transfer from ${row.winner}`,
          );
        }}
      >
        {pending?.kind === "record" ? (
          <>
            {failureNotice("record")}
            <HeldPaymentFacts row={pending.row} />
            <Field label="Day it arrived">
              <DateInput value={receivedOn} onValueChange={setReceivedOn} max={today} />
            </Field>
          </>
        ) : null}
      </ConfirmActionDialog>
      <ConfirmActionDialog
        open={pending?.kind === "refund"}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title={pending ? `Refund ${pending.row.refundAmount} to ${pending.row.winner}?` : "Refund"}
        description="The winning payment is refunded and the lot does not settle. A refund cannot be undone."
        confirmLabel={pending ? `Refund ${pending.row.refundAmount}` : "Refund"}
        tone="danger"
        loading={busy}
        reason={{
          label: "Reason for the refund",
          description: "Kept in the audit log with your name.",
          minLength: ADMIN_REFUND_BUYER_REASON_MIN,
        }}
        onConfirm={({ reason }) => {
          if (!pending) return;
          const { row, key } = pending;
          run(
            () => refundManualReviewPaymentResultAction(row.id, { reason, idempotencyKey: key }),
            `Refund ${row.refundAmount}`,
            `Refunded ${row.refundAmount} to ${row.winner}`,
          );
        }}
      >
        {pending?.kind === "refund" ? (
          <>
            {failureNotice("refund")}
            <HeldPaymentFacts row={pending.row} />
          </>
        ) : null}
      </ConfirmActionDialog>
      {stepUp.dialog}
    </>
  );

  return {
    actionsFor,
    release: (row: ManualReviewStaffRow) => open("release", row),
    recordTransfer: (row: ManualReviewStaffRow) => open("record", row),
    refund: (row: ManualReviewStaffRow) => open("refund", row),
    dialogs,
  };
}
