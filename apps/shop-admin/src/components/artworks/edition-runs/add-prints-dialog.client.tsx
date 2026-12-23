"use client";

import { CustodyChoice } from "@/components/artworks/edition-runs/run-fields.client";
import { adminMutationErrorMessage } from "@/lib/admin-mutation-message";
import { openBuyerHint } from "@/lib/edition-run-form";
import {
  type OpenRatio,
  type StockBatchField,
  type StockBatchFormValues,
  addPrintsLabel,
  emptyStockBatchForm,
  stockBatchBody,
  stockBatchBuyerPart,
  stockBatchOutcome,
  stockBatchSplitText,
  validateStockBatchForm,
} from "@/lib/stock-batch-form";
import { addOpenEditionStock } from "@/server/application/edition-run-actions.server";
import {
  Field,
  FormErrorSummary,
  Notice,
  StaffButton,
  StaffDialog,
  TextInput,
  toast,
} from "@auction/staff-ui";
import { useState } from "react";

const FORM_ID = "add-prints";

/** Each field's id, so the error summary links to it. */
const FIELD_IDS: Record<StockBatchField, string> = {
  quantity: "add-prints-quantity",
  storageLocation: "add-prints-storage",
};

/** Two or more errors are listed in a summary as well as inline; one shows inline only. */
function errorSummary(errors: Partial<Record<StockBatchField, string>>) {
  const listed = (Object.keys(FIELD_IDS) as StockBatchField[]).flatMap((field) => {
    const message = errors[field];
    return message ? [{ fieldId: FIELD_IDS[field], message }] : [];
  });
  return listed.length >= 2 ? listed : [];
}

/**
 * "Add prints" to an open edition: how many, whether they are already printed and, if so, where
 * they are stored. Who holds them follows from the run's ratio, shared out with the prints
 * already given in its current period, and is shown before staff confirm. While the original has
 * not sold, LAX holds the buyer's part for them.
 */
export function AddPrintsDialog({
  open,
  onOpenChange,
  artworkId,
  ratio,
  periodTotals,
  collectorKnown,
  linkedToOriginal = true,
  nextStockRef,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  artworkId: string;
  ratio: OpenRatio;
  /** Prints already given in the run's current ratio period. */
  periodTotals: OpenRatio;
  /** The linked original has sold: the buyer's part is theirs. */
  collectorKnown: boolean;
  linkedToOriginal?: boolean;
  nextStockRef: number;
  onAdded: () => void;
}) {
  const [values, setValues] = useState(emptyStockBatchForm);
  const [attempted, setAttempted] = useState(false);
  const [failedSubmits, setFailedSubmits] = useState(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const errors = attempted ? validateStockBatchForm(values) : {};
  const split = stockBatchSplitText(values, { ratio, periodTotals, nextStockRef, collectorKnown });
  const outcome = stockBatchOutcome(values, { ratio, periodTotals, collectorKnown });
  // The split already says the buyer of the original's part is held, so the hint is only for a
  // run with no linked original, and only when the batch has a part for the buyer.
  const buyerHint =
    !linkedToOriginal && stockBatchBuyerPart(values, { ratio, periodTotals }) > 0
      ? openBuyerHint({ linkedToOriginal, collectorKnown })
      : null;

  function update(patch: Partial<StockBatchFormValues>) {
    setValues((current) => ({ ...current, ...patch }));
  }

  function reset(next: boolean) {
    if (saving) return;
    if (next) {
      setValues(emptyStockBatchForm());
      setAttempted(false);
      setFormError(null);
      setIdempotencyKey(crypto.randomUUID());
    }
    onOpenChange(next);
  }

  async function submit() {
    if (Object.keys(validateStockBatchForm(values)).length > 0) {
      setAttempted(true);
      setFailedSubmits((count) => count + 1);
      return;
    }
    setSaving(true);
    setFormError(null);
    const result = await addOpenEditionStock({
      artworkId,
      body: stockBatchBody(values),
      idempotencyKey,
    }).catch(() => ({ ok: false, kind: "failed", message: "Adding failed. Try again." }) as const);
    setSaving(false);
    if (!result.ok) {
      setFormError(adminMutationErrorMessage(result));
      return;
    }
    const { quantity, laxPrintsOnSale, heldForBuyerCount } = result.data;
    const held =
      heldForBuyerCount > 0 ? `, ${heldForBuyerCount} held for the buyer of the original` : "";
    toast.success(
      `Added ${quantity === 1 ? "1 print" : `${quantity} prints`}. ${laxPrintsOnSale} of LAX's on sale now${held}.`,
    );
    onOpenChange(false);
    onAdded();
  }

  return (
    <StaffDialog
      open={open}
      onOpenChange={reset}
      size="md"
      title="Add prints"
      description="Unnumbered prints, each with its own stock reference."
      footer={
        <>
          <StaffButton variant="secondary" disabled={saving} onClick={() => reset(false)}>
            Cancel
          </StaffButton>
          <StaffButton type="submit" form={FORM_ID} variant="primary" loading={saving}>
            {addPrintsLabel(values)}
          </StaffButton>
        </>
      }
    >
      <form
        id={FORM_ID}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <FormErrorSummary focusKey={failedSubmits} errors={errorSummary(errors)} />
        {formError ? <Notice tone="danger" alert title={formError} /> : null}
        <Field
          label="How many"
          description="Who holds them follows from the run's ratio, together with the prints already added."
          error={errors.quantity}
          id={FIELD_IDS.quantity}
        >
          <TextInput
            inputMode="numeric"
            autoComplete="off"
            value={values.quantityText}
            trailing={<span className="text-staff-muted">prints</span>}
            boxClassName="sm:max-w-40"
            className="tabular-nums"
            onChange={(event) => update({ quantityText: event.target.value })}
          />
        </Field>
        {split ? (
          <div
            className="rounded-staff-md border border-staff-line bg-staff-sunken px-3 py-2"
            aria-live="polite"
          >
            <p className="text-staff-sm font-medium text-staff-fg">Who holds them</p>
            <p className="text-staff-sm text-staff-fg" data-testid="add-prints-split">
              {split}
            </p>
            {buyerHint ? <p className="text-staff-xs text-staff-muted">{buyerHint}</p> : null}
          </div>
        ) : null}
        <CustodyChoice
          id="add-prints-custody"
          value={values.custody}
          onChange={(custody) => update({ custody })}
        />
        {values.custody === "stored" ? (
          <Field
            label="Storage"
            description="Where the printed stock is kept, such as Plan chest C, drawer 1."
            error={errors.storageLocation}
            id={FIELD_IDS.storageLocation}
          >
            <TextInput
              value={values.storageLocation}
              onChange={(event) => update({ storageLocation: event.target.value })}
            />
          </Field>
        ) : null}
        {outcome ? <p className="text-staff-sm text-staff-muted">{outcome}</p> : null}
      </form>
    </StaffDialog>
  );
}
