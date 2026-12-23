"use client";

import {
  type ApproveBankRefundInput,
  type RecordBankRefundInput,
  type RequestBankRefundInput,
  approveBankRefundResultAction,
  lookUpBankRefundResultAction,
  recordBankRefundResultAction,
  requestBankRefundResultAction,
} from "@/lib/actions/admin/admin-bank-refunds";
import {
  BANK_REFUND_COPY,
  approveFacts,
  approveTitle,
  destinationLabel,
} from "@/lib/admin/finance/bank-refunds.vm";
import { useAdminStepUp } from "@/lib/auth/step-up/staff-step-up.client";
import type { ActionResult } from "@/lib/forms/form-result";
import { notify } from "@/lib/ui/notify";
import {
  ChoiceFieldset,
  ChoiceRow,
  ConfirmActionDialog,
  DateInput,
  Field,
  KeyValueList,
  MoneyInput,
  Notice,
  StaffButton,
  StaffRadio,
  StaffRadioGroup,
  TextInput,
  formatStaffMoney,
} from "@auction/staff-ui";
import type { DirectBankRefundDto, EligibleBankRefundDto } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";

/** The server actions; the fixture page passes stand-ins so nothing reaches the API. */
export type BankRefundActions = {
  lookUp: (paymentId: string) => Promise<ActionResult<EligibleBankRefundDto>>;
  request: (input: RequestBankRefundInput) => Promise<ActionResult<DirectBankRefundDto>>;
  approve: (input: ApproveBankRefundInput) => Promise<ActionResult<DirectBankRefundDto>>;
  record: (input: RecordBankRefundInput) => Promise<ActionResult<DirectBankRefundDto>>;
};

export const REAL_BANK_REFUND_ACTIONS: BankRefundActions = {
  lookUp: lookUpBankRefundResultAction,
  request: requestBankRefundResultAction,
  approve: approveBankRefundResultAction,
  record: recordBankRefundResultAction,
};

/** One Idempotency-Key per time a dialog opens, so a double submit repeats one request. */
function useDialogKey(open: boolean) {
  const key = useRef("");
  useEffect(() => {
    if (open) key.current = crypto.randomUUID();
  }, [open]);
  return key;
}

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
 * Asks for a bank refund. The person names the payment; the account is read from the payment's
 * sending account on record and shown read-only, so there is no field to type an account into.
 */
export function BankRefundRequestDialog({
  open,
  onOpenChange,
  actions,
  start,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actions: BankRefundActions;
  /** The fixture page opens the form already looked up. */
  start?: RequestDialogStart;
}) {
  const router = useRouter();
  const stepUp = useAdminStepUp();
  const key = useDialogKey(open);
  const radioName = useId();
  const [paymentId, setPaymentId] = useState(start?.paymentId ?? "");
  const [lookup, setLookup] = useState<Lookup>(
    start ? { state: "ready", eligible: start.eligible } : { state: "idle" },
  );
  const firstRequestable = start?.eligible.creditNotes.find((note) => note.requestable);
  const [creditNoteId, setCreditNoteId] = useState(firstRequestable?.documentId ?? "");
  const [amount, setAmount] = useState<number | null>(firstRequestable?.refundablePence ?? null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  useEffect(() => {
    if (open || start) return;
    setPaymentId("");
    setLookup({ state: "idle" });
    setCreditNoteId("");
    setAmount(null);
    setFailure(null);
  }, [open, start]);

  const lookUp = () => {
    setFailure(null);
    setLookup({ state: "loading" });
    startTransition(async () => {
      const result = await actions.lookUp(paymentId);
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
  };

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
        <Field
          label={BANK_REFUND_COPY.paymentLabel}
          description={BANK_REFUND_COPY.paymentHelp}
          error={lookup.state === "failed" ? lookup.message : null}
        >
          <div className="flex items-start gap-2">
            <TextInput
              value={paymentId}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              onChange={(event) => {
                setPaymentId(event.target.value);
                if (lookup.state !== "idle") setLookup({ state: "idle" });
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (paymentId.trim() && !busy) lookUp();
              }}
            />
            <StaffButton
              variant="secondary"
              loading={lookup.state === "loading"}
              disabled={!paymentId.trim() || busy}
              onClick={lookUp}
            >
              {BANK_REFUND_COPY.lookUp}
            </StaffButton>
          </div>
        </Field>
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
                items={[{ label: "Refund to", value: destinationLabel(eligible.destination) }]}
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
  const [busy, startTransition] = useTransition();

  useEffect(() => {
    if (refund === null) setFailure(null);
  }, [refund]);

  const confirm = () => {
    if (!refund) return;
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
