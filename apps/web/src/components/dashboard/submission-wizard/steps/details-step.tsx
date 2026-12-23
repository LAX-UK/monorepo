"use client";

import type { StepProps } from "@/components/dashboard/submission-wizard/step-props";
import { Checkbox } from "@auction/ui/lax/checkbox";
import { Field, FieldError } from "@auction/ui/lax/field";
import { TextArea, TextInput } from "@auction/ui/lax/input";
import { useId } from "react";
import { Controller } from "react-hook-form";

export function DetailsStep({ form }: StepProps) {
  const signedId = useId();
  const signedErrorId = `${signedId}-error`;
  return (
    <div className="space-y-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <Controller
          control={form.control}
          name="medium"
          render={({ field, fieldState }) => (
            <Field label="Medium" optional error={fieldState.error?.message}>
              <TextInput placeholder="Oil on canvas" {...field} />
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="dimensions"
          render={({ field, fieldState }) => (
            <Field label="Dimensions" optional error={fieldState.error?.message}>
              <TextInput placeholder="120 × 80 cm" {...field} />
            </Field>
          )}
        />
      </div>
      <Controller
        control={form.control}
        name="isSigned"
        render={({ field, fieldState }) => (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-3">
              <Checkbox
                id={signedId}
                checked={field.value}
                onCheckedChange={(checked) => field.onChange(checked === true)}
                aria-invalid={fieldState.error ? true : undefined}
                aria-describedby={fieldState.error ? signedErrorId : undefined}
              />
              <label htmlFor={signedId} className="text-lax-ui font-medium text-lax-fg">
                The work is signed
              </label>
            </div>
            {fieldState.error?.message ? (
              <FieldError id={signedErrorId}>{fieldState.error.message}</FieldError>
            ) : null}
          </div>
        )}
      />
      <Controller
        control={form.control}
        name="signatureNote"
        render={({ field, fieldState }) => (
          <Field label="Signature note" optional error={fieldState.error?.message}>
            <TextInput placeholder="Signed lower right, verso label…" {...field} />
          </Field>
        )}
      />
      <Controller
        control={form.control}
        name="description"
        render={({ field, fieldState }) => (
          <Field label="Description" error={fieldState.error?.message}>
            <TextArea
              rows={5}
              placeholder="Subject, materials, and any catalogue notes for specialists."
              autoCapitalize="sentences"
              enterKeyHint="done"
              {...field}
            />
          </Field>
        )}
      />
    </div>
  );
}
