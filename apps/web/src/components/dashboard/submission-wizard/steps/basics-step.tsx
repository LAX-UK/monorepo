"use client";

import type { BasicsStepProps } from "@/components/dashboard/submission-wizard/step-props";
import { CategoryPicker } from "@/components/forms/category-picker";
import { SellPrerequisitesInline } from "@/components/marketing/sell-journey/sell-prerequisites-inline";
import { sellFieldControlId } from "@/lib/forms/submission/step-errors";
import { Field } from "@auction/ui/lax/field";
import { TextInput } from "@auction/ui/lax/input";
import { Controller } from "react-hook-form";

export function BasicsStep({ form, categories }: BasicsStepProps) {
  return (
    <div className="space-y-6">
      <SellPrerequisitesInline />
      <Controller
        control={form.control}
        name="title"
        render={({ field, fieldState }) => (
          <Field label="Title" id={sellFieldControlId("title")} error={fieldState.error?.message}>
            <TextInput placeholder="Work title" {...field} />
          </Field>
        )}
      />
      <Controller
        control={form.control}
        name="categoryIds"
        render={({ field, fieldState }) => (
          <Field
            label="Categories"
            id={sellFieldControlId("categoryIds")}
            error={fieldState.error?.message}
          >
            <CategoryPicker
              id={sellFieldControlId("categoryIds")}
              categories={categories}
              value={field.value}
              onChange={field.onChange}
              {...(fieldState.error
                ? {
                    "aria-invalid": true,
                    "aria-describedby": `${sellFieldControlId("categoryIds")}-error`,
                  }
                : {})}
            />
          </Field>
        )}
      />
      <div className="grid gap-6 sm:grid-cols-2">
        <Controller
          control={form.control}
          name="yearOfWork"
          render={({ field, fieldState }) => (
            <Field label="Year of work" error={fieldState.error?.message}>
              <TextInput
                placeholder="2024 or circa 1990"
                inputMode="numeric"
                enterKeyHint="next"
                {...field}
              />
            </Field>
          )}
        />
        <Controller
          control={form.control}
          name="edition"
          render={({ field, fieldState }) => (
            <Field label="Edition" optional error={fieldState.error?.message}>
              <TextInput placeholder="3/8, AP, unique…" {...field} />
            </Field>
          )}
        />
      </div>
    </div>
  );
}
