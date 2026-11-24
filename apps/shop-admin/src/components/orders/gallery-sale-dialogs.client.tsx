"use client";

import { summaryOf } from "@/components/sales/sales-form";
import { useAdminAction } from "@/components/use-admin-action.client";
import { cancelGallerySale, payGallerySale } from "@/server/application/admin-sales-actions.server";
import {
  GALLERY_PAYMENT_OPTIONS,
  checkGalleryPaymentFields,
  galleryReferenceLabel,
  gallerySaleOutcome,
} from "@/server/domain/gallery-sale.vm";
import type { AdminGalleryPaymentMethod, AdminGallerySaleResult } from "@auction/shop-contracts";
import {
  ChoiceFieldset,
  ChoiceRow,
  ConfirmActionDialog,
  Field,
  FormErrorSummary,
  KeyValueList,
  StaffFormDialog,
  StaffRadio,
  StaffRadioGroup,
  TextInput,
  formatStaffMoney,
} from "@auction/staff-ui";
import { useId, useState } from "react";

/** The Reserved gallery sale a dialog acts on, as the orders list shows it. */
export type ReservedGallerySale = {
  orderId: string;
  orderNumber: string;
  totalPence: number;
  buyerName: string;
  paymentMethod: AdminGalleryPaymentMethod | null;
  paymentReference: string | null;
};

/**
 * Record full payment: how the buyer paid the rest and its reference. The order is then paid, the
 * invoice issued and the print Sold, as an online order at payment.
 */
export function PayGallerySaleDialog({
  sale,
  onClose,
}: {
  sale: ReservedGallerySale;
  onClose: () => void;
}) {
  const action = useAdminAction();
  const base = useId();
  const ids = { method: `${base}-method`, reference: `${base}-reference` };
  const [method, setMethod] = useState<AdminGalleryPaymentMethod | null>(sale.paymentMethod);
  const [reference, setReference] = useState(sale.paymentReference ?? "");
  const [attempts, setAttempts] = useState(0);
  const checked = checkGalleryPaymentFields({ paymentMethod: method, paymentReference: reference });
  const errors = attempts > 0 && !checked.ok ? checked.errors : {};
  const referenceLabel = galleryReferenceLabel(method);
  const amount = formatStaffMoney(sale.totalPence);

  const submit = async () => {
    setAttempts((count) => count + 1);
    if (!checked.ok) return;
    const ok = await action.run<AdminGallerySaleResult>(
      () =>
        payGallerySale({
          orderId: sale.orderId,
          paymentMethod: checked.paymentMethod,
          paymentReference: checked.paymentReference,
          idempotencyKey: action.idempotencyKey,
        }),
      gallerySaleOutcome,
    );
    if (ok) onClose();
  };

  return (
    <>
      <StaffFormDialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title={`Record full payment for ${sale.orderNumber}`}
        description={`The buyer has paid ${amount} in full. The print is then sold and the invoice issued.`}
        submitLabel="Record full payment"
        pending={action.pending}
        onSubmit={() => void submit()}
      >
        <FormErrorSummary
          focusKey={attempts}
          errors={summaryOf(
            Object.fromEntries(
              Object.entries(errors).map(([field, message]) => [field, { message }]),
            ),
            [
              { field: "paymentMethod", id: ids.method },
              { field: "paymentReference", id: ids.reference },
            ],
          )}
        />
        {action.error}
        <KeyValueList
          items={[
            { label: "Order", value: sale.orderNumber },
            { label: "Buyer", value: sale.buyerName },
            { label: "Amount", value: amount, numeric: true },
          ]}
        />
        <ChoiceFieldset
          legend="How did the buyer pay?"
          id={ids.method}
          error={errors.paymentMethod}
        >
          <StaffRadioGroup
            aria-label="How did the buyer pay?"
            value={method ?? ""}
            onValueChange={(value) => setMethod(value as AdminGalleryPaymentMethod)}
          >
            {GALLERY_PAYMENT_OPTIONS.map((option) => (
              <ChoiceRow
                key={option.value}
                htmlFor={`${ids.method}-${option.value}`}
                control={<StaffRadio id={`${ids.method}-${option.value}`} value={option.value} />}
                label={option.label}
              />
            ))}
          </StaffRadioGroup>
        </ChoiceFieldset>
        {referenceLabel ? (
          <Field
            label={referenceLabel}
            description="As printed on the receipt or the bank statement, so finance can match it."
            id={ids.reference}
            error={errors.paymentReference}
          >
            <TextInput
              value={reference}
              onChange={(event) => setReference(event.currentTarget.value)}
              autoComplete="off"
            />
          </Field>
        ) : null}
      </StaffFormDialog>
      {action.stepUpDialog}
    </>
  );
}

/** Cancel a Reserved gallery sale: the print goes back on sale and the order is cancelled. */
export function CancelGallerySaleDialog({
  sale,
  onClose,
}: {
  sale: ReservedGallerySale;
  onClose: () => void;
}) {
  const action = useAdminAction();
  return (
    <>
      <ConfirmActionDialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        tone="danger"
        title={`Cancel the reserved sale ${sale.orderNumber}?`}
        description="The print goes back on sale online and in the gallery. Any deposit taken is refunded outside LAX Admin."
        confirmLabel="Cancel reserved sale"
        cancelLabel="Keep reservation"
        loading={action.pending}
        onConfirm={async () => {
          const ok = await action.run<AdminGallerySaleResult>(
            () =>
              cancelGallerySale({ orderId: sale.orderId, idempotencyKey: action.idempotencyKey }),
            gallerySaleOutcome,
          );
          if (ok) onClose();
        }}
      >
        <KeyValueList
          items={[
            { label: "Order", value: sale.orderNumber },
            { label: "Buyer", value: sale.buyerName },
            { label: "Amount", value: formatStaffMoney(sale.totalPence), numeric: true },
          ]}
        />
        {action.error}
      </ConfirmActionDialog>
      {action.stepUpDialog}
    </>
  );
}
