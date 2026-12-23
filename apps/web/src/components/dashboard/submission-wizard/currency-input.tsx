"use client";

import { normalizeCurrencyInput } from "@/lib/forms/submission/submission-currency";
import { TextInput, type TextInputProps } from "@auction/ui/lax/input";
import * as React from "react";

type Props = Omit<TextInputProps, "onChange" | "value" | "leading" | "inputMode" | "type"> & {
  value: string;
  onChange: (value: string) => void;
};

/** A pounds amount kept as text, tidied as it is typed, on the kit's text field with a leading "£". */
export const CurrencyInput = React.forwardRef<HTMLInputElement, Props>(function CurrencyInput(
  { value, onChange, ...props },
  ref,
) {
  return (
    <TextInput
      {...props}
      ref={ref}
      leading={
        <span aria-hidden className="text-lax-muted">
          £
        </span>
      }
      inputMode="decimal"
      value={value}
      onChange={(e) => onChange(normalizeCurrencyInput(e.target.value))}
      onBlur={(e) => onChange(normalizeCurrencyInput(e.target.value))}
    />
  );
});
