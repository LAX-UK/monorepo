"use client";

import {
  type BankRefundActions,
  type BankRefundPayment,
  useDialogKey,
} from "@/components/admin/finance/bank-refund-actions";
import { BANK_REFUND_COPY, destinationLabel } from "@/lib/admin/finance/bank-refunds.vm";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import { notify } from "@/lib/ui/notify";
import {
  ChoiceFieldset,
  ChoiceRow,
  ConfirmActionDialog,
  Field,
  KeyValueList,
  MoneyInput,
  Notice,
  StaffRadio,
  StaffRadioGroup,
  formatStaffMoney,
} from "@auction/staff-ui";
import type { EligibleBankRefundDto } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";

type Lookup =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "ready"; eligible: EligibleBankRefundDto };

export type RequestDialogStart = {
  paymentId: string;
  eligible: EligibleBankRefundDto;
};

/**
 * Asks for a bank refund, started from a payment: there is no payment ID to paste. What the payment
 * can give back and the sending account on record are read when the dialog opens; the account is
 * shown read-only (sort code and last four, and who recorded it), so there is no field to type an
 * account into.
 */
export function BankRefundRequestDialog({
  payment,
  onOpenChange,
  actions,
  start,
}: {
  /** The payment to refund; null keeps the dialog closed. */
  payment: BankRefundPayment | null;
  onOpenChange: (open: boolean) => void;
  actions: BankRefundActions;
  /** The fixture page opens the form already looked up. */
  start?: RequestDialogStart;
}) {
  const open = payment !== null || start !== undefined;
  const router = useRouter();
  const stepUp = useAdminStepUp();
  const key = useDialogKey(open);
  const radioName = useId();
  const paymentId = payment?.id ?? start?.paymentId ?? null;
  const firstRequestable = start?.eligible.creditNotes.find((note) => note.requestable);
  const [lookup, setLookup] = useState<Lookup>(
    start ? { state: "ready", eligible: start.eligible } : { state: "idle" },
  );
  const [creditNoteId, setCreditNoteId] = useState(firstRequestable?.documentId ?? "");
  const [amount, setAmount] = useState<number | null>(firstRequestable?.refundablePence ?? null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  // Opening the dialog reads the payment; closing it clears what was read.
  useEffect(() => {
    if (start) return;
    if (paymentId === null) {
      setLookup({ state: "idle" });
      setCreditNoteId("");
      setAmount(null);
      setFailure(null);
      return;
    }
    let current = true;
    setLookup({ state: "loading" });
    void actions.lookUp(paymentId).then((result) => {
      if (!current) return;
      if (!result.ok || !result.data) {
        setLookup({
          state: "failed",
          message: result.ok ? "That payment could not be found." : result.error,
        });
        return;
      }
      const eligible = result.data;
      const first = eligible.creditNotes.find((note) => note.requestable);
      setCreditNoteId(first?.documentId ?? "");
      setAmount(first?.refundablePence ?? null);
      setLookup({ state: "ready", eligible });
    });
    return () => {
      current = false;
    };
  }, [paymentId, start, actions]);

  const eligible = lookup.state === "ready" ? lookup.eligible : null;
  const note = eligible?.creditNotes.find((candidate) => candidate.documentId === creditNoteId);
  const amountError =
    note && amount !== null && amount > note.refundablePence
      ? `That is more than the ${formatStaffMoney(note.refundablePence)} still to give back.`
      : null;
  const ready =
    eligible?.destination != null &&
    note?.requestable === true &&
    amount !== null &&
    amount > 0 &&
    amountError === null;

  const confirm = ({ reason }: { reason: string }) => {
    if (!ready || !eligible || !note || amount === null) return;
    setFailure(null);
    startTransition(async () => {
      const result = await actions.request({
        paymentId: eligible.paymentId,
        creditNoteDocumentId: note.documentId,
        amountPence: amount,
        reason,
        idempotencyKey: key.current,
      });
      if (result.ok) {
        onOpenChange(false);
        notify.success(BANK_REFUND_COPY.requestSuccess);
        router.refresh();
        return;
      }
      if (stepUp.handle(result, "ask for a bank refund")) {
        onOpenChange(false);
        return;
      }
      setFailure(result.error);
    });
  };

  return (
    <>
      <ConfirmActionDialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !busy) onOpenChange(false);
        }}
        title={BANK_REFUND_COPY.requestTitle}
        description={BANK_REFUND_COPY.requestDescription}
        confirmLabel={
          ready && amount !== null
            ? `Request ${formatStaffMoney(amount)} refund`
            : BANK_REFUND_COPY.requestLabel
        }
        loading={busy && lookup.state === "ready"}
        confirmDisabled={!ready}
        onConfirm={confirm}
        reason={{
          label: BANK_REFUND_COPY.reasonLabel,
          description: BANK_REFUND_COPY.reasonHelp,
          minLength: 10,
          maxLength: 1000,
          placeholder: BANK_REFUND_COPY.reasonPlaceholder,
        }}
      >
        {payment ? <p className="text-staff-sm text-staff-muted">{payment.title}</p> : null}
        {lookup.state === "loading" ? (
          <output className="text-staff-sm text-staff-muted">{BANK_REFUND_COPY.lookingUp}</output>
        ) : null}
        {lookup.state === "failed" ? (
          <Notice tone="danger" alert title="This payment could not be read">
            {lookup.message}
          </Notice>
        ) : null}
        {eligible?.refusal ? (
          <Notice tone="warning" alert title="This payment cannot be refunded by bank">
            {eligible.refusal}
          </Notice>
        ) : null}
        {eligible && !eligible.refusal && eligible.creditNotes.length === 0 ? (
          <Notice tone="warning" title="No credit note to refund against">
            {BANK_REFUND_COPY.noCreditNotes}
          </Notice>
        ) : null}
        {eligible?.destination ? (
          <div className="flex flex-col gap-1">
            <div className="rounded-staff-lg border border-staff-line px-3 py-1">
              <KeyValueList
                items={[
                  { label: "Refund to", value: destinationLabel(eligible.destination) },
                  ...(eligible.sourceRecordedBy
                    ? [
                        {
                          label: BANK_REFUND_COPY.recordedByLabel,
                          value: eligible.sourceRecordedBy.name,
                        },
                      ]
                    : []),
                  {
                    label: BANK_REFUND_COPY.paymentLeftLabel,
                    value: formatStaffMoney(eligible.paymentRefundablePence),
                    numeric: true,
                  },
                ]}
              />
            </div>
            <p className="text-staff-xs text-staff-muted">{BANK_REFUND_COPY.destinationNote}</p>
          </div>
        ) : null}
        {eligible && eligible.creditNotes.length > 0 ? (
          <ChoiceFieldset legend="Credit note" disabled={busy}>
            <StaffRadioGroup
              name={radioName}
              value={creditNoteId}
              onValueChange={(value) => {
                setCreditNoteId(value);
                const next = eligible.creditNotes.find((c) => c.documentId === value);
                setAmount(next?.requestable ? next.refundablePence : null);
              }}
            >
              {eligible.creditNotes.map((candidate) => (
                <ChoiceRow
                  key={candidate.documentId}
                  htmlFor={`${radioName}-${candidate.documentId}`}
                  label={`${candidate.reference} · ${formatStaffMoney(candidate.refundablePence)} to give back`}
                  disabled={!candidate.requestable}
                  {...(candidate.refusal ? { disabledReason: candidate.refusal } : {})}
                  control={
                    <StaffRadio
                      id={`${radioName}-${candidate.documentId}`}
                      value={candidate.documentId}
                      disabled={!candidate.requestable}
                    />
                  }
                />
              ))}
            </StaffRadioGroup>
          </ChoiceFieldset>
        ) : null}
        {note?.requestable ? (
          <Field label={BANK_REFUND_COPY.amountLabel} error={amountError}>
            <MoneyInput value={amount} onValueChange={setAmount} disabled={busy} />
          </Field>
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
