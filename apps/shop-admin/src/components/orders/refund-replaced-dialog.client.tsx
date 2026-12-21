"use client";

import { useAdminAction } from "@/components/use-admin-action.client";
import { markRefundReplaced } from "@/server/application/admin-operations-actions.server";
import {
  REFUND_REPLACED_NOTE_MAX_LENGTH,
  REFUND_REPLACED_NOTE_REQUIRED_MESSAGE,
} from "@auction/shop-contracts";
import {
  type EntityOption,
  EntityPicker,
  Field,
  FormErrorSummary,
  KeyValueList,
  Notice,
  StaffButton,
  StaffDialog,
  TextArea,
  formatGbp,
} from "@auction/staff-ui";
import { useId, useState } from "react";

type Errors = Partial<Record<"replacement" | "note", string>>;

/** Both are needed before anything is sent: which refund took its place, and what staff say about it. */
export function validateRefundReplaced(input: { replacementId: string; note: string }): Errors {
  const errors: Errors = {};
  if (!input.replacementId) errors.replacement = "Choose the refund that replaced this one.";
  if (!input.note.trim()) errors.note = REFUND_REPLACED_NOTE_REQUIRED_MESSAGE;
  return errors;
}

/**
 * Closes a failed refund because the customer was refunded again another way inside LAX: the new
 * refund is chosen from the order's later ones that are pending or paid. The failed refund then
 * stops holding the artist's payout, and the new refund holds it instead. It asks for a note,
 * warns that it cannot be undone, and needs a recent sign-in ("Confirm it's you").
 */
export function RefundReplacedDialog({
  refundId,
  amountPence,
  itemLabel,
  failureReason,
  replacements,
  open,
  onOpenChange,
}: {
  refundId: string;
  amountPence: number;
  itemLabel: string;
  failureReason: string | null;
  /** The order's later refunds that are pending or paid, newest first. */
  replacements: readonly EntityOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const action = useAdminAction();
  const formId = useId();
  const [replacementId, setReplacementId] = useState("");
  const [note, setNote] = useState("");
  const [submits, setSubmits] = useState(0);
  const submitted = submits > 0;
  const errors = submitted ? validateRefundReplaced({ replacementId, note }) : {};
  const amount = formatGbp(amountPence);
  const nothingToChoose = replacements.length === 0;

  const submit = async () => {
    setSubmits((count) => count + 1);
    if (Object.keys(validateRefundReplaced({ replacementId, note })).length > 0) return;
    const ok = await action.run(
      () =>
        markRefundReplaced({
          refundId,
          replacedByRefundId: replacementId,
          note: note.trim(),
          idempotencyKey: action.idempotencyKey,
        }),
      `Refund of ${amount} closed as replaced by another refund`,
      `close the refund of ${amount} as replaced`,
    );
    if (ok) {
      setReplacementId("");
      setNote("");
      setSubmits(0);
      onOpenChange(false);
    }
  };

  return (
    <>
      <StaffDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            setReplacementId("");
            setNote("");
            setSubmits(0);
          }
          onOpenChange(next);
        }}
        size="md"
        title="Replaced by another refund"
        description="Use this when the customer was refunded again here instead of retrying this one. This refund is closed and stops holding the artist's payout; the refund that replaced it holds it instead. It cannot be undone."
        footer={
          <>
            <StaffButton
              variant="secondary"
              onClick={() => onOpenChange(false)}
              disabled={action.pending}
            >
              Cancel
            </StaffButton>
            <StaffButton
              variant="danger"
              type="submit"
              form={formId}
              loading={action.pending}
              disabled={nothingToChoose}
            >
              {`Close refund of ${amount}`}
            </StaffButton>
          </>
        }
      >
        <form
          id={formId}
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <FormErrorSummary
            errors={Object.entries(errors).map(([field, message]) => ({
              fieldId: `refund-replaced-${field}`,
              message: message ?? "",
            }))}
            focusKey={submits}
          />
          {action.error}
          <KeyValueList
            items={[
              { label: "Refund", value: amount, numeric: true },
              { label: "For", value: itemLabel },
              ...(failureReason ? [{ label: "Why it failed", value: failureReason }] : []),
            ]}
          />
          {nothingToChoose ? (
            <Notice tone="info" title="No later refund to choose">
              Make the new refund first, then come back to close this one. Only a later refund that
              is being sent or has gone through can replace it.
            </Notice>
          ) : null}
          <Field
            id="refund-replaced-replacement"
            label="Refund that replaced it"
            description="One of this order's later refunds."
            error={errors.replacement}
          >
            <EntityPicker
              value={replacementId}
              onValueChange={(option) => setReplacementId(option?.id ?? "")}
              options={replacements}
              disabled={nothingToChoose}
              placeholder="Choose a refund"
            />
          </Field>
          <Field
            id="refund-replaced-note"
            label="Note"
            description="Kept on the order's record, for staff."
            error={errors.note}
          >
            <TextArea
              rows={3}
              maxLength={REFUND_REPLACED_NOTE_MAX_LENGTH}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={nothingToChoose}
            />
          </Field>
        </form>
      </StaffDialog>
      {action.stepUpDialog}
    </>
  );
}
