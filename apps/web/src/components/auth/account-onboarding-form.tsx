"use client";

import { RHFCheckboxField } from "@/components/auth/primitives/checkbox-field";
import { PhoneNumberField } from "@/components/forms/phone-number-field";
import {
  ACCOUNT_ONBOARDING_FIELD_IDS as FIELD_IDS,
  accountOnboardingFieldErrors,
  accountOnboardingSummaryItems,
  onboardingPersonaOptionId,
} from "@/lib/auth/account-onboarding-errors";
import { AUTH_INLINE_LINK } from "@/lib/auth/auth-link-classes";
import { submitAccountOnboarding } from "@/lib/auth/services/account-onboarding.client";
import { SIGN_UP_PERSONA_OPTIONS } from "@/lib/auth/sign-up-persona-options";
import { SITE_SHORT_NAME } from "@/lib/brand";
import { useErrorPageTitle } from "@/lib/forms/use-form-error-summary";
import { BID_DOCUMENT_TITLES } from "@/lib/legal/bid-document-names";
import { RadioCardGroup } from "@auction/ui/components/radio-card-group";
import { Button } from "@auction/ui/lax/button";
import { laxDensityAttributes } from "@auction/ui/lax/density-attributes";
import { ErrorSummary } from "@auction/ui/lax/error-summary";
import { Field } from "@auction/ui/lax/field";
import { FieldRow } from "@auction/ui/lax/field-row";
import { TextInput } from "@auction/ui/lax/input";
import { Notice } from "@auction/ui/lax/notice";
import { accountOnboardingClientFormSchema } from "@auction/validators";
import { zodResolver } from "@hookform/resolvers/zod";
import type { CountryCode } from "libphonenumber-js";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";

type FormValues = z.input<typeof accountOnboardingClientFormSchema>;

/** The persona cards, each with an id so the error summary can reach the group. */
const PERSONA_OPTIONS = SIGN_UP_PERSONA_OPTIONS.map((option) => ({
  ...option,
  id: onboardingPersonaOptionId(option.value),
}));

export function AccountOnboardingForm({
  defaultFirstName,
  defaultLastName,
  inviteToken,
  nextPath,
  phoneDefaultCountry = "GB",
}: {
  defaultFirstName: string;
  defaultLastName: string;
  inviteToken?: string | null;
  nextPath: string;
  phoneDefaultCountry?: CountryCode;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useForm<FormValues>({
    resolver: zodResolver(accountOnboardingClientFormSchema),
    // The summary takes focus after a failed submit and links to each field.
    shouldFocusError: false,
    defaultValues: {
      firstName: defaultFirstName,
      lastName: defaultLastName,
      persona: "individual",
      acceptTerms: false,
      phone: { country: phoneDefaultCountry, number: "" },
    },
  });
  const { isSubmitted, submitCount } = form.formState;
  const fieldErrors = accountOnboardingFieldErrors(form.formState.errors);
  const summary = isSubmitted ? accountOnboardingSummaryItems(fieldErrors) : [];
  useErrorPageTitle(summary.length > 0);

  const onSubmit = form.handleSubmit(async (values) => {
    setBusy(true);
    setError(null);
    const { phone } = values;
    const result = await submitAccountOnboarding({
      firstName: values.firstName.trim(),
      lastName: values.lastName.trim(),
      persona: values.persona,
      acceptTerms: true,
      ...(inviteToken ? { inviteToken } : {}),
      ...(phone?.number.trim()
        ? { phone: { country: phone.country, number: phone.number.trim() } }
        : {}),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    router.replace(nextPath);
  });

  return (
    <form
      {...laxDensityAttributes("client")}
      className="flex w-full flex-col gap-6"
      onSubmit={onSubmit}
      noValidate
    >
      <ErrorSummary errors={summary} focusKey={submitCount} />
      <FieldRow>
        <Field label="First name" id={FIELD_IDS.firstName} error={fieldErrors.firstName}>
          <TextInput autoComplete="given-name" maxLength={100} {...form.register("firstName")} />
        </Field>
        <Field label="Last name" id={FIELD_IDS.lastName} error={fieldErrors.lastName}>
          <TextInput autoComplete="family-name" maxLength={100} {...form.register("lastName")} />
        </Field>
      </FieldRow>
      <Controller
        control={form.control}
        name="persona"
        render={({ field }) => (
          <RadioCardGroup
            legend="I'm joining as…"
            value={field.value}
            onValueChange={field.onChange}
            options={PERSONA_OPTIONS}
            inputRef={field.ref}
            {...(fieldErrors.persona ? { error: fieldErrors.persona } : {})}
          />
        )}
      />
      <Controller
        control={form.control}
        name="phone"
        render={({ field }) => (
          <PhoneNumberField
            id={FIELD_IDS.phone}
            defaultCountry={phoneDefaultCountry}
            value={field.value ?? { country: phoneDefaultCountry, number: "" }}
            onChange={field.onChange}
            onBlur={field.onBlur}
            error={fieldErrors.phone ?? null}
            announceError={false}
          />
        )}
      />
      <RHFCheckboxField control={form.control} name="acceptTerms" id={FIELD_IDS.acceptTerms}>
        I agree to {SITE_SHORT_NAME}{" "}
        <Link href="/terms" className={AUTH_INLINE_LINK}>
          {BID_DOCUMENT_TITLES.terms}
        </Link>
        . I confirm that I have read and understood the{" "}
        <Link href="/privacy" className={AUTH_INLINE_LINK}>
          {BID_DOCUMENT_TITLES.privacy}
        </Link>{" "}
        and I am 18 or over.
      </RHFCheckboxField>
      {error ? <Notice tone="danger" alert title={error} /> : null}
      <Button type="submit" variant="primary" size="lg" disabled={busy}>
        {busy ? "Saving…" : "Continue"}
      </Button>
    </form>
  );
}
