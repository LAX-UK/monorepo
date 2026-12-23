"use client";

import { Field } from "@auction/ui/lax/field";
import { PasswordInput } from "@auction/ui/lax/password-input";
import { type Control, Controller, type FieldPath, type FieldValues } from "react-hook-form";

type RHFPasswordFieldProps<TFieldValues extends FieldValues> = {
  control: Control<TFieldValues>;
  name: FieldPath<TFieldValues>;
  label: string;
  autoComplete?: string;
  /** The control's id, so an error summary can link to it. */
  id?: string;
  /** Announce the error as it appears (default); off when an error summary announces it. */
  announce?: boolean;
};

/**
 * A password under its label, with the kit's show and hide button and Caps Lock line. A failed
 * check shows under the field and is announced as it appears.
 */
export function RHFPasswordField<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  autoComplete = "current-password",
  id,
  announce = true,
}: RHFPasswordFieldProps<TFieldValues>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <Field
          label={label}
          error={fieldState.error?.message}
          announce={announce}
          {...(id ? { id } : {})}
        >
          <PasswordInput {...field} autoComplete={autoComplete} />
        </Field>
      )}
    />
  );
}
