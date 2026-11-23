"use client";

import { keepStepUpDraft, takeStepUpDraft } from "@/components/step-up-reauth.client";
import { useAdminAction } from "@/components/use-admin-action.client";
import { requestOrderRefund } from "@/server/application/admin-operations-actions.server";
import {
  REFUND_REASON_OPTIONS,
  frameRefundWithPrint,
  refundSuccessMessage,
  refundTargetOptions,
  refundableRemainingPence,
} from "@/server/domain/order-detail.vm";
import { orderNumber } from "@/server/domain/order-list.vm";
import {
  ADMIN_REFUND_NOTE_MAX_LENGTH,
  type AdminOrderDetail,
  type AdminRefundReason,
} from "@auction/shop-contracts";
import {
  EntityPicker,
  EnumSelect,
  Field,
  FormErrorSummary,
  MoneyInput,
  Notice,
  StaffButton,
  StaffDialog,
  TextArea,
  formatGbp,
} from "@auction/staff-ui";
import { useEffect, useRef, useState } from "react";

type Errors = Partial<Record<"amount" | "reason", string>>;

/** What a refund kept for the return from signing in again: the form, never a request. */
export type RefundDraft = {
  target: string;
  amountPence: number | null;
  reason: AdminRefundReason | null;
  note: string;
};

function refundDraftKey(orderId: string): string {
  return `refund:${orderId}`;
}

/** A kept draft read back from storage, checked field by field, or null. */
export function parseRefundDraft(
  raw: unknown,
  reasons: readonly AdminRefundReason[],
): RefundDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const draft = raw as Record<string, unknown>;
  const amount = draft.amountPence;
  const reason = draft.reason;
  return {
    target: typeof draft.target === "string" ? draft.target : "",
    amountPence:
      typeof amount === "number" && Number.isInteger(amount) && amount > 0 ? amount : null,
    reason:
      typeof reason === "string" && (reasons as readonly string[]).includes(reason)
        ? (reason as AdminRefundReason)
        : null,
    note: typeof draft.note === "string" ? draft.note.slice(0, ADMIN_REFUND_NOTE_MAX_LENGTH) : "",
  };
}

/** Validates the refund before anything is sent; amounts are pence, shown as pounds. */
export function validateRefund(input: {
  amountPence: number | null;
  amountText: boolean;
  reason: AdminRefundReason | null;
  remainingPence: number;
}): Errors {
  const errors: Errors = {};
  if (input.amountPence === null) {
    errors.amount = input.amountText
      ? "Enter an amount in pounds, like 25 or 25.50."
      : "Enter how much to refund.";
  } else if (input.amountPence < 1) {
    errors.amount = "Enter an amount of at least £0.01.";
  } else if (input.amountPence > input.remainingPence) {
    errors.amount = `At most ${formatGbp(input.remainingPence)} can still be refunded.`;
  }
  if (!input.reason) errors.reason = "Choose why you are refunding.";
  return errors;
}

/**
 * Says what a print's refund really sends before it is confirmed: the item, its frame and the
 * total, so the amount the customer gets is never a surprise.
 */
export function RefundWithFrameNote({
  itemPence,
  framePence,
  frameMade,
}: {
  itemPence: number;
  framePence: number;
  frameMade: boolean;
}) {
  return (
    <Notice tone="info" title="This also refunds the frame">
      {`${formatGbp(itemPence)} for this item and ${formatGbp(framePence)} for its frame, ${formatGbp(
        itemPence + framePence,
      )} in all. ${frameMade ? "The frame has already been made; it goes back with the print." : "The frame is not made."}`}
    </Notice>
  );
}

/**
 * Refund in pounds, with a reason. Pick the whole order or one item; the most that can still be
 * refunded is shown and checked as you type. The button repeats the amount, and the payment
 * provider is only asked once the form is valid.
 */
