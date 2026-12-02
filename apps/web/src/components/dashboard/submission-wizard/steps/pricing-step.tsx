"use client";

import { CurrencyInput } from "@/components/dashboard/submission-wizard/currency-input";
import type { StepProps } from "@/components/dashboard/submission-wizard/step-props";
import { sellFieldControlId } from "@/lib/forms/submission/step-errors";
import { Field } from "@auction/ui/lax/field";
import { TextArea } from "@auction/ui/lax/input";
import { Controller } from "react-hook-form";

export function PricingStep({ form }: StepProps) {
  return (
    <div className="space-y-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <Controller
          control={form.control}
          name="askingPrice"
          render={({ field, fieldState }) => (
            <Field
              label="Asking price"
              optional
              id={sellFieldControlId("askingPrice")}
              description="For specialist context only — not shown to bidders until published as a lot."
              error={fieldState.error?.message}
            >
              <CurrencyInput
                placeholder="0.00"
                name={field.name}
                ref={field.ref}
                value={field.value}
                onChange={field.onChange}
              />
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="reservePrice"
          render={({ field, fieldState }) => (
            <Field
              label="Reserve"
              optional
              id={sellFieldControlId("reservePrice")}
              error={fieldState.error?.message}
            >
              <CurrencyInput
                placeholder="0.00"
                name={field.name}
                ref={field.ref}
                value={field.value}
                onChange={field.onChange}
              />
            </Field>
          )}
        />
      </div>
      <Controller
        control={form.control}
        name="conditionSelfReport"
        render={({ field, fieldState }) => (
          <Field label="Condition" error={fieldState.error?.message}>
            <TextArea
              rows={3}
              placeholder="Marks, repairs, framing, or conservation notes."
              autoCapitalize="sentences"
              enterKeyHint="next"
              {...field}
            />
          </Field>
        )}
      />
      <Controller
        control={form.control}
        name="submitterNotes"
        render={({ field, fieldState }) => (
          <Field label="Notes for reviewers" error={fieldState.error?.message}>
            <TextArea rows={3} autoCapitalize="sentences" enterKeyHint="done" {...field} />
          </Field>
        )}
      />
    </div>
  );
}
