"use client";

import { TASK_PRIMARY_BUTTON } from "@/components/auth/primitives/task-primary-button";
import { PhoneNumberField } from "@/components/forms/phone-number-field";
import { saveAuctionsSignInDetails } from "@/lib/auth/services/auctions-sign-in.client";
import { useErrorPageTitle } from "@/lib/forms/use-form-error-summary";
import { Button } from "@auction/ui/lax/button";
import { laxDensityAttributes } from "@auction/ui/lax/density-attributes";
import { ErrorSummary, type ErrorSummaryItem } from "@auction/ui/lax/error-summary";
import { Field } from "@auction/ui/lax/field";
import { FieldRow } from "@auction/ui/lax/field-row";
import { TextInput } from "@auction/ui/lax/input";
import { Notice } from "@auction/ui/lax/notice";
import { type AuctionsSignInDetailsInput, auctionsSignInDetailsSchema } from "@auction/validators";
import { zodResolver } from "@hookform/resolvers/zod";
import type { CountryCode } from "libphonenumber-js";
import { useEffect, useRef, useState } from "react";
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
  /** Signs the person in again and comes back to this page, for a session that ended. */
  signInAgainHref: string;
  defaultValues: AuctionsSignInDetailsInput;
};

/** Name and mobile LAX Auctions needs, saved to the Bid profile, then on to LAX Auctions. */
export function AuctionsSignInDetailsForm({ continueUrl, signInAgainHref, defaultValues }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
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
    if (result.reason === "signed_out") setSignedOut(true);
    else setError(result.message);
  });

  // The save button that had focus is gone: move focus to the note so it is read out and the
  // keyboard lands on "Sign in again" next.
  const signedOutRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (signedOut) signedOutRef.current?.querySelector<HTMLElement>('[role="alert"]')?.focus();
  }, [signedOut]);

  // "Try again" can never succeed without a session, so say so and offer the way back in.
  if (signedOut) {
    return (
      <div
        {...laxDensityAttributes("client")}
        ref={signedOutRef}
        className="flex w-full flex-col gap-6"
      >
        <Notice
          tone="danger"
          alert
          tabIndex={-1}
          className="outline-none"
          title="You've been signed out"
        >
          Sign in again to save your details. We'll bring you back here.
        </Notice>
        <Button asChild {...TASK_PRIMARY_BUTTON}>
          <a href={signInAgainHref}>Sign in again</a>
        </Button>
      </div>
    );
  }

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
          <TextInput size="lg" autoComplete="given-name" {...form.register("firstName")} />
        </Field>
        <Field label="Last name" id={FIELD_IDS.lastName} error={fieldErrors.lastName}>
          <TextInput size="lg" autoComplete="family-name" {...form.register("lastName")} />
        </Field>
      </FieldRow>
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
            appearance="lax"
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
