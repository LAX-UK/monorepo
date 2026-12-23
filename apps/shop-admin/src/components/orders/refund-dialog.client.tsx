"use client";

import { keepStepUpDraft, takeStepUpDraft } from "@/components/step-up-reauth.client";
import { useAdminAction } from "@/components/use-admin-action.client";
import { requestOrderRefund } from "@/server/application/admin-operations-actions.server";
import {
  GALLERY_PAYMENT_OPTIONS,
  checkGalleryPaymentFields,
  galleryReferenceLabel,
} from "@/server/domain/gallery-sale.vm";
import {
  DELIVERY_REFUND_TARGET,
  REFUND_REASON_OPTIONS,
  frameRefundWithPrint,
  refundPurposeMissing,
  refundSuccessMessage,
  refundTargetOptions,
  refundTargetRemainingPence,
} from "@/server/domain/order-detail.vm";
import { orderNumber } from "@/server/domain/order-list.vm";
import {
  ADMIN_GALLERY_PAYMENT_METHODS,
  ADMIN_REFUND_NOTE_MAX_LENGTH,
  type AdminGalleryPaymentMethod,
  type AdminGalleryRefund,
  type AdminOrderDetail,
  type AdminRefundReason,
  REFUND_PURPOSE_REQUIRED_MESSAGE,
  deliveryRefundCapMessage,
} from "@auction/shop-contracts";
import {
  ChoiceFieldset,
  ChoiceRow,
  EntityPicker,
  EnumSelect,
  Field,
  FormErrorSummary,
  MoneyInput,
  Notice,
  StaffButton,
  StaffDialog,
  StaffRadio,
  StaffRadioGroup,
  TextArea,
  TextInput,
  formatGbp,
} from "@auction/staff-ui";
import { useEffect, useRef, useState } from "react";

type Errors = Partial<
  Record<"target" | "amount" | "reason" | "gallery-method" | "gallery-reference", string>
>;

/** What a refund kept for the return from signing in again: the form, never a request. */
export type RefundDraft = {
  target: string;
  amountPence: number | null;
  reason: AdminRefundReason | null;
  note: string;
  /** A gallery sale's only: how the gallery paid the buyer back, and its reference. */
  galleryMethod?: AdminGalleryPaymentMethod;
  galleryReference?: string;
};

/** A gallery sale: paid, and so refunded, at the gallery rather than through Stripe. */
export function isGallerySale(detail: Pick<AdminOrderDetail, "salesChannel">): boolean {
  return detail.salesChannel === "gallery";
}

export type GalleryRefundErrors = { method?: string | undefined; reference?: string | undefined };

/**
 * How the gallery paid a gallery sale's buyer back, checked with the gallery payment rules (the
 * ones shop-api applies) and built into the request's `galleryRefund`. Cash has no reference.
 */
export function checkGalleryRefund(input: {
  method: AdminGalleryPaymentMethod | null;
  reference: string;
}): { ok: true; galleryRefund: AdminGalleryRefund } | { ok: false; errors: GalleryRefundErrors } {
  const checked = checkGalleryPaymentFields({
    paymentMethod: input.method,
    paymentReference: input.reference,
  });
  if (checked.ok) {
    return {
      ok: true,
      galleryRefund: checked.paymentReference
        ? { method: checked.paymentMethod, reference: checked.paymentReference }
        : { method: checked.paymentMethod },
    };
  }
  const errors: GalleryRefundErrors = {};
  if (checked.errors.paymentMethod) errors.method = "Choose how the gallery refunded the buyer.";
  if (checked.errors.paymentReference) {
    const label = (galleryReferenceLabel(input.method) ?? "reference").toLowerCase();
    errors.reference = input.reference.trim()
      ? checked.errors.paymentReference
      : `Enter the refund's ${label}, so finance can match it.`;
  }
  return { ok: false, errors };
}

/**
 * The gallery refund's questions: how the gallery paid the buyer back and, for the card terminal
 * or a bank transfer, the refund's receipt number or transfer reference.
 */
