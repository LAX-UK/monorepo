"use client";

import {
  type BankRefundActions,
  useDialogKey,
} from "@/components/admin/finance/bank-refund-actions";
import {
  BANK_REFUND_COPY,
  approveFacts,
  approveFailureMessage,
  approveTitle,
  destinationLabel,
  isFinalRefusal,
} from "@/lib/admin/finance/bank-refunds.vm";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import { notify } from "@/lib/ui/notify";
import {
  ConfirmActionDialog,
  DateInput,
  Field,
  KeyValueList,
  Notice,
  formatStaffMoney,
} from "@auction/staff-ui";
import type { DirectBankRefundDto } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

/** The approve, withdraw and record dialogs of Finance › Bank refunds, each behind "Confirm it's you". */

/** Takes a mistaken request back, with a reason, so its credit note is free to be asked for again. */
export function BankRefundWithdrawDialog({
  refund,
  onOpenChange,
  actions,
}: {
  refund: DirectBankRefundDto | null;
  onOpenChange: (open: boolean) => void;
  actions: BankRefundActions;
}) {
  const router = useRouter();
  const stepUp = useAdminStepUp();
  const key = useDialogKey(refund !== null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  useEffect(() => {
    if (refund === null) setFailure(null);
  }, [refund]);

  const confirm = ({ reason }: { reason: string }) => {
    if (!refund) return;
    setFailure(null);
    startTransition(async () => {
      const result = await actions.withdraw({
        refundId: refund.id,
        reason,
        idempotencyKey: key.current,
      });
      if (result.ok) {
        onOpenChange(false);
        notify.success(BANK_REFUND_COPY.withdrawSuccess);
        router.refresh();
        return;
      }
      if (stepUp.handle(result, "withdraw a bank refund")) {
        onOpenChange(false);
        return;
      }
      setFailure(result.error);
    });
  };

  return (
    <>
      <ConfirmActionDialog
        open={refund !== null}
        onOpenChange={(next) => {
          if (!next && !busy) onOpenChange(false);
        }}
        title={BANK_REFUND_COPY.withdrawTitle}
        description={BANK_REFUND_COPY.withdrawDescription}
        confirmLabel={BANK_REFUND_COPY.withdrawConfirmLabel}
        tone="danger"
        loading={busy}
        onConfirm={confirm}
        reason={{
          label: BANK_REFUND_COPY.withdrawReasonLabel,
          description: BANK_REFUND_COPY.withdrawReasonHelp,
          minLength: 10,
          maxLength: 1000,
        }}
      >
        {refund ? (
          <div className="rounded-staff-lg border border-staff-line px-3 py-1">
            <KeyValueList
              items={[
                { label: "Amount", value: formatStaffMoney(refund.amountPence), numeric: true },
                { label: "Refund to", value: destinationLabel(refund.destination) },
                { label: "Credit note", value: refund.creditNoteReference },
                { label: "Asked by", value: refund.requestedBy.name },
              ]}
            />
          </div>
        ) : null}
        {failure ? (
          <Notice tone="danger" alert title={BANK_REFUND_COPY.failureTitle}>
            {failure}
          </Notice>
        ) : null}
      </ConfirmActionDialog>
      {stepUp.dialog}
    </>
  );
}

/**
 * The second person's approval. It names the amount, the locked account, who asked and why. When
 * the API refuses (the same person asked, or someone else approved first) its sentence stays in
 * the dialog in an alert.
 */
export function BankRefundApproveDialog({
  refund,
  onOpenChange,
  actions,
  initialFailure = null,
}: {
  refund: DirectBankRefundDto | null;
  onOpenChange: (open: boolean) => void;
  actions: BankRefundActions;
  initialFailure?: string | null;
}) {
  const router = useRouter();
  const stepUp = useAdminStepUp();
  const key = useDialogKey(refund !== null);
  const [failure, setFailure] = useState<string | null>(initialFailure);
  // A refusal the record gave (not the same person, someone else approved, no longer waiting) is
  // final: asking again cannot change it, so Approve stays off. A failure that may pass (the
  // network, the server, a 429 rate limit) leaves it on for another try.
  const [refused, setRefused] = useState(initialFailure !== null);
  const [busy, startTransition] = useTransition();

  useEffect(() => {
    if (refund === null) {
      setFailure(null);
      setRefused(false);
    }
  }, [refund]);

  const confirm = () => {
    if (!refund || refused) return;
    setFailure(null);
    startTransition(async () => {
      const result = await actions.approve({ refundId: refund.id, idempotencyKey: key.current });
      if (result.ok) {
        onOpenChange(false);
        notify.success(BANK_REFUND_COPY.approveSuccess);
        router.refresh();
        return;
      }
      if (stepUp.handle(result, "approve a bank refund")) {
        onOpenChange(false);
        return;
      }
      setFailure(approveFailureMessage(result));
      setRefused(isFinalRefusal(result.status));
    });
  };

  return (
    <>
      <ConfirmActionDialog
        open={refund !== null}
        onOpenChange={(next) => {
          if (!next && !busy) onOpenChange(false);
        }}
        confirmDisabled={refused}
        title={refund ? approveTitle(refund) : "Approve a bank refund?"}
        description="The money is paid from the bank to the account it came from. You cannot approve a refund you asked for."
        confirmLabel={refund ? `Approve ${formatStaffMoney(refund.amountPence)}` : "Approve"}
        loading={busy}
        onConfirm={confirm}
      >
        {refund ? (
          <div className="rounded-staff-lg border border-staff-line px-3 py-1">
            <KeyValueList items={approveFacts(refund)} />
          </div>
        ) : null}
        {failure ? (
          <Notice tone="danger" alert title="This refund was not approved">
            {failure}
          </Notice>
        ) : null}
      </ConfirmActionDialog>
      {stepUp.dialog}
    </>
  );
}

/** Records the day the money left the bank; Books follows from that. */
export function BankRefundRecordDialog({
  refund,
  onOpenChange,
  actions,
}: {
  refund: DirectBankRefundDto | null;
  onOpenChange: (open: boolean) => void;
  actions: BankRefundActions;
}) {
  const router = useRouter();
  const stepUp = useAdminStepUp();
  const key = useDialogKey(refund !== null);
  const [paidOn, setPaidOn] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  useEffect(() => {
    if (refund === null) {
      setPaidOn(null);
      setFailure(null);
    }
  }, [refund]);

  const confirm = () => {
    if (!refund) return;
    if (!paidOn) {
      setFailure(BANK_REFUND_COPY.paidOnMissing);
      return;
    }
    setFailure(null);
    startTransition(async () => {
      const result = await actions.record({
        refundId: refund.id,
        paidOn,
        idempotencyKey: key.current,
      });
      if (result.ok) {
        onOpenChange(false);
        notify.success(BANK_REFUND_COPY.recordSuccess);
        router.refresh();
        return;
      }
      if (stepUp.handle(result, "record a bank refund")) {
        onOpenChange(false);
        return;
      }
      setFailure(result.error);
    });
  };

  return (
    <>
      <ConfirmActionDialog
        open={refund !== null}
        onOpenChange={(next) => {
          if (!next && !busy) onOpenChange(false);
        }}
        title={BANK_REFUND_COPY.recordTitle}
        description={BANK_REFUND_COPY.recordDescription}
        confirmLabel={refund ? `Record ${formatStaffMoney(refund.amountPence)}` : "Record"}
        loading={busy}
        onConfirm={confirm}
      >
        {refund ? (
          <div className="rounded-staff-lg border border-staff-line px-3 py-1">
            <KeyValueList
              items={[
                { label: "Amount", value: formatStaffMoney(refund.amountPence), numeric: true },
                { label: "Refund to", value: destinationLabel(refund.destination) },
                { label: "Credit note", value: refund.creditNoteReference },
              ]}
            />
          </div>
        ) : null}
        <Field label={BANK_REFUND_COPY.paidOnLabel}>
          <DateInput value={paidOn} onValueChange={setPaidOn} disabled={busy} />
        </Field>
        {failure ? (
          <Notice tone="danger" alert title={BANK_REFUND_COPY.failureTitle}>
            {failure}
          </Notice>
        ) : null}
      </ConfirmActionDialog>
      {stepUp.dialog}
    </>
  );
}
