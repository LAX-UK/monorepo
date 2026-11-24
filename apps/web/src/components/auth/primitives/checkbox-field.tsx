"use client";

import { Label } from "@auction/ui/components/label";
import { Checkbox } from "@auction/ui/lax/checkbox";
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
 * so a screen reader reads the error with the checkbox; the form's summary announces it. The box
 * is the lax `Checkbox` (20px under client density, ink fill), the same as every public checkbox.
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
                className="cursor-pointer"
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