export function GalleryRefundFields({
  idPrefix,
  method,
  reference,
  errors,
  onMethodChange,
  onReferenceChange,
}: {
  /** The method's group takes `${idPrefix}-method`, the reference `${idPrefix}-reference`. */
  idPrefix: string;
  method: AdminGalleryPaymentMethod | null;
  reference: string;
  errors: GalleryRefundErrors;
  onMethodChange: (method: AdminGalleryPaymentMethod) => void;
  onReferenceChange: (reference: string) => void;
}) {
  const methodId = `${idPrefix}-method`;
  const referenceLabel = galleryReferenceLabel(method);
  return (
    <>
      <ChoiceFieldset
        legend="How did the gallery refund the buyer?"
        id={methodId}
        error={errors.method}
      >
        <StaffRadioGroup
          aria-label="How did the gallery refund the buyer?"
          value={method ?? ""}
          onValueChange={(value) => onMethodChange(value as AdminGalleryPaymentMethod)}
        >
          {GALLERY_PAYMENT_OPTIONS.map((option) => (
            <ChoiceRow
              key={option.value}
              htmlFor={`${methodId}-${option.value}`}
              control={<StaffRadio id={`${methodId}-${option.value}`} value={option.value} />}
              label={option.label}
            />
          ))}
        </StaffRadioGroup>
      </ChoiceFieldset>
      {referenceLabel ? (
        <Field
          label={referenceLabel}
          description="The refund's own, as printed on the terminal receipt or the bank statement, so finance can match it."
          id={`${idPrefix}-reference`}
          error={errors.reference}
        >
          <TextInput
            value={reference}
            onChange={(event) => onReferenceChange(event.currentTarget.value)}
            autoComplete="off"
          />
        </Field>
      ) : null}
    </>
  );
}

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
    ...(typeof draft.galleryMethod === "string" &&
    (ADMIN_GALLERY_PAYMENT_METHODS as readonly string[]).includes(draft.galleryMethod)
      ? { galleryMethod: draft.galleryMethod as AdminGalleryPaymentMethod }
      : {}),
    ...(typeof draft.galleryReference === "string" && draft.galleryReference
      ? { galleryReference: draft.galleryReference.slice(0, 200) }
      : {}),
  };
}

/** The toast once a gallery refund is recorded: settled at once, as the gallery has paid it. */
export function galleryRefundSuccessMessage(amountPence: number, framePence = 0): string {
  return framePence > 0
    ? `Refund of ${formatGbp(amountPence + framePence)} recorded as paid at the gallery: ${formatGbp(amountPence)} for the item and ${formatGbp(framePence)} for its frame`
    : `Refund of ${formatGbp(amountPence)} recorded as paid at the gallery`;
}

