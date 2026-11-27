"use client";

import { TASK_PRIMARY_BUTTON } from "@/components/auth/primitives/task-primary-button";
import { PhoneNumberField } from "@/components/forms/phone-number-field";
import { saveAuctionsSignInDetails } from "@/lib/auth/services/auctions-sign-in.client";
import { useErrorPageTitle } from "@/lib/forms/use-form-error-summary";
import { Button } from "@auction/ui/components/button";
import { laxDensityAttributes } from "@auction/ui/lax/density-attributes";
import { ErrorSummary, type ErrorSummaryItem } from "@auction/ui/lax/error-summary";
import { Field } from "@auction/ui/lax/field";
import { TextInput } from "@auction/ui/lax/input";
import { Notice } from "@auction/ui/lax/notice";
import { type AuctionsSignInDetailsInput, auctionsSignInDetailsSchema } from "@auction/validators";
import { zodResolver } from "@hookform/resolvers/zod";
import type { CountryCode } from "libphonenumber-js";
import { useState } from "react";
import { Controller, type FieldErrors, useForm } from "react-hook-form";

const FIELD_IDS = {
  firstName: "auctions-sign-in-first-name",
  lastName: "auctions-sign-in-last-name",
  /** `PhoneNumberField` gives its number input the field's id. */
  phone: "auctions-sign-in-phone",
} as const;

type FieldName = keyof typeof FIELD_IDS;

function fieldErrorsOf(
  errors: FieldErrors<AuctionsSignInDetailsInput>,
): Partial<Record<FieldName, string>> {
  const out: Partial<Record<FieldName, string>> = {};
  if (errors.firstName?.message) out.firstName = errors.firstName.message;
  if (errors.lastName?.message) out.lastName = errors.lastName.message;
  const phone = errors.phone?.message ?? errors.phone?.number?.message;
  if (phone) out.phone = phone;
  return out;
}

function summaryOf(fieldErrors: Partial<Record<FieldName, string>>): ErrorSummaryItem[] {
  return (Object.keys(FIELD_IDS) as FieldName[]).flatMap((field) => {
    const message = fieldErrors[field];
    return message ? [{ fieldId: FIELD_IDS[field], message }] : [];
  });
}

type Props = {
  /** The issuer's authorise URL; the sign-in finishes there once the details are saved. */
  continueUrl: string;
  defaultValues: AuctionsSignInDetailsInput;
};

/** Name and mobile LAX Auctions needs, saved to the Bid profile, then on to LAX Auctions. */
export function AuctionsSignInDetailsForm({ continueUrl, defaultValues }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useForm<AuctionsSignInDetailsInput>({
    resolver: zodResolver(auctionsSignInDetailsSchema, undefined, { raw: true }),
    // The summary takes focus after a failed submit and links to each field.
    shouldFocusError: false,
    defaultValues,
  });
  const { isSubmitted, submitCount } = form.formState;
  const fieldErrors = fieldErrorsOf(form.formState.errors);
  const summary = isSubmitted ? summaryOf(fieldErrors) : [];
  useErrorPageTitle(summary.length > 0);
  const defaultCountry = (defaultValues.phone.country || "GB") as CountryCode;

  const onSubmit = form.handleSubmit(async (values) => {
    setBusy(true);
    setError(null);
    const result = await saveAuctionsSignInDetails(values);
    if (result.ok) {
      window.location.assign(continueUrl);
      return;
    }
    setBusy(false);
    setError(result.message);
  });

  return (
    <form
      {...laxDensityAttributes("client")}
      className="flex w-full flex-col gap-6"
      onSubmit={onSubmit}
      noValidate
    >
      <ErrorSummary errors={summary} focusKey={submitCount} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" id={FIELD_IDS.firstName} error={fieldErrors.firstName}>
          <TextInput autoComplete="given-name" maxLength={50} {...form.register("firstName")} />
        </Field>
        <Field label="Last name" id={FIELD_IDS.lastName} error={fieldErrors.lastName}>
          <TextInput autoComplete="family-name" maxLength={50} {...form.register("lastName")} />
        </Field>
      </div>
      <Controller
        control={form.control}
        name="phone"
        render={({ field }) => (
          <PhoneNumberField
            id={FIELD_IDS.phone}
            label="Mobile number"
            description="LAX Auctions uses it to reach you about your bids."
            defaultCountry={defaultCountry}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            error={fieldErrors.phone ?? null}
            announceError={false}
            errorStyle="lax"
          />
        )}
      />
      {error ? <Notice tone="danger" alert title={error} /> : null}
      <Button type="submit" disabled={busy} {...TASK_PRIMARY_BUTTON}>
        {busy ? "Saving…" : "Save and continue"}
      </Button>
    </form>
  );
}
