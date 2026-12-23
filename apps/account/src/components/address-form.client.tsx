"use client";

import { CARD, CARD_PADDING, CARD_TITLE } from "@/components/account-ui";
import {
  type AddressFieldErrors,
  type AddressFormValues,
  countryOptions,
  postcodeLabel,
  regionLabel,
  validateAddressForm,
} from "@/server/domain/account-addresses.vm";
import type { AccountAddressInput } from "@auction/identity-contracts/account";
import {
  Button,
  ErrorSummary,
  Field,
  NativeSelect,
  Notice,
  TextInput,
  useFormErrors,
} from "@auction/ui/lax";
import { type ReactNode, useId, useMemo, useState } from "react";

type AddressFormProps = {
  initial: AddressFormValues;
  heading: string;
  submitLabel: string;
  pending: boolean;
  /** A refusal from the issuer, shown above the buttons. */
  error: string | null;
  onSubmit: (input: AccountAddressInput) => void;
  onCancel: () => void;
};

type TextField = Exclude<keyof AddressFormValues, "country">;

/** The order the fields appear in, which is the order the summary lists them. */
const FIELD_ORDER: readonly (keyof AddressFormValues)[] = [
  "label",
  "recipientName",
  "country",
  "line1",
  "line2",
  "city",
  "region",
  "postcode",
  "phone",
];

/**
 * Add or edit one address. It checks the same rules the issuer applies (postcode shape per
 * country, phone with a country code) so mistakes are caught before a request, and ties each
 * message to its field for screen readers.
 */
export function AddressForm({
  initial,
  heading,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: AddressFormProps) {
  const formId = useId();
  const countries = useMemo(() => countryOptions(), []);
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<AddressFieldErrors>({});
  const [submitCount, setSubmitCount] = useState(0);
  const { summaryOf } = useFormErrors({ fieldCount: FIELD_ORDER.length });
  const summary = summaryOf(
    FIELD_ORDER.flatMap((field) => {
      const message = errors[field];
      return message ? [{ fieldId: `${formId}-${field}`, message }] : [];
    }),
  );

  function set(field: keyof AddressFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function text(
    field: TextField,
    label: string,
    options: {
      autoComplete: string;
      hint?: string;
      type?: string;
      inputMode?: "tel";
      optional?: boolean;
    } = {
      autoComplete: "off",
    },
  ): ReactNode {
    const id = `${formId}-${field}`;
    return (
      <Field
        id={id}
        label={label}
        error={errors[field]}
        {...(options.hint ? { description: options.hint } : {})}
        {...(options.optional ? { optional: true } : {})}
      >
        <TextInput
          name={field}
          type={options.type ?? "text"}
          autoComplete={options.autoComplete}
          {...(options.inputMode ? { inputMode: options.inputMode } : {})}
          value={values[field]}
          onChange={(event) => set(field, event.target.value)}
        />
      </Field>
    );
  }

  const countryId = `${formId}-country`;
  const countryError = errors.country;

  return (
    <form
      aria-labelledby={`${formId}-heading`}
      className={`space-y-4 ${CARD} ${CARD_PADDING}`}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitCount((count) => count + 1);
        const result = validateAddressForm(values);
        if (!result.ok) {
          setErrors(result.errors);
          return;
        }
        setErrors({});
        onSubmit(result.input);
      }}
    >
      <h3 id={`${formId}-heading`} className={CARD_TITLE}>
        {heading}
      </h3>
      <ErrorSummary errors={summary} focusKey={submitCount} />
      <div className="grid gap-4 sm:grid-cols-2">
        {text("label", "Name this address", {
          autoComplete: "off",
          hint: "For example Home or Studio.",
        })}
        {text("recipientName", "Full name", { autoComplete: "name" })}
      </div>
      {/* The platform's own picker, so browser and password-manager autofill can set it. */}
      <Field id={countryId} label="Country" error={countryError}>
        <NativeSelect
          name="country"
          autoComplete="country"
          value={values.country}
          onValueChange={(value) => set("country", value)}
          options={countries}
        />
      </Field>
      {text("line1", "Address line 1", { autoComplete: "address-line1" })}
      {text("line2", "Address line 2", { autoComplete: "address-line2", optional: true })}
      <div className="grid gap-4 sm:grid-cols-2">
        {text("city", "Town or city", { autoComplete: "address-level2" })}
        {text("region", regionLabel(values.country), { autoComplete: "address-level1" })}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {text("postcode", postcodeLabel(values.country), { autoComplete: "postal-code" })}
        {text("phone", "Phone number for the courier", {
          autoComplete: "tel",
          optional: true,
          type: "tel",
          inputMode: "tel",
          hint: "Include the country code, for example +44 7700 900123.",
        })}
      </div>
      {error ? <Notice tone="danger" alert title={error} /> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="primary" loading={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