/** Validates the refund before anything is sent; amounts are pence, shown as pounds. */
export function validateRefund(input: {
  /** The dialog's choice: "" for the whole order, "delivery", or an item's line id. */
  target?: string;
  amountPence: number | null;
  amountText: boolean;
  reason: AdminRefundReason | null;
  remainingPence: number;
}): Errors {
  const errors: Errors = {};
  const delivery = input.target === DELIVERY_REFUND_TARGET;
  if (input.amountPence === null) {
    errors.amount = input.amountText
      ? "Enter an amount in pounds, like 25 or 25.50."
      : "Enter how much to refund.";
  } else if (input.amountPence < 1) {
    errors.amount = "Enter an amount of at least £0.01.";
  } else if (input.amountPence > input.remainingPence) {
    errors.amount = delivery
      ? deliveryRefundCapMessage(formatGbp(input.remainingPence))
      : `At most ${formatGbp(input.remainingPence)} can still be refunded.`;
  }
  // Part of an order has to say what it is for: an item, Delivery, or the reason Goodwill.
  if (
    refundPurposeMissing({
      target: input.target ?? "",
      amountPence: input.amountPence,
      reason: input.reason,
      remainingPence: input.remainingPence,
    })
  ) {
    errors.target = REFUND_PURPOSE_REQUIRED_MESSAGE;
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
  const gallery = isGallerySale(detail);
  const [galleryMethod, setGalleryMethod] = useState<AdminGalleryPaymentMethod | null>(null);
  const [galleryReference, setGalleryReference] = useState("");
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
        ...(galleryMethod ? { galleryMethod } : {}),
        ...(galleryReference ? { galleryReference } : {}),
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
    setGalleryMethod(draft.galleryMethod ?? null);
    setGalleryReference(draft.galleryReference ?? "");
    setRestored(true);
    onOpenChangeRef.current(true);
  }, [orderId]);

  const refundsDelivery = target === DELIVERY_REFUND_TARGET;
  const refundOptions = refundTargetOptions(detail);
  const lineId = target && !refundsDelivery ? target : null;
  const remaining = refundTargetRemainingPence(detail, target);
  const printLine = lineId
    ? detail.lines.find((candidate) => candidate.orderLineId === lineId)
    : undefined;
  // A print refunded in full takes the frame sold with it; the dialog says so before it is sent.
  const withFrame =
    printLine && amountPence !== null
      ? frameRefundWithPrint(detail, printLine, amountPence)
      : { framePence: 0, frameMade: false };
  const refundTotal = (amountPence ?? 0) + withFrame.framePence;
  // A gallery sale's refund also says how the gallery paid the buyer back.
  const galleryChecked = gallery
    ? checkGalleryRefund({ method: galleryMethod, reference: galleryReference })
    : null;
  const validate = (): Errors => {
    const found: Errors = validateRefund({
      target,
      amountPence,
      amountText: amountTyped,
      reason,
      remainingPence: remaining,
    });
    if (galleryChecked && !galleryChecked.ok) {
      if (galleryChecked.errors.method) found["gallery-method"] = galleryChecked.errors.method;
      if (galleryChecked.errors.reference) {
        found["gallery-reference"] = galleryChecked.errors.reference;
      }
    }
    return found;
  };
  const live = submitted ? validate() : errors;

  const reset = () => {
    setTarget("");
    setAmountPence(null);
    setAmountTyped(false);
    setReason(null);
    setNote("");
    setGalleryMethod(null);
    setGalleryReference("");
    setErrors({});
    setSubmits(0);
    setRestored(false);
  };

  const submit = async () => {
    setSubmits((count) => count + 1);
    setRestored(false);
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length > 0 || amountPence === null || !reason) return;
    if (galleryChecked && !galleryChecked.ok) return;
    const ok = await action.run(
      () =>
        requestOrderRefund({
          orderId: detail.orderId,
          amountPence,
          ...(lineId ? { orderLineId: lineId } : {}),
          ...(refundsDelivery ? { purpose: "delivery" as const } : {}),
          reason,
          ...(note.trim() ? { note: note.trim() } : {}),
          ...(galleryChecked?.ok ? { galleryRefund: galleryChecked.galleryRefund } : {}),
          idempotencyKey: action.idempotencyKey,
        }),
      (data) =>
        gallery
          ? galleryRefundSuccessMessage(amountPence, data.framingRefundPence ?? 0)
          : refundSuccessMessage(amountPence, data.framingRefundPence ?? 0),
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
        description={
          gallery
            ? "A gallery sale: the gallery pays the money back to the buyer by card terminal, bank transfer or cash, not through Stripe. Record how it was paid back. A refund cannot be undone once it has been recorded."
            : "The payment provider returns the money to the card the customer paid with. A refund cannot be undone once it has been processed."
        }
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
              {gallery
                ? amountPence
                  ? `Record refund of ${formatGbp(refundTotal)}`
                  : "Record refund"
                : amountPence
                  ? `Refund ${formatGbp(refundTotal)}`
                  : "Refund"}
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
          <FormErrorSummary errors={summaryErrors} focusKey={submits} />
          {action.error}
          {restored ? (
            <Notice tone="info" title="Your refund is as you left it">
              Nothing has been sent. Check it, then refund again.
            </Notice>
          ) : null}
          <Field
            id="refund-target"
            label="Refund"
            description={
              refundOptions.some((option) => option.id === DELIVERY_REFUND_TARGET)
                ? "The whole order, one item on it, or the delivery charge."
                : "The whole order, or one item on it."
            }
            error={live.target}
          >
            <EntityPicker
              value={target}
              onValueChange={(option) => setTarget(option?.id ?? "")}
              options={refundOptions}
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
          {gallery ? (
            <GalleryRefundFields
              idPrefix="refund-gallery"
              method={galleryMethod}
              reference={galleryReference}
              errors={{ method: live["gallery-method"], reference: live["gallery-reference"] }}
              onMethodChange={setGalleryMethod}
              onReferenceChange={setGalleryReference}
            />
          ) : null}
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
