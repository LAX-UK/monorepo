"use client";

import {
  ArtworkPicker,
  EditionPicker,
  PartyPicker,
} from "@/components/pickers/record-pickers.client";
import { checkResolver, summaryOf } from "@/components/sales/sales-form";
import { useAdminAction } from "@/components/use-admin-action.client";
import {
  recordGallerySale,
  recordThirdPartySale,
} from "@/server/application/admin-sales-actions.server";
import {
  GALLERY_FULFILMENT_OPTIONS,
  GALLERY_PAYMENT_OPTIONS,
  type GallerySaleFormValues,
  checkGallerySale,
  galleryPriceDescription,
  galleryReferenceLabel,
  gallerySaleOutcome,
} from "@/server/domain/gallery-sale.vm";
import type { LookupOption } from "@/server/domain/lookup-options.vm";
import { checkThirdPartySale } from "@/server/domain/sales-records.vm";
import type { AdminGallerySaleResult } from "@auction/shop-contracts";
import {
  ChoiceFieldset,
  ChoiceRow,
  Field,
  FormErrorSummary,
  MoneyInput,
  StaffFormDialog,
  StaffRadio,
  StaffRadioGroup,
  TextInput,
  formatStaffMoney,
} from "@auction/staff-ui";
import { type ReactNode, useId, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";

type ThirdPartySaleValues = {
  edition: LookupOption | null;
  seller: LookupOption | null;
  buyer: LookupOption | null;
  grossPence: number | null;
};

/** Who made the sale: LAX in the gallery, or a partner (today's third-party sale). */
type SaleKind = "gallery" | "third_party";

type SaleForm = {
  summary: ReactNode;
  fields: ReactNode;
  submit: () => void;
  pending: boolean;
  error: ReactNode;
  stepUpDialog: ReactNode;
};

/** The edition, who sold it, who bought it and what the buyer paid: a resale by a partner. */
function useThirdPartySaleForm(onDone: () => void): SaleForm {
  const mutation = useAdminAction();
  /** Whether the amount box has text, so "not an amount" reads differently from "left empty". */
  const grossTyped = useRef(false);
  const base = useId();
  const ids = {
    edition: `${base}-edition`,
    seller: `${base}-seller`,
    buyer: `${base}-buyer`,
    gross: `${base}-gross`,
  };
  const check = (values: ThirdPartySaleValues) =>
    checkThirdPartySale({ ...values, grossTyped: grossTyped.current });
  const form = useForm<ThirdPartySaleValues>({
    mode: "onSubmit",
    reValidateMode: "onChange",
    defaultValues: { edition: null, seller: null, buyer: null, grossPence: null },
    resolver: checkResolver(check, { gross: "grossPence" }),
  });
  const { errors, submitCount } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    const checked = check(values);
    if (!checked.ok) return;
    const body = checked.body;
    const ok = await mutation.run(
      () => recordThirdPartySale({ ...body, idempotencyKey: mutation.idempotencyKey }),
      `Sale of ${values.edition?.label ?? "the edition"} recorded for ${formatStaffMoney(body.grossPence)}`,
    );
    if (ok) onDone();
  });

  return {
    submit: () => void submit(),
    pending: mutation.pending,
    error: mutation.error,
    stepUpDialog: mutation.stepUpDialog,
    summary: (
      <FormErrorSummary
        focusKey={submitCount}
        errors={summaryOf(errors, [
          { field: "edition", id: ids.edition },
          { field: "seller", id: ids.seller },
          { field: "buyer", id: ids.buyer },
          { field: "grossPence", id: ids.gross },
        ])}
      />
    ),
    fields: (
      <>
        <Field label="Edition" id={ids.edition} error={errors.edition?.message}>
          <Controller
            control={form.control}
            name="edition"
            render={({ field }) => <EditionPicker value={field.value} onChange={field.onChange} />}
          />
        </Field>
        <Field label="Seller" id={ids.seller} error={errors.seller?.message}>
          <Controller
            control={form.control}
            name="seller"
            render={({ field }) => (
              <PartyPicker
                value={field.value}
                onChange={(option) => {
                  field.onChange(option);
                  // The buyer and seller must differ, so a change here can clear or raise the
                  // buyer's error.
                  if (submitCount > 0) void form.trigger("buyer");
                }}
              />
            )}
          />
        </Field>
        <Field label="Buyer" id={ids.buyer} error={errors.buyer?.message}>
          <Controller
            control={form.control}
            name="buyer"
            render={({ field }) => <PartyPicker value={field.value} onChange={field.onChange} />}
          />
        </Field>
        <Field
          label="Amount the buyer paid"
          description="In pounds, before any fees."
          id={ids.gross}
          error={errors.grossPence?.message}
        >
          <Controller
            control={form.control}
            name="grossPence"
            render={({ field }) => (
              <MoneyInput
                value={field.value}
                onValueChange={field.onChange}
                onInput={(event) => {
                  grossTyped.current = Boolean(event.currentTarget.value.trim());
                }}
                placeholder="0.00"
                boxClassName="max-w-48"
              />
            )}
          />
        </Field>
      </>
    ),
  };
}

