"use client";

import { FormBanner } from "@/components/auth/primitives/form-error";
import { RHFInput } from "@/components/auth/primitives/rhf-input";
import { AuthSubmitButton } from "@/components/auth/primitives/submit-button";
import { PhoneNumberField } from "@/components/forms/phone-number-field";
import { saveAuctionsSignInDetailsAction } from "@/lib/actions/auctions-sign-in";
import { applyActionFieldErrors } from "@/lib/forms/apply-action-field-errors";
import { type AuctionsSignInDetailsInput, auctionsSignInDetailsSchema } from "@auction/validators";
import { zodResolver } from "@hookform/resolvers/zod";
import type { CountryCode } from "libphonenumber-js";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";

type Props = {
  defaultValues: AuctionsSignInDetailsInput;
  /** Auth-service URL that finishes the LAX Auctions sign-in once details are saved. */
  continueUrl: string;
};

export function AuctionsSignInDetailsForm({ defaultValues, continueUrl }: Props) {
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [continuing, setContinuing] = useState(false);
  const form = useForm<AuctionsSignInDetailsInput>({
    resolver: zodResolver(auctionsSignInDetailsSchema, undefined, { raw: true }),
    defaultValues,
  });

  const onSubmit = form.handleSubmit(async (values) => {
    setBannerError(null);
    const result = await saveAuctionsSignInDetailsAction(values);
    if (!result.ok) {
      if (result.fieldErrors) applyActionFieldErrors(form, result.fieldErrors);
      setBannerError(
        result.fieldErrors
          ? "Check the details below."
          : "We couldn't save your details. Try again.",
      );
      return;
    }
    setContinuing(true);
    window.location.assign(continueUrl);
  });

  const hasFieldErrors = Object.keys(form.formState.errors).some((k) => k !== "root");
  const loading = form.formState.isSubmitting || continuing;

  return (
    <form onSubmit={onSubmit} className="flex w-full flex-col gap-10" noValidate>
      <FormBanner message={bannerError ?? (hasFieldErrors ? "Check the details below." : null)} />
      <RHFInput
        control={form.control}
        name="firstName"
        label="First name"
        autoComplete="given-name"
      />
      <RHFInput
        control={form.control}
        name="lastName"
        label="Last name"
        autoComplete="family-name"
      />
      <Controller
        control={form.control}
        name="phone"
        render={({ field, fieldState }) => (
          <PhoneNumberField
            id="auctions-sign-in-phone"
            label="Mobile number"
            defaultCountry={(defaultValues.phone.country || "GB") as CountryCode}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            error={
              fieldState.error?.message ?? form.formState.errors.phone?.number?.message ?? null
            }
            description="LAX Auctions uses it to reach you about your bids."
          />
        )}
      />
      <AuthSubmitButton loading={loading} loadingLabel={continuing ? "Continuing…" : "Saving…"}>
        Save and continue
      </AuthSubmitButton>
    </form>
  );
}