export function RefundDialog({
  detail,
  open,
  onOpenChange,
}: {
  detail: AdminOrderDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const amountRef = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<string>("");
  const [amountPence, setAmountPence] = useState<number | null>(null);
  const [amountTyped, setAmountTyped] = useState(false);
  const [reason, setReason] = useState<AdminRefundReason | null>(null);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [submits, setSubmits] = useState(0);
  const [restored, setRestored] = useState(false);
  const submitted = submits > 0;
  // Signing in again leaves the page; what was typed is kept for the return, never sent.
  const action = useAdminAction({
    keepDraft: () =>
      keepStepUpDraft(refundDraftKey(detail.orderId), {
        target,
        amountPence,
        reason,
        note,
      } satisfies RefundDraft),
  });

  // Back from signing in again: the refund is put back as it was, for the person to check and
  // send themselves. It is never sent by itself.
  const orderId = detail.orderId;
  useEffect(() => {
    const draft = parseRefundDraft(
      takeStepUpDraft(refundDraftKey(orderId)),
      REFUND_REASON_OPTIONS.map((option) => option.value),
    );
    if (!draft) return;
    setTarget(draft.target);
    setAmountPence(draft.amountPence);
    setAmountTyped(draft.amountPence !== null);
    setReason(draft.reason);
    setNote(draft.note);
    setRestored(true);
    onOpenChangeRef.current(true);
  }, [orderId]);

  const lineId = target || null;
  const remaining = refundableRemainingPence(detail, lineId);
  const printLine = lineId
    ? detail.lines.find((candidate) => candidate.orderLineId === lineId)
    : undefined;
  // A print refunded in full takes the frame sold with it; the dialog says so before it is sent.
  const withFrame =
    printLine && amountPence !== null
      ? frameRefundWithPrint(detail, printLine, amountPence)
      : { framePence: 0, frameMade: false };
  const refundTotal = (amountPence ?? 0) + withFrame.framePence;
  const live = submitted
    ? validateRefund({ amountPence, amountText: amountTyped, reason, remainingPence: remaining })
    : errors;

  const reset = () => {
    setTarget("");
    setAmountPence(null);
    setAmountTyped(false);
    setReason(null);
    setNote("");
    setErrors({});
    setSubmits(0);
    setRestored(false);
  };

  const submit = async () => {
    setSubmits((count) => count + 1);
    setRestored(false);
    const next = validateRefund({
      amountPence,
      amountText: amountTyped,
      reason,
      remainingPence: remaining,
    });
    setErrors(next);
    if (Object.keys(next).length > 0 || amountPence === null || !reason) return;
    const ok = await action.run(
      () =>
        requestOrderRefund({
          orderId: detail.orderId,
          amountPence,
          ...(lineId ? { orderLineId: lineId } : {}),
          reason,
          ...(note.trim() ? { note: note.trim() } : {}),
          idempotencyKey: action.idempotencyKey,
        }),
      (data) => refundSuccessMessage(amountPence, data.framingRefundPence ?? 0),
      `refund ${formatGbp(refundTotal)}`,
    );
    if (ok) {
      reset();
      onOpenChange(false);
    }
  };

  const summaryErrors = submitted
    ? Object.entries(live).map(([field, message]) => ({
        fieldId: `refund-${field}`,
        message: message ?? "",
      }))
    : [];

  return (
    <>
      <StaffDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) reset();
          onOpenChange(next);
        }}
        size="md"
        // Most refunds are for the whole order, so the cursor starts on the amount.
        initialFocusRef={amountRef}
        title={`Refund order ${orderNumber(detail.orderId, detail.reference)}`}
        description="The payment provider returns the money to the card the customer paid with. A refund cannot be undone once it has been processed."
        footer={
          <>
            <StaffButton
              variant="secondary"
              onClick={() => onOpenChange(false)}
              disabled={action.pending}
            >
              Cancel
            </StaffButton>
            <StaffButton variant="danger" type="submit" form="refund-form" loading={action.pending}>
              {amountPence ? `Refund ${formatGbp(refundTotal)}` : "Refund"}
            </StaffButton>
          </>
        }
      >
        <form
          id="refund-form"
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <FormErrorSummary
            errors={summaryErrors.length > 1 ? summaryErrors : []}
            focusKey={submits}
          />
          {action.error}
          {restored ? (
            <Notice tone="info" title="Your refund is as you left it">
              Nothing has been sent. Check it, then refund again.
            </Notice>
          ) : null}
          <Field label="Refund" description="The whole order, or one item on it.">
            <EntityPicker
              value={target}
              onValueChange={(option) => setTarget(option?.id ?? "")}
              options={refundTargetOptions(detail)}
              searchPlaceholder="Search items…"
            />
          </Field>
          <Field
            id="refund-amount"
            label="Amount"
            description={`Up to ${formatGbp(remaining)} can still be refunded.`}
            error={live.amount}
          >
            <div className="flex items-center gap-2">
              <MoneyInput
                ref={amountRef}
                value={amountPence}
                onValueChange={(pence) => setAmountPence(pence)}
                onInput={(event) => setAmountTyped(Boolean(event.currentTarget.value.trim()))}
                placeholder="0.00"
                boxClassName="max-w-48"
              />
              <StaffButton
                variant="secondary"
                size="sm"
                disabled={remaining === 0}
                onClick={() => {
                  setAmountPence(remaining);
                  setAmountTyped(true);
                }}
              >
                Use {formatGbp(remaining)}
              </StaffButton>
            </div>
          </Field>
          {withFrame.framePence > 0 && amountPence !== null ? (
            <RefundWithFrameNote
              itemPence={amountPence}
              framePence={withFrame.framePence}
              frameMade={withFrame.frameMade}
            />
          ) : null}
          <Field id="refund-reason" label="Reason" error={live.reason}>
            <EnumSelect
              value={reason}
              onValueChange={setReason}
              options={REFUND_REASON_OPTIONS}
              placeholder="Choose a reason"
            />
          </Field>
          <Field
            label="Note for the record"
            optional
            description="Visible to staff on the order's activity, not to the customer."
          >
            <TextArea
              rows={2}
              maxLength={ADMIN_REFUND_NOTE_MAX_LENGTH}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        </form>
      </StaffDialog>
      {action.stepUpDialog}
    </>
  );
}