/**
 * A print LAX sold in the gallery: LAX gives the buyer the next print of the run, as at checkout.
 * Paid in full, it is Sold; otherwise it is Reserved for the buyer until the payment is recorded.
 */
function useGallerySaleForm(onDone: () => void): SaleForm {
  const mutation = useAdminAction();
  const priceTyped = useRef(false);
  const base = useId();
  const ids = {
    print: `${base}-print`,
    price: `${base}-price`,
    client: `${base}-client`,
    fulfilment: `${base}-fulfilment`,
    paidInFull: `${base}-paid`,
    paymentMethod: `${base}-method`,
    paymentReference: `${base}-reference`,
  };
  const check = (values: GallerySaleFormValues) =>
    checkGallerySale({ ...values, priceTyped: priceTyped.current });
  const form = useForm<GallerySaleFormValues>({
    mode: "onSubmit",
    reValidateMode: "onChange",
    // The error summary takes focus (forms rule). Left on, React Hook Form would then move focus to
    // the reference input, the one registered field, and scroll the summary out of view.
    shouldFocusError: false,
    defaultValues: {
      print: null,
      pricePence: null,
      client: null,
      fulfilment: null,
      paidInFull: null,
      paymentMethod: null,
      paymentReference: "",
    },
    resolver: checkResolver(check, { price: "pricePence" }),
  });
  const { errors, submitCount } = form.formState;
  const paidInFull = form.watch("paidInFull");
  const paymentMethod = form.watch("paymentMethod");
  const print = form.watch("print");
  const pricePence = form.watch("pricePence");
  const referenceLabel = galleryReferenceLabel(paymentMethod);

  const submit = form.handleSubmit(async (values) => {
    const checked = check(values);
    if (!checked.ok) return;
    const ok = await mutation.run<AdminGallerySaleResult>(
      () => recordGallerySale({ ...checked.body, idempotencyKey: mutation.idempotencyKey }),
      gallerySaleOutcome,
    );
    if (ok) onDone();
  });

  return {
    submit: () => void submit(),
    pending: mutation.pending,
    error: mutation.error,
    stepUpDialog: mutation.stepUpDialog,
    summary: (
      <FormErrorSummary
        focusKey={submitCount}
        errors={summaryOf(errors, [
          { field: "print", id: ids.print },
          { field: "pricePence", id: ids.price },
          { field: "client", id: ids.client },
          { field: "fulfilment", id: ids.fulfilment },
          { field: "paidInFull", id: ids.paidInFull },
          { field: "paymentMethod", id: ids.paymentMethod },
          { field: "paymentReference", id: ids.paymentReference },
        ])}
      />
    ),
    fields: (
      <>
        <Field
          label="Print"
          description="Search by artwork or artist. LAX gives the buyer the next print of the run, as online."
          id={ids.print}
          error={errors.print?.message}
        >
          <Controller
            control={form.control}
            name="print"
            render={({ field }) => (
              <ArtworkPicker
                value={field.value}
                onChange={(option) => {
                  field.onChange(option);
                  // The amount starts at the print's listing price (design 2.3) until staff type
                  // one of their own.
                  if (option?.pricePence !== undefined && !priceTyped.current) {
                    form.setValue("pricePence", option.pricePence, {
                      shouldValidate: submitCount > 0,
                    });
                  }
                }}
              />
            )}
          />
        </Field>
        <Field
          label="Amount the buyer pays"
          description={galleryPriceDescription(print?.pricePence, pricePence)}
          id={ids.price}
          error={errors.pricePence?.message}
        >
          <Controller
            control={form.control}
            name="pricePence"
            render={({ field }) => (
              <MoneyInput
                value={field.value}
                onValueChange={field.onChange}
                onInput={(event) => {
                  priceTyped.current = Boolean(event.currentTarget.value.trim());
                }}
                placeholder="0.00"
                boxClassName="max-w-48"
              />
            )}
          />
        </Field>
        <Field
          label="Client"
          optional={paidInFull !== "no"}
          description={
            paidInFull === "no"
              ? "Who the print is reserved for, so the gallery can follow up the payment."
              : "Leave empty for a walk-in buyer: the invoice then reads Gallery customer."
          }
          id={ids.client}
          error={errors.client?.message}
        >
          <Controller
            control={form.control}
            name="client"
            render={({ field }) => <PartyPicker value={field.value} onChange={field.onChange} />}
          />
        </Field>
        <ChoiceFieldset
          legend="Collected from"
          id={ids.fulfilment}
          error={errors.fulfilment?.message}
        >
          <Controller
            control={form.control}
            name="fulfilment"
            render={({ field }) => (
              <StaffRadioGroup
                aria-label="Collected from"
                value={field.value ?? ""}
                onValueChange={(value) => field.onChange(value)}
              >
                {GALLERY_FULFILMENT_OPTIONS.map((option) => (
                  <ChoiceRow
                    key={option.value}
                    htmlFor={`${ids.fulfilment}-${option.value}`}
                    control={
                      <StaffRadio id={`${ids.fulfilment}-${option.value}`} value={option.value} />
                    }
                    label={option.label}
                  />
                ))}
              </StaffRadioGroup>
            )}
          />
        </ChoiceFieldset>
        <ChoiceFieldset
          legend="Has the buyer paid in full?"
          id={ids.paidInFull}
          error={errors.paidInFull?.message}
        >
          <Controller
            control={form.control}
            name="paidInFull"
            render={({ field }) => (
              <StaffRadioGroup
                aria-label="Has the buyer paid in full?"
                value={field.value ?? ""}
                onValueChange={(value) => {
                  field.onChange(value);
                  if (submitCount > 0) void form.trigger("client");
                }}
              >
                <ChoiceRow
                  htmlFor={`${ids.paidInFull}-yes`}
                  control={<StaffRadio id={`${ids.paidInFull}-yes`} value="yes" />}
                  label="Yes, paid in full"
                  description="The print is sold and the invoice is issued."
                />
                <ChoiceRow
                  htmlFor={`${ids.paidInFull}-no`}
                  control={<StaffRadio id={`${ids.paidInFull}-no`} value="no" />}
                  label="Not yet"
                  description="The print is reserved for the client. Record the payment from Orders when it is complete."
                />
              </StaffRadioGroup>
            )}
          />
        </ChoiceFieldset>
        {paidInFull === "yes" ? (
          <>
            <ChoiceFieldset
              legend="How did the buyer pay?"
              id={ids.paymentMethod}
              error={errors.paymentMethod?.message}
            >
              <Controller
                control={form.control}
                name="paymentMethod"
                render={({ field }) => (
                  <StaffRadioGroup
                    aria-label="How did the buyer pay?"
                    value={field.value ?? ""}
                    onValueChange={(value) => {
                      field.onChange(value);
                      if (submitCount > 0) void form.trigger("paymentReference");
                    }}
                  >
                    {GALLERY_PAYMENT_OPTIONS.map((option) => (
                      <ChoiceRow
                        key={option.value}
                        htmlFor={`${ids.paymentMethod}-${option.value}`}
                        control={
                          <StaffRadio
                            id={`${ids.paymentMethod}-${option.value}`}
                            value={option.value}
                          />
                        }
                        label={option.label}
                      />
                    ))}
                  </StaffRadioGroup>
                )}
              />
            </ChoiceFieldset>
            {referenceLabel ? (
              <Field
                label={referenceLabel}
                description="As printed on the receipt or the bank statement, so finance can match it."
                id={ids.paymentReference}
                error={errors.paymentReference?.message}
              >
                <TextInput {...form.register("paymentReference")} autoComplete="off" />
              </Field>
            ) : null}
          </>
        ) : null}
      </>
    ),
  };
}

