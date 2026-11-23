"use client";

import { Checkbox } from "@auction/ui/components/checkbox";
import { Label } from "@auction/ui/components/label";
import { FieldError } from "@auction/ui/lax/field";
import type { ReactNode } from "react";
import { useId } from "react";
import { type Control, Controller, type FieldPath, type FieldValues } from "react-hook-form";

type RHFCheckboxFieldProps<TFieldValues extends FieldValues> = {
  control: Control<TFieldValues>;
  name: FieldPath<TFieldValues>;
  /** The checkbox's id, so an error summary can link to it; generated otherwise. */
  id?: string;
  children: ReactNode;
};

/**
 * A ticked agreement. When it fails, the checkbox is marked invalid and names its inline error,
 * so a screen reader reads the error with the checkbox; the form's summary announces it.
 */
export function RHFCheckboxField<TFieldValues extends FieldValues>({
  control,
  name,
  id,
  children,
}: RHFCheckboxFieldProps<TFieldValues>) {
  const generatedId = useId();
  const checkboxId = id ?? generatedId;
  const errorId = `${checkboxId}-error`;

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message;
        return (
          <div className="flex w-full flex-col gap-1.5">
            <div className="flex flex-row items-start gap-2">
              <Checkbox
                id={checkboxId}
                checked={Boolean(field.value)}
                onCheckedChange={(v) => field.onChange(v === true)}
                onBlur={field.onBlur}
                ref={field.ref}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                className="mt-0.5 size-6 shrink-0 cursor-pointer rounded-sm border-[1.5px] border-cta-bg data-[state=checked]:bg-cta-bg data-[state=checked]:text-cta-on dark:border-primary dark:data-[state=checked]:bg-primary dark:data-[state=checked]:text-on-primary"
              />
              <Label
                htmlFor={checkboxId}
                className="cursor-pointer font-footer-links text-sm font-normal leading-[18px] tracking-[0.16px] text-on-surface"
              >
                {children}
              </Label>
            </div>
            {error ? <FieldError id={errorId}>{error}</FieldError> : null}
          </div>
        );
      }}
    />
  );
}
