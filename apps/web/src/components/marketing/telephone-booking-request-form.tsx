"use client";

import { moneyFieldValue } from "@/lib/forms/money-field";
import { useFormErrorSummary } from "@/lib/forms/use-form-error-summary";
import { createTelephoneBooking } from "@/lib/telephone/telephone-booking-api";
import {
  type TelephoneBookingFormValues,
  telephoneBookingFormSchema,
  telephoneBookingRequestFields,
} from "@/lib/telephone/telephone-booking-form";
import type { TelephoneBookingSnapshot } from "@/lib/telephone/telephone-booking-types";
import { Button } from "@auction/ui/lax/button";
import { ErrorSummary } from "@auction/ui/lax/error-summary";
import { Field } from "@auction/ui/lax/field";
import { TextArea } from "@auction/ui/lax/input";
import { MoneyInput } from "@auction/ui/lax/money-input";
import { NativeSelect } from "@auction/ui/lax/native-select";
import { Notice } from "@auction/ui/lax/notice";
import { cn } from "@auction/ui/lib/utils";
import { zodResolver } from "@hookform/resolvers/zod";
import { useId, useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";

export type TelephoneBookingEntity = {
  id: string;
  displayName: string;
  memberRole: string;
};

export type TelephoneBookingRequestFormProps = {
  saleId: string;
  /** Set for a booking on one lot; omitted for the whole sale. */
  lotIds?: string[];
  buyerEntities: TelephoneBookingEntity[];
  /** The number staff will call, as shown to the bidder. */
  contactNumber: string | null;
  submitLabel: string;
  fullWidthSubmit?: boolean;
  onBooked: (booking: TelephoneBookingSnapshot) => void;
  className?: string;
};

const SELECT_PROFILE = { value: "", label: "Select profile" };

/**
 * The telephone line request, on the sale page and on a lot page: buyer profile, an optional
 * authorised maximum and a note for the clerk. Three fields, so a failed submit shows the error
 * summary above the form as well as each error under its field.
 */
export function TelephoneBookingRequestForm({
  saleId,
  lotIds,
  buyerEntities,
  contactNumber,
  submitLabel,
  fullWidthSubmit = false,
  onBooked,
  className,
}: TelephoneBookingRequestFormProps) {
  const [rootError, setRootError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ids = useId();
  const fieldIds = {
    buyerLegalEntityId: `${ids}-entity`,
    authorizedMaxPence: `${ids}-max`,
    buyerNotes: `${ids}-notes`,
  };

  const defaultEntity =
    buyerEntities.find((e) => e.memberRole === "individual") ?? buyerEntities[0];
  const entityOptions = [
    ...(defaultEntity ? [] : [SELECT_PROFILE]),
    ...buyerEntities.map((entity) => ({ value: entity.id, label: entity.displayName })),
  ];

  const form = useForm<TelephoneBookingFormValues>({
    resolver: zodResolver(telephoneBookingFormSchema),
    defaultValues: {
      buyerLegalEntityId: defaultEntity?.id ?? "",
      authorizedMaxPence: null,
      buyerNotes: "",
    },
  });
  const summary = useFormErrorSummary(form, fieldIds);
  const errors = form.formState.errors;

  const onSubmit = form.handleSubmit((values) => {
    setRootError(null);
    startTransition(async () => {
      const result = await createTelephoneBooking({
        saleId,
        buyerLegalEntityId: values.buyerLegalEntityId,
        ...(lotIds ? { lotIds } : {}),
        ...telephoneBookingRequestFields(values),
      });
      if (!result.ok) {
        setRootError(result.message);
        return;
      }
      onBooked(result.booking);
    });
  });

  return (
    <form onSubmit={onSubmit} className={cn("flex flex-col gap-4", className)} noValidate>
      <ErrorSummary errors={summary.errors} focusKey={summary.focusKey} />
      {rootError ? (
        <Notice tone="danger" alert title="The request could not be sent">
          {rootError}
        </Notice>
      ) : null}
      <Field
        label="Buyer profile"
        id={fieldIds.buyerLegalEntityId}
        error={errors.buyerLegalEntityId?.message}
      >
        <Controller
          control={form.control}
          name="buyerLegalEntityId"
          render={({ field }) => (
            <NativeSelect
              name={field.name}
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              options={entityOptions}
            />
          )}
        />
      </Field>
      <Field
        label="Authorised maximum"
        optional
        id={fieldIds.authorizedMaxPence}
        error={errors.authorizedMaxPence?.message}
      >
        <Controller
          control={form.control}
          name="authorizedMaxPence"
          render={({ field: { value, onChange, ...field } }) => (
            <MoneyInput
              {...field}
              value={Number.isNaN(value) ? null : value}
              onValueChange={(_pence, parsed) => onChange(moneyFieldValue(parsed))}
              placeholder="e.g. £5,000"
            />
          )}
        />
      </Field>
      <Field
        label="Notes for the clerk"
        optional
        id={fieldIds.buyerNotes}
        error={errors.buyerNotes?.message}
      >
        <TextArea rows={3} {...form.register("buyerNotes")} />
      </Field>
      <p className="text-lax-12 text-lax-muted">
        We will call {contactNumber} when your lot is approaching the block.
      </p>
      <Button
        variant="primary"
        type="submit"
        disabled={pending}
        className={cn(fullWidthSubmit && "w-full")}
      >
        {pending ? "Submitting…" : submitLabel}
      </Button>
    </form>
  );
}