/**
 * Record a sale made outside the shop. With gallery sales on, staff first say who made the sale:
 * LAX in the gallery (a shop order on the gallery channel: the print, the price, the client if
 * there is one, where it is collected and how it was paid) or someone else (a partner's resale of
 * an edition: the edition, seller, buyer and amount, chosen by name, as before).
 */
export function RecordThirdPartySaleDialog({
  open,
  onOpenChange,
  gallery = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Offer "Sold by LAX in the gallery": gallery sales are on and the staff member may record one. */
  gallery?: boolean;
}) {
  const [kind, setKind] = useState<SaleKind>(gallery ? "gallery" : "third_party");
  const close = () => onOpenChange(false);
  const thirdParty = useThirdPartySaleForm(close);
  const gallerySale = useGallerySaleForm(close);
  const active = gallery && kind === "gallery" ? gallerySale : thirdParty;
  const kindId = useId();

  return (
    <>
      <StaffFormDialog
        open={open}
        onOpenChange={onOpenChange}
        title={gallery ? "Record a sale made outside the shop" : "Record a third-party sale"}
        description={
          !gallery
            ? "A sale made through a partner outside the shop. Finance approves its fee afterwards."
            : kind === "gallery"
              ? "A print sold in the gallery. It becomes a LAX Shop order with its invoice and VAT, as online."
              : "A sale made through a partner outside the shop. Finance approves its fee afterwards."
        }
        submitLabel={gallery && kind === "gallery" ? "Record gallery sale" : "Record sale"}
        pending={active.pending}
        onSubmit={active.submit}
      >
        {active.summary}
        {active.error}
        {gallery ? (
          <ChoiceFieldset legend="Who made the sale?" id={kindId}>
            <StaffRadioGroup
              aria-label="Who made the sale?"
              value={kind}
              onValueChange={(value) => setKind(value as SaleKind)}
            >
              <ChoiceRow
                htmlFor={`${kindId}-gallery`}
                control={<StaffRadio id={`${kindId}-gallery`} value="gallery" />}
                label="Sold by LAX in the gallery"
                description="A print sold in person at a LAX gallery."
              />
              <ChoiceRow
                htmlFor={`${kindId}-third-party`}
                control={<StaffRadio id={`${kindId}-third-party`} value="third_party" />}
                label="Sold by someone else"
                description="A partner's resale of an edition already sold."
              />
            </StaffRadioGroup>
          </ChoiceFieldset>
        ) : null}
        {active.fields}
      </StaffFormDialog>
      {thirdParty.stepUpDialog}
      {gallerySale.stepUpDialog}
    </>
  );
}
