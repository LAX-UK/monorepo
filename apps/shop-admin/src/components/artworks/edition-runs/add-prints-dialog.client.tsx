"use client";

import { AllocationRows } from "@/components/artworks/edition-runs/allocation-editor.client";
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
  stockBatchOutcome,
  validateStockBatchForm,
  withQuantity,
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
  split: "add-prints-split",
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

/** "10 of 10 split" once the counts add up to how many, else what is left or over. */
function splitTotalText(
  values: StockBatchFormValues,
  quantity: number | null,
): { text: string; complete: boolean } {
  const split = [values.buyerText, values.artistText, values.laxText]
    .map((value) => (/^\d+$/.test(value.trim()) ? Number(value) : 0))
    .reduce((sum, count) => sum + count, 0);
  if (quantity === null) return { text: `${split} split`, complete: false };
  const base = `${split} of ${quantity} split`;
  if (split === quantity) return { text: base, complete: true };
  return split < quantity
    ? { text: `${base}: ${quantity - split} left`, complete: false }
    : { text: `${base}: ${split - quantity} too many`, complete: false };
}

/**
 * "Add prints" to an open edition: how many, who holds them (buyer of the original, artist, LAX)
 * proposed from the run's ratio, whether they are already printed and, if so, where they are
 * stored. While the original has not sold, LAX holds the buyer's part for them.
 */
export function AddPrintsDialog({
  open,
  onOpenChange,
  artworkId,
  ratio,
  collectorKnown,
  linkedToOriginal = true,
  nextStockRef,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  artworkId: string;
  ratio: OpenRatio;
  /** The linked original has sold: the buyer's part is theirs. */
  collectorKnown: boolean;
  linkedToOriginal?: boolean;
  nextStockRef: number;
  onAdded: () => void;
}) {
  const [values, setValues] = useState(() => emptyStockBatchForm(ratio));
  const [attempted, setAttempted] = useState(false);
  const [failedSubmits, setFailedSubmits] = useState(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const errors = attempted ? validateStockBatchForm(values) : {};
  const outcome = stockBatchOutcome(values, nextStockRef, collectorKnown);
  const quantity = /^\d+$/.test(values.quantityText.trim()) ? Number(values.quantityText) : null;
  const splitTotal = splitTotalText(values, quantity);

  function update(patch: Partial<StockBatchFormValues>) {
    setValues((current) => ({ ...current, ...patch }));
  }

  function reset(next: boolean) {
    if (saving) return;
    if (next) {
      setValues(emptyStockBatchForm(ratio));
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
    const held = heldForBuyerCount > 0 ? `, ${heldForBuyerCount} held for the collector` : "";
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
        <Field label="How many" error={errors.quantity} id={FIELD_IDS.quantity}>
          <TextInput
            inputMode="numeric"
            autoComplete="off"
            value={values.quantityText}
            trailing={<span className="text-staff-muted">prints</span>}
            boxClassName="sm:max-w-40"
            className="tabular-nums"
            onChange={(event) =>
              setValues((current) => withQuantity(current, event.target.value, ratio))
            }
          />
        </Field>
        <AllocationRows
          id={FIELD_IDS.split}
          legend="Who holds them"
          counts={{ buyer: values.buyerText, artist: values.artistText, lax: values.laxText }}
          error={errors.split}
          max={quantity ?? 0}
          total={splitTotal}
          buyerHint={openBuyerHint({ linkedToOriginal, collectorKnown })}
          shareOf="batch"
          onChange={(counts) =>
            update({
              buyerText: counts.buyer,
              artistText: counts.artist,
              laxText: counts.lax,
              splitEdited: true,
            })
          }
        />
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
